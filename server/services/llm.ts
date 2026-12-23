import { GoogleGenAI } from '@google/genai';
import {
  runWebSearch,
  formatSearchResultsForPrompt,
  type WebSearchProvider,
} from './webSearch.js';
import {
  recordAiUsage,
  estimateRoughTokensFromText,
} from './usageTracker.js';

export interface UniversalApiConfig {
  provider?: 'universal' | 'gemini';
  apiKey?: string;
  baseUrl?: string;
  textModel?: string;
  imageEndpoint?: string;
  imageApiKey?: string;
  imageModel?: string;
  searchProvider?: WebSearchProvider;
  searchApiKey?: string;
  searchEndpoint?: string;
  timeoutMs?: number;
  universalTemperature?: number;
}

export interface DiscoveredModel {
  id: string;
  label: string;
  category: 'text' | 'image' | 'other';
  ownedBy?: string;
}

export interface ModelDiscoveryResult {
  detectedProvider: 'universal' | 'gemini';
  normalizedBaseUrl: string;
  providerHint: string;
  totalCount: number;
  textModels: DiscoveredModel[];
  imageModels: DiscoveredModel[];
  models: DiscoveredModel[];
}

export interface ProviderBalanceResult {
  supported: boolean;
  providerHint: string;
  currency?: string;
  availableBalance?: number;
  detailText?: string;
  rawBreakdown?: { label: string; value: string }[];
  message: string;
}

export const DEFAULT_GEMINI_TEXT_MODEL =
  process.env.GEMINI_TEXT_MODEL || 'gemini-2.5-flash';

export const DEFAULT_GEMINI_IMAGE_MODEL =
  process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image-preview';

const ALLOWED_LOCAL_LLM_PORTS = new Set(['11434', '11435', '1234', '8000', '8080', '8888', '3001', '5000']);

export function normalizeApiBaseUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  return trimmed
    .replace(/\/chat\/completions$/i, '')
    .replace(/\/images\/generations$/i, '')
    .replace(/\/models$/i, '')
    .replace(/\/+$/, '');
}

export function assertSafeApiEndpointUrl(rawUrl: string): URL {
  const clean = normalizeApiBaseUrl(rawUrl);
  let parsed: URL;
  try {
    parsed = new URL(clean);
  } catch {
    throw new Error('接口地址格式无效，请输入完整的 http:// 或 https:// 地址（例如 https://api.deepseek.com/v1）');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('仅支持 http:// 或 https:// 协议的接口地址');
  }

  const host = parsed.hostname.toLowerCase();
  const isMetadataHost =
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
    host === 'metadata.goog' ||
    host.endsWith('.internal');
  if (isMetadataHost) {
    throw new Error('出于安全限制，不允许访问云元数据或内部保留地址');
  }

  const allowLocalAll = process.env.ALLOW_LOCAL_API_ENDPOINT === 'true';
  const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  const isPrivateNet =
    host === '0.0.0.0' ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('169.254.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host.endsWith('.local');

  if (isLoopback) {
    const port = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
    if (!allowLocalAll && !ALLOWED_LOCAL_LLM_PORTS.has(port)) {
      throw new Error(
        `本机接口仅默认放行常见本地模型端口（如 Ollama 11434、LM Studio 1234）；如需连接其他本机端口请在 .env 设置 ALLOW_LOCAL_API_ENDPOINT=true`
      );
    }
    return parsed;
  }

  if (isPrivateNet && !allowLocalAll) {
    throw new Error('出于安全限制，如需连接局域网私有 AI 网关请在 .env 设置 ALLOW_LOCAL_API_ENDPOINT=true');
  }

  return parsed;
}

export function inferEffectiveProvider(cfg: UniversalApiConfig): 'universal' | 'gemini' {
  const cleanBase = normalizeApiBaseUrl(cfg.baseUrl || '');
  const lowerBase = cleanBase.toLowerCase();
  const key = (cfg.apiKey || '').trim();

  // Official Gemini OpenAI-compatible path works directly as universal OpenAI protocol
  if (lowerBase.includes('generativelanguage.googleapis.com') && lowerBase.includes('/openai')) {
    return 'universal';
  }
  if (lowerBase.includes('generativelanguage.googleapis.com')) {
    return 'gemini';
  }
  if (cfg.provider === 'gemini') {
    return 'gemini';
  }
  if (!cleanBase && key.startsWith('AIza')) {
    return 'gemini';
  }
  return 'universal';
}

export function classifyDiscoveredModel(modelId: string, supportedMethods?: string[]): 'text' | 'image' | 'other' {
  const id = modelId.toLowerCase();
  if (
    /(embedding|embed-|bge-|rerank|whisper|tts-|speech|audio-preview|transcribe|moderation|omni-moderation|realtime|sora|veo|lyria|aqa|text-similarity|davinci-002|babbage-002)/i.test(
      id
    )
  ) {
    return 'other';
  }
  if (
    /(dall-e|gpt-image|flux|kolors|stable-diffusion|sdxl|sd3|imagen|cogview|wanx|recraft|ideogram|midjourney|qwen-image|janus|playground-v|kandinsky|pixart|hunyuan-image|image-preview|image-generation|-image$)/i.test(
      id
    )
  ) {
    return 'image';
  }
  if (Array.isArray(supportedMethods) && supportedMethods.length > 0) {
    const canGen = supportedMethods.some((m) => m === 'generateContent' || m === 'streamGenerateContent');
    if (!canGen) return 'other';
  }
  return 'text';
}

function guessProviderHint(baseUrl: string, provider: 'universal' | 'gemini'): string {
  const lower = baseUrl.toLowerCase();
  if (lower.includes('deepseek.com')) return 'DeepSeek';
  if (lower.includes('siliconflow.')) return '硅基流动 SiliconFlow';
  if (lower.includes('dashscope.aliyuncs.com')) return '通义千问 DashScope';
  if (lower.includes('moonshot.')) return 'Kimi (Moonshot)';
  if (lower.includes('bigmodel.cn')) return '智谱 BigModel';
  if (lower.includes('volces.com') || lower.includes('ark.cn')) return '火山方舟 Ark';
  if (lower.includes('openai.com')) return 'OpenAI';
  if (lower.includes('openrouter.ai')) return 'OpenRouter';
  if (lower.includes('generativelanguage.googleapis.com') || provider === 'gemini') return 'Google Gemini';
  if (lower.includes('11434')) return '本地 Ollama';
  if (lower.includes('1234')) return '本地 LM Studio';
  if (lower.includes('groq.com')) return 'Groq';
  if (lower.includes('x.ai')) return 'xAI';
  try {
    return new URL(baseUrl).hostname;
  } catch {
    return 'OpenAI 兼容接口';
  }
}

async function parseJsonBodySafe(
  res: globalThis.Response
): Promise<{ ok: true; data: any } | { ok: false; rawText: string; isHtml: boolean }> {
  const rawText = await res.text();
  const trimmed = rawText.trim();
  const isHtml =
    /^<!doctype\s+html/i.test(trimmed) ||
    /^<html[\s>]/i.test(trimmed) ||
    (res.headers.get('content-type') || '').toLowerCase().includes('text/html');
  if (!trimmed) {
    return { ok: false, rawText: '', isHtml };
  }
  try {
    return { ok: true, data: JSON.parse(trimmed) };
  } catch {
    return { ok: false, rawText: trimmed, isHtml };
  }
}

function buildHtmlEndpointHint(baseUrl: string): string {
  const lower = baseUrl.toLowerCase();
  if (lower.includes('siliconflow')) {
    return '该地址返回了网页（HTML）而非 API 数据。硅基流动的接口地址应填写 https://api.siliconflow.cn/v1（注意不是 cloud.siliconflow.cn 控制台网址）。';
  }
  if (lower.includes('deepseek')) {
    return '该地址返回了网页（HTML）而非 API 数据。DeepSeek 接口地址应填写 https://api.deepseek.com/v1（注意不是 platform.deepseek.com 控制台网址）。';
  }
  return '该地址返回了网页（HTML）而非 API JSON 数据，请核对接口地址（Base URL）是否误填了官网页面，或是否缺少 /v1 路径。';
}

export async function detectProviderModels(opts: {
  baseUrl?: string;
  apiKey?: string;
  provider?: 'universal' | 'gemini';
  timeoutMs?: number;
}): Promise<ModelDiscoveryResult> {
  const effectiveProvider = inferEffectiveProvider({
    provider: opts.provider,
    baseUrl: opts.baseUrl,
    apiKey: opts.apiKey,
  });

  const timeoutMs = Math.min(Math.max(Number(opts.timeoutMs) || 12000, 3000), 30000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (effectiveProvider === 'gemini') {
      const apiKey = (opts.apiKey || process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey) {
        throw new Error('请先输入 API Key 再自动检测 Gemini 可用模型');
      }
      const cleanBase = normalizeApiBaseUrl(opts.baseUrl || '') || 'https://generativelanguage.googleapis.com';
      assertSafeApiEndpointUrl(cleanBase);

      const endpoint = cleanBase.endsWith('/v1beta')
        ? `${cleanBase}/models?pageSize=100`
        : `${cleanBase}/v1beta/models?pageSize=100`;

      const res = await fetch(endpoint, {
        method: 'GET',
        headers: {
          'x-goog-api-key': apiKey,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      const parsedBody = await parseJsonBodySafe(res);
      if (!res.ok) {
        const errMsg = parsedBody.ok
          ? String(parsedBody.data?.error?.message || JSON.stringify(parsedBody.data)).slice(0, 180)
          : parsedBody.isHtml
          ? buildHtmlEndpointHint(cleanBase)
          : parsedBody.rawText.slice(0, 180);
        throw new Error(`检测模型失败 (${res.status}): ${errMsg}`);
      }
      if (!parsedBody.ok) {
        throw new Error(buildHtmlEndpointHint(cleanBase));
      }

      const data: any = parsedBody.data;
      const rawList: any[] = Array.isArray(data?.models) ? data.models : [];
      const seen = new Set<string>();
      const models: DiscoveredModel[] = [];

      for (const item of rawList) {
        const rawName = String(item?.name || '').replace(/^models\//, '').trim();
        if (!rawName || seen.has(rawName)) continue;
        seen.add(rawName);
        const category = classifyDiscoveredModel(rawName, item?.supportedGenerationMethods);
        models.push({
          id: rawName,
          label: item?.displayName ? `${rawName} (${item.displayName})` : rawName,
          category,
          ownedBy: 'google',
        });
      }

      models.sort((a, b) => a.id.localeCompare(b.id));
      const textModels = models.filter((m) => m.category === 'text');
      const imageModels = models.filter((m) => m.category === 'image');

      return {
        detectedProvider: 'gemini',
        normalizedBaseUrl: cleanBase,
        providerHint: guessProviderHint(cleanBase, 'gemini'),
        totalCount: models.length,
        textModels,
        imageModels,
        models,
      };
    }

    // Universal OpenAI-compatible `/models` endpoint (works with DeepSeek, Qwen, SiliconFlow, Kimi, GLM, OpenAI, OpenRouter, OneAPI, Ollama, LM Studio, Gemini OpenAI compat)
    const rawBase = (opts.baseUrl || process.env.UNIVERSAL_API_BASE_URL || '').trim();
    if (!rawBase) {
      throw new Error('请先填写接口地址（Base URL），例如 https://api.deepseek.com/v1');
    }
    const cleanBase = normalizeApiBaseUrl(rawBase);
    const parsedUrl = assertSafeApiEndpointUrl(cleanBase);
    const apiKey = (opts.apiKey || process.env.UNIVERSAL_API_KEY || '').trim();

    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
    }

    // Build smart candidate base URLs: if user omitted `/v1` (common for proxies/OneAPI),
    // automatically fall back to `${cleanBase}/v1` when `${cleanBase}/models` returns HTML or 404.
    const hasVersionSuffix = /\/(v\d+[a-z0-9-]*|openai|compatible-mode\/v\d+)$/i.test(cleanBase);
    const candidateBases = hasVersionSuffix ? [cleanBase] : [cleanBase, `${cleanBase}/v1`];

    let resolvedBase = cleanBase;
    let rawItems: any[] | null = null;
    let lastStatus = 0;
    let lastErrorText = '';
    let lastWasHtml = false;

    for (const candidateBase of candidateBases) {
      const res = await fetch(`${candidateBase}/models`, {
        method: 'GET',
        headers,
        signal: controller.signal,
      });

      lastStatus = res.status;
      const parsedBody = await parseJsonBodySafe(res);

      if (res.ok && parsedBody.ok) {
        const payload = parsedBody.data;
        if (Array.isArray(payload?.data)) {
          rawItems = payload.data;
          resolvedBase = candidateBase;
          break;
        }
        if (Array.isArray(payload?.models)) {
          rawItems = payload.models;
          resolvedBase = candidateBase;
          break;
        }
        if (Array.isArray(payload)) {
          rawItems = payload;
          resolvedBase = candidateBase;
          break;
        }
        lastErrorText = '接口返回的 JSON 中不包含 models/data 列表字段';
        continue;
      }

      if (res.status === 401 || res.status === 403) {
        throw new Error('API Key 无效或无权限拉取模型列表（401/403），请核对密钥是否正确');
      }

      lastWasHtml = !parsedBody.ok && parsedBody.isHtml;
      lastErrorText = parsedBody.ok
        ? String(parsedBody.data?.error?.message || JSON.stringify(parsedBody.data)).slice(0, 180)
        : parsedBody.rawText.slice(0, 180);

      // Only continue to `/v1` fallback when HTML or 404/405 was returned
      if (!lastWasHtml && res.status !== 404 && res.status !== 405) {
        break;
      }
    }

    // Fallback for native Ollama `/api/tags` endpoint
    if (!rawItems && (parsedUrl.port === '11434' || cleanBase.includes('11434'))) {
      const ollamaRes = await fetch(`${parsedUrl.origin}/api/tags`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      const ollamaParsed = await parseJsonBodySafe(ollamaRes);
      if (ollamaRes.ok && ollamaParsed.ok && Array.isArray(ollamaParsed.data?.models)) {
        rawItems = ollamaParsed.data.models;
        resolvedBase = `${parsedUrl.origin}/v1`;
      }
    }

    if (!rawItems) {
      if (lastWasHtml) {
        throw new Error(buildHtmlEndpointHint(cleanBase));
      }
      throw new Error(
        `服务商模型列表接口返回异常${lastStatus ? ` (${lastStatus})` : ''}：${lastErrorText || '请检查 Base URL 与 API Key'}`
      );
    }

    const seen = new Set<string>();
    const models: DiscoveredModel[] = [];
    for (const item of rawItems) {
      const id = String(typeof item === 'string' ? item : item?.id || item?.name || '').trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const ownedBy = typeof item?.owned_by === 'string' ? item.owned_by : undefined;
      models.push({
        id,
        label: id,
        category: classifyDiscoveredModel(id),
        ownedBy,
      });
    }

    models.sort((a, b) => a.id.localeCompare(b.id));
    const textModels = models.filter((m) => m.category === 'text');
    const imageModels = models.filter((m) => m.category === 'image');

    return {
      detectedProvider: 'universal',
      normalizedBaseUrl: resolvedBase,
      providerHint: guessProviderHint(resolvedBase, 'universal'),
      totalCount: models.length,
      textModels,
      imageModels,
      models,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function queryProviderBalance(opts: {
  baseUrl?: string;
  apiKey?: string;
  provider?: 'universal' | 'gemini';
}): Promise<ProviderBalanceResult> {
  const effectiveProvider = inferEffectiveProvider({
    provider: opts.provider,
    baseUrl: opts.baseUrl,
    apiKey: opts.apiKey,
  });
  const cleanBase = normalizeApiBaseUrl(
    opts.baseUrl || (effectiveProvider === 'universal' ? process.env.UNIVERSAL_API_BASE_URL || '' : '')
  );
  const providerHint = guessProviderHint(cleanBase || 'gemini', effectiveProvider);
  const lower = cleanBase.toLowerCase();

  const apiKey = (
    opts.apiKey ||
    (effectiveProvider === 'gemini' ? process.env.GEMINI_API_KEY : process.env.UNIVERSAL_API_KEY) ||
    ''
  ).trim();

  // Check if provider supports an official balance/credits endpoint
  const isDeepSeek = lower.includes('deepseek.com');
  const isSiliconFlow = lower.includes('siliconflow.');
  const isMoonshot = lower.includes('moonshot.');
  const isOpenRouter = lower.includes('openrouter.ai');

  if (!isDeepSeek && !isSiliconFlow && !isMoonshot && !isOpenRouter) {
    return {
      supported: false,
      providerHint,
      message: `${providerHint} 未开放通用 API Key 余额查询接口，请参考下方本地记录的真实 Token 消耗与单价估算。`,
    };
  }

  if (!apiKey) {
    return {
      supported: true,
      providerHint,
      message: `请先在右上角「接口」中填写 ${providerHint} 的 API Key 后再查询账号余额。`,
    };
  }

  const parsedUrl = assertSafeApiEndpointUrl(cleanBase);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  try {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${apiKey}`,
      Accept: 'application/json',
    };

    if (isDeepSeek) {
      const endpoint = `${parsedUrl.origin}/user/balance`;
      assertSafeApiEndpointUrl(endpoint);
      const res = await fetch(endpoint, { method: 'GET', headers, signal: controller.signal });
      const body = await parseJsonBodySafe(res);
      if (!res.ok || !body.ok) {
        const msg = body.ok
          ? String(body.data?.error?.message || body.data?.message || `HTTP ${res.status}`)
          : `HTTP ${res.status}`;
        throw new Error(`DeepSeek 余额查询失败：${msg.slice(0, 140)}`);
      }
      const infos: any[] = Array.isArray(body.data?.balance_infos) ? body.data.balance_infos : [];
      const preferred = infos.find((i) => i?.currency === 'CNY') || infos[0];
      const total = Number(preferred?.total_balance ?? 0);
      const granted = Number(preferred?.granted_balance ?? 0);
      const toppedUp = Number(preferred?.topped_up_balance ?? 0);
      const currency = String(preferred?.currency || 'CNY');
      const symbol = currency === 'USD' ? '$' : '¥';
      return {
        supported: true,
        providerHint: 'DeepSeek',
        currency,
        availableBalance: Number.isFinite(total) ? total : 0,
        detailText: `${symbol}${Number.isFinite(total) ? total.toFixed(2) : '0.00'} ${currency}`,
        rawBreakdown: [
          { label: '可用总额', value: `${symbol}${Number.isFinite(total) ? total.toFixed(2) : '0.00'}` },
          { label: '充值余额', value: `${symbol}${Number.isFinite(toppedUp) ? toppedUp.toFixed(2) : '0.00'}` },
          { label: '赠送余额', value: `${symbol}${Number.isFinite(granted) ? granted.toFixed(2) : '0.00'}` },
        ],
        message: body.data?.is_available === false ? '账户当前不可用或余额不足' : '已实时获取 DeepSeek 账户余额',
      };
    }

    if (isSiliconFlow) {
      const endpoint = `${parsedUrl.origin}/v1/user/info`;
      assertSafeApiEndpointUrl(endpoint);
      const res = await fetch(endpoint, { method: 'GET', headers, signal: controller.signal });
      const body = await parseJsonBodySafe(res);
      if (!res.ok || !body.ok) {
        const msg = body.ok
          ? String(body.data?.message || body.data?.error?.message || `HTTP ${res.status}`)
          : `HTTP ${res.status}`;
        throw new Error(`硅基流动余额查询失败：${msg.slice(0, 140)}`);
      }
      const d = body.data?.data || {};
      const total = Number(d.totalBalance ?? d.balance ?? 0);
      const charge = Number(d.chargeBalance ?? 0);
      const gift = Number(d.balance ?? 0);
      return {
        supported: true,
        providerHint: '硅基流动 SiliconFlow',
        currency: 'CNY',
        availableBalance: Number.isFinite(total) ? total : 0,
        detailText: `¥${Number.isFinite(total) ? total.toFixed(2) : '0.00'} CNY`,
        rawBreakdown: [
          { label: '总余额', value: `¥${Number.isFinite(total) ? total.toFixed(2) : '0.00'}` },
          { label: '充值余额', value: `¥${Number.isFinite(charge) ? charge.toFixed(2) : '0.00'}` },
          { label: '赠送余额', value: `¥${Number.isFinite(gift) ? gift.toFixed(2) : '0.00'}` },
        ],
        message: '已实时获取硅基流动账户余额',
      };
    }

    if (isMoonshot) {
      const endpoint = `${parsedUrl.origin}/v1/users/me/balance`;
      assertSafeApiEndpointUrl(endpoint);
      const res = await fetch(endpoint, { method: 'GET', headers, signal: controller.signal });
      const body = await parseJsonBodySafe(res);
      if (!res.ok || !body.ok) {
        const msg = body.ok
          ? String(body.data?.error?.message || body.data?.message || `HTTP ${res.status}`)
          : `HTTP ${res.status}`;
        throw new Error(`Kimi 余额查询失败：${msg.slice(0, 140)}`);
      }
      const d = body.data?.data || {};
      const available = Number(d.available_balance ?? 0);
      const cash = Number(d.cash_balance ?? 0);
      const voucher = Number(d.voucher_balance ?? 0);
      return {
        supported: true,
        providerHint: 'Kimi (Moonshot)',
        currency: 'CNY',
        availableBalance: Number.isFinite(available) ? available : 0,
        detailText: `¥${Number.isFinite(available) ? available.toFixed(2) : '0.00'} CNY`,
        rawBreakdown: [
          { label: '可用余额', value: `¥${Number.isFinite(available) ? available.toFixed(2) : '0.00'}` },
          { label: '现金余额', value: `¥${Number.isFinite(cash) ? cash.toFixed(2) : '0.00'}` },
          { label: '代金券余额', value: `¥${Number.isFinite(voucher) ? voucher.toFixed(2) : '0.00'}` },
        ],
        message: '已实时获取 Kimi (Moonshot) 账户余额',
      };
    }

    // OpenRouter
    const endpoint = `${parsedUrl.origin}/api/v1/credits`;
    assertSafeApiEndpointUrl(endpoint);
    const res = await fetch(endpoint, { method: 'GET', headers, signal: controller.signal });
    const body = await parseJsonBodySafe(res);
    if (!res.ok || !body.ok) {
      const msg = body.ok
        ? String(body.data?.error?.message || `HTTP ${res.status}`)
        : `HTTP ${res.status}`;
      throw new Error(`OpenRouter 额度查询失败：${msg.slice(0, 140)}`);
    }
    const d = body.data?.data || {};
    const totalCredits = Number(d.total_credits ?? 0);
    const totalUsage = Number(d.total_usage ?? 0);
    const remaining = Math.max(0, totalCredits - totalUsage);
    return {
      supported: true,
      providerHint: 'OpenRouter',
      currency: 'USD',
      availableBalance: Number(remaining.toFixed(4)),
      detailText: `$${remaining.toFixed(4)} USD`,
      rawBreakdown: [
        { label: '剩余额度', value: `$${remaining.toFixed(4)}` },
        { label: '累计充值', value: `$${totalCredits.toFixed(4)}` },
        { label: '累计已用', value: `$${totalUsage.toFixed(4)}` },
      ],
      message: '已实时获取 OpenRouter 账户额度',
    };
  } finally {
    clearTimeout(timer);
  }
}

function getGeminiClient(apiKey: string, customBaseUrl?: string) {
  const httpOptions: Record<string, any> = {
    headers: {
      'User-Agent': 'everything-has-a-story',
    },
  };
  const cleanBase = normalizeApiBaseUrl(customBaseUrl || '');
  const lower = cleanBase.toLowerCase();
  const isNonGeminiNativeBase =
    !cleanBase ||
    lower.includes('/openai') ||
    lower.includes('openai.com') ||
    lower.includes('deepseek.com') ||
    lower.includes('siliconflow.') ||
    lower.includes('moonshot.') ||
    lower.includes('dashscope.aliyuncs.com') ||
    lower.includes('bigmodel.cn') ||
    lower.includes('openrouter.ai') ||
    lower.includes('11434') ||
    lower.includes('1234');
  if (!isNonGeminiNativeBase && /^https?:\/\//i.test(cleanBase)) {
    httpOptions.baseUrl = cleanBase;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions,
  });
}

export function formatApiError(error: any): { status: number; message: string } {
  const raw = String(error?.message || error || '');
  const lower = raw.toLowerCase();

  if (lower.includes('429') || lower.includes('quota') || lower.includes('resource_exhausted')) {
    return {
      status: 429,
      message: '当前 API 额度已达上限（429），请在右上角「接口」中检查账号余额或切换其他开放模型接口。',
    };
  }
  if (
    lower.includes('403') ||
    lower.includes('permission_denied') ||
    lower.includes('api_key_invalid') ||
    lower.includes('401') ||
    lower.includes('unauthorized')
  ) {
    return {
      status: 401,
      message: 'API Key 无效或未填写（401/403），请点击右上角「接口」填入有效的 API Key 后重试。',
    };
  }
  // Preserve rich, actionable Chinese diagnostics (e.g. text-only provider hints, HTML endpoint guidance)
  if (
    raw.includes('仅提供文本对话模型') ||
    raw.includes('返回了网页（HTML）') ||
    raw.includes('开放生图接口错误')
  ) {
    return {
      status: lower.includes('404') ? 404 : 400,
      message: raw.length > 260 ? raw.slice(0, 260) + '...' : raw,
    };
  }
  if (error?.code === 'USER_ABORTED' || raw.includes('已手动停止')) {
    return {
      status: 499,
      message: '已手动停止生图。',
    };
  }
  if (lower.includes('404') || lower.includes('not_found')) {
    return {
      status: 404,
      message: '请求的接口路径或模型 ID 不存在（404），请在右上角「接口」核对 Base URL 与模型名称。',
    };
  }
  if (lower.includes('abort') || lower.includes('timeout') || raw.includes('超时')) {
    return {
      status: 504,
      message: raw.includes('超时')
        ? raw.slice(0, 260)
        : '接口请求超时，请检查网络连接或在「接口」中调整超时时间。',
    };
  }

  return {
    status: 500,
    message: raw.length > 240 ? raw.slice(0, 240) + '...' : raw || '服务端请求失败，请稍后重试',
  };
}

export function extractJsonFromText(rawText: string): any {
  if (!rawText) return null;
  let text = rawText.trim();
  if (text.startsWith('```json')) {
    text = text.replace(/^```json\s*/, '').replace(/\s*```$/, '');
  } else if (text.startsWith('```')) {
    text = text.replace(/^```\s*/, '').replace(/\s*```$/, '');
  }
  try {
    return JSON.parse(text);
  } catch {
    const firstBrace = text.indexOf('{');
    const firstBracket = text.indexOf('[');
    const startIdx =
      firstBrace !== -1 && firstBracket !== -1
        ? Math.min(firstBrace, firstBracket)
        : firstBrace !== -1
        ? firstBrace
        : firstBracket;

    const lastBrace = text.lastIndexOf('}');
    const lastBracket = text.lastIndexOf(']');
    const endIdx = Math.max(lastBrace, lastBracket);

    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
      try {
        return JSON.parse(text.substring(startIdx, endIdx + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

function resolveGeminiModel(requested?: string): string {
  const cleaned = (requested || '').trim();
  if (cleaned && /^[a-zA-Z0-9._/-]{3,100}$/.test(cleaned)) {
    return cleaned;
  }
  return DEFAULT_GEMINI_TEXT_MODEL;
}

export async function callUnifiedLLM(opts: {
  prompt: string;
  systemInstruction?: string;
  useSearch?: boolean;
  searchQuery?: string;
  seed?: number;
  apiConfig?: UniversalApiConfig;
  usageAction?: string;
  usageActionLabel?: string;
}): Promise<{
  text: string;
  webSources: { title: string; url: string }[];
  searchProviderLabel?: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    usageSource: 'api' | 'estimated';
    reportedCostUsd?: number;
  };
}> {
  const cfg = opts.apiConfig || {};
  const provider = inferEffectiveProvider(cfg);

  // Decoupled, model-agnostic web search (works with DeepSeek / Qwen / Ollama / OpenAI / Gemini)
  let searchContext = '';
  let searchProviderLabel: string | undefined;
  const webSources: { title: string; url: string }[] = [];

  if (opts.useSearch) {
    try {
      const searchRes = await runWebSearch(
        opts.searchQuery || opts.prompt.slice(0, 120),
        {
          searchProvider: cfg.searchProvider,
          searchApiKey: cfg.searchApiKey,
          searchEndpoint: cfg.searchEndpoint,
        },
        6
      );
      searchProviderLabel = searchRes.providerLabel;
      if (searchRes.items.length > 0) {
        searchContext = formatSearchResultsForPrompt(searchRes.items, searchRes.providerLabel);
        for (const item of searchRes.items) {
          if (item.url) {
            webSources.push({ title: item.source ? `${item.source} · ${item.title}` : item.title, url: item.url });
          }
        }
      }
    } catch (e) {
      console.warn('Web search skipped:', e);
    }
  }

  if (provider === 'universal') {
    const baseUrl = normalizeApiBaseUrl(cfg.baseUrl || process.env.UNIVERSAL_API_BASE_URL || '');
    if (!baseUrl) {
      throw new Error('开放接口 Base URL 未配置，请点击右上角「接口」选择预设或填写接口地址。');
    }
    assertSafeApiEndpointUrl(baseUrl);

    const model = (cfg.textModel || process.env.UNIVERSAL_API_MODEL || 'deepseek-chat').trim();
    const apiKey = (cfg.apiKey || process.env.UNIVERSAL_API_KEY || '').trim();
    const timeoutMs = Number(cfg.timeoutMs) || 60000;
    const providerHint = guessProviderHint(baseUrl, 'universal');

    const messages: { role: string; content: string }[] = [];
    if (opts.systemInstruction) {
      messages.push({ role: 'system', content: opts.systemInstruction });
    }
    const fullUserPrompt = opts.prompt + searchContext;
    messages.push({ role: 'user', content: fullUserPrompt });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (apiKey) {
        headers['Authorization'] = `Bearer ${apiKey}`;
      }

      const endpoint = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model,
          messages,
          temperature: typeof cfg.universalTemperature === 'number' ? cfg.universalTemperature : 0.7,
        }),
      });

      const parsed = await parseJsonBodySafe(response);
      if (!response.ok) {
        const errDetail = parsed.ok
          ? String(parsed.data?.error?.message || JSON.stringify(parsed.data)).slice(0, 200)
          : parsed.isHtml
          ? buildHtmlEndpointHint(baseUrl)
          : parsed.rawText.slice(0, 200);
        throw new Error(`开放接口请求失败 (${response.status}): ${errDetail}`);
      }
      if (!parsed.ok) {
        throw new Error(buildHtmlEndpointHint(baseUrl));
      }

      const data: any = parsed.data;
      const text = data?.choices?.[0]?.message?.content || '';

      const rawUsage = data?.usage;
      const hasApiUsage =
        rawUsage &&
        (typeof rawUsage.prompt_tokens === 'number' ||
          typeof rawUsage.completion_tokens === 'number' ||
          typeof rawUsage.total_tokens === 'number');
      const promptTokens = hasApiUsage
        ? Number(rawUsage.prompt_tokens || 0)
        : estimateRoughTokensFromText((opts.systemInstruction || '') + '\n' + fullUserPrompt);
      const completionTokens = hasApiUsage
        ? Number(rawUsage.completion_tokens || 0)
        : estimateRoughTokensFromText(text);
      const totalTokens = hasApiUsage
        ? Number(rawUsage.total_tokens || promptTokens + completionTokens)
        : promptTokens + completionTokens;
      const reportedCostUsd =
        typeof rawUsage?.cost === 'number' && Number.isFinite(rawUsage.cost) && rawUsage.cost >= 0
          ? rawUsage.cost
          : undefined;
      const usageSource: 'api' | 'estimated' = hasApiUsage ? 'api' : 'estimated';

      void recordAiUsage({
        action: opts.usageAction || 'text-generate',
        actionLabel: opts.usageActionLabel || '文本生成',
        kind: 'text',
        provider: providerHint,
        model,
        promptTokens,
        completionTokens,
        totalTokens,
        usageSource,
        reportedCostUsd,
      });

      return {
        text,
        webSources,
        searchProviderLabel,
        usage: { promptTokens, completionTokens, totalTokens, usageSource, reportedCostUsd },
      };
    } finally {
      clearTimeout(timer);
    }
  }

  // Open Gemini API (pure LLM without Google Search coupling; uses the same decoupled search context above)
  const geminiKey = (cfg.apiKey || process.env.GEMINI_API_KEY || '').trim();
  if (!geminiKey) {
    throw new Error('请点击右上角「接口」填写你的 Gemini API Key（或切换至 DeepSeek / 通义千问等开放接口）。');
  }

  const ai = getGeminiClient(geminiKey, cfg.baseUrl);
  const model = resolveGeminiModel(cfg.textModel);

  const config: any = {};
  if (opts.systemInstruction) {
    config.systemInstruction = opts.systemInstruction;
  }
  if (opts.seed !== undefined) {
    config.seed = opts.seed;
  }

  const fullUserPrompt = opts.prompt + searchContext;
  const response = await ai.models.generateContent({
    model,
    contents: fullUserPrompt,
    config,
  });

  const text = response.text || '';
  const meta: any = (response as any)?.usageMetadata;
  const hasApiUsage =
    meta &&
    (typeof meta.promptTokenCount === 'number' ||
      typeof meta.candidatesTokenCount === 'number' ||
      typeof meta.totalTokenCount === 'number');
  const promptTokens = hasApiUsage
    ? Number(meta.promptTokenCount || 0)
    : estimateRoughTokensFromText((opts.systemInstruction || '') + '\n' + fullUserPrompt);
  const completionTokens = hasApiUsage
    ? Number(meta.candidatesTokenCount || 0)
    : estimateRoughTokensFromText(text);
  const totalTokens = hasApiUsage
    ? Number(meta.totalTokenCount || promptTokens + completionTokens)
    : promptTokens + completionTokens;
  const usageSource: 'api' | 'estimated' = hasApiUsage ? 'api' : 'estimated';

  void recordAiUsage({
    action: opts.usageAction || 'text-generate',
    actionLabel: opts.usageActionLabel || '文本生成',
    kind: 'text',
    provider: 'Google Gemini',
    model,
    promptTokens,
    completionTokens,
    totalTokens,
    usageSource,
  });

  return {
    text,
    webSources,
    searchProviderLabel,
    usage: { promptTokens, completionTokens, totalTokens, usageSource },
  };
}

export async function streamUnifiedLLM(opts: {
  prompt: string;
  systemInstruction?: string;
  apiConfig?: UniversalApiConfig;
  onChunk: (delta: string) => void;
  usageAction?: string;
  usageActionLabel?: string;
}): Promise<string> {
  const cfg = opts.apiConfig || {};
  const provider = inferEffectiveProvider(cfg);

  if (provider === 'universal') {
    const baseUrl = normalizeApiBaseUrl(cfg.baseUrl || process.env.UNIVERSAL_API_BASE_URL || '');
    if (!baseUrl) {
      throw new Error('开放接口 Base URL 未配置，请点击右上角「接口」填写接口地址与 API Key。');
    }
    assertSafeApiEndpointUrl(baseUrl);

    const model = (cfg.textModel || process.env.UNIVERSAL_API_MODEL || 'deepseek-chat').trim();
    const apiKey = (cfg.apiKey || process.env.UNIVERSAL_API_KEY || '').trim();
    const timeoutMs = Number(cfg.timeoutMs) || 90000;
    const providerHint = guessProviderHint(baseUrl, 'universal');

    const messages: { role: string; content: string }[] = [];
    if (opts.systemInstruction) {
      messages.push({ role: 'system', content: opts.systemInstruction });
    }
    messages.push({ role: 'user', content: opts.prompt });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

      const endpoint = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;
      const baseBody = {
        model,
        messages,
        stream: true,
        temperature: typeof cfg.universalTemperature === 'number' ? cfg.universalTemperature : 0.7,
      };

      let response = await fetch(endpoint, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          ...baseBody,
          stream_options: { include_usage: true },
        }),
      });

      // Fallback for older OpenAI-compatible gateways that reject `stream_options`
      if (response.status === 400) {
        const errText = await response.text();
        if (/stream_options|include_usage|unknown|unrecognized/i.test(errText)) {
          response = await fetch(endpoint, {
            method: 'POST',
            headers,
            signal: controller.signal,
            body: JSON.stringify(baseBody),
          });
        } else {
          throw new Error(`开放接口流式请求失败 (400): ${errText.slice(0, 200)}`);
        }
      }

      if (!response.ok || !response.body) {
        const errText = await response.text();
        throw new Error(`开放接口流式请求失败 (${response.status}): ${errText.slice(0, 200)}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let fullText = '';
      let streamUsage: any = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (payload === '[DONE]') continue;
          try {
            const parsed = JSON.parse(payload);
            if (parsed?.usage && typeof parsed.usage === 'object') {
              streamUsage = parsed.usage;
            }
            const delta = parsed?.choices?.[0]?.delta?.content || '';
            if (delta) {
              fullText += delta;
              opts.onChunk(delta);
            }
          } catch {
            // ignore incomplete SSE JSON lines
          }
        }
      }

      const hasApiUsage =
        streamUsage &&
        (typeof streamUsage.prompt_tokens === 'number' ||
          typeof streamUsage.completion_tokens === 'number' ||
          typeof streamUsage.total_tokens === 'number');
      const promptTokens = hasApiUsage
        ? Number(streamUsage.prompt_tokens || 0)
        : estimateRoughTokensFromText((opts.systemInstruction || '') + '\n' + opts.prompt);
      const completionTokens = hasApiUsage
        ? Number(streamUsage.completion_tokens || 0)
        : estimateRoughTokensFromText(fullText);
      const totalTokens = hasApiUsage
        ? Number(streamUsage.total_tokens || promptTokens + completionTokens)
        : promptTokens + completionTokens;
      const reportedCostUsd =
        typeof streamUsage?.cost === 'number' && Number.isFinite(streamUsage.cost) && streamUsage.cost >= 0
          ? streamUsage.cost
          : undefined;

      void recordAiUsage({
        action: opts.usageAction || 'stream-write',
        actionLabel: opts.usageActionLabel || '流式写作',
        kind: 'text',
        provider: providerHint,
        model,
        promptTokens,
        completionTokens,
        totalTokens,
        usageSource: hasApiUsage ? 'api' : 'estimated',
        reportedCostUsd,
      });

      return fullText;
    } finally {
      clearTimeout(timer);
    }
  }

  const geminiKey = (cfg.apiKey || process.env.GEMINI_API_KEY || '').trim();
  if (!geminiKey) {
    throw new Error('请点击右上角「接口」填写你的 Gemini API Key。');
  }

  const ai = getGeminiClient(geminiKey, cfg.baseUrl);
  const model = resolveGeminiModel(cfg.textModel);
  const config: any = {};
  if (opts.systemInstruction) {
    config.systemInstruction = opts.systemInstruction;
  }

  const stream = await ai.models.generateContentStream({
    model,
    contents: opts.prompt,
    config,
  });

  let fullText = '';
  let lastUsageMeta: any = null;
  for await (const chunk of stream) {
    if ((chunk as any)?.usageMetadata) {
      lastUsageMeta = (chunk as any).usageMetadata;
    }
    const delta = chunk.text || '';
    if (delta) {
      fullText += delta;
      opts.onChunk(delta);
    }
  }

  const hasApiUsage =
    lastUsageMeta &&
    (typeof lastUsageMeta.promptTokenCount === 'number' ||
      typeof lastUsageMeta.candidatesTokenCount === 'number' ||
      typeof lastUsageMeta.totalTokenCount === 'number');
  const promptTokens = hasApiUsage
    ? Number(lastUsageMeta.promptTokenCount || 0)
    : estimateRoughTokensFromText((opts.systemInstruction || '') + '\n' + opts.prompt);
  const completionTokens = hasApiUsage
    ? Number(lastUsageMeta.candidatesTokenCount || 0)
    : estimateRoughTokensFromText(fullText);
  const totalTokens = hasApiUsage
    ? Number(lastUsageMeta.totalTokenCount || promptTokens + completionTokens)
    : promptTokens + completionTokens;

  void recordAiUsage({
    action: opts.usageAction || 'stream-write',
    actionLabel: opts.usageActionLabel || '流式写作',
    kind: 'text',
    provider: 'Google Gemini',
    model,
    promptTokens,
    completionTokens,
    totalTokens,
    usageSource: hasApiUsage ? 'api' : 'estimated',
  });

  return fullText;
}

export type ImageGenerationPlan =
  | {
      mode: 'gemini';
      apiKey: string;
      baseUrl?: string;
      model: string;
    }
  | {
      mode: 'openai_compat';
      candidateEndpoints: string[];
      chatEndpoints: string[];
      geminiHttpEndpoint?: string;
      preferChatFirst: boolean;
      explicitMode?: 'images' | 'chat' | 'gemini_http';
      apiKey: string;
      model: string;
    }
  | {
      mode: 'unsupported_text_only';
      providerName: string;
    }
  | {
      mode: 'missing_config';
    };

function detectTextOnlyProviderName(baseUrl: string): string | null {
  const lower = (baseUrl || '').toLowerCase();
  if (lower.includes('deepseek.com')) return 'DeepSeek';
  if (lower.includes('moonshot.')) return 'Kimi (Moonshot)';
  if (lower.includes('groq.com')) return 'Groq';
  if (lower.includes('11434')) return '本地 Ollama';
  if (lower.includes('1234')) return '本地 LM Studio';
  return null;
}

function isSafeImageResultUrl(raw: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
    return trimmed.replace(/\s+/g, '');
  }
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return u.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function extractImageFromChatCompletion(data: any): string | null {
  const msg = data?.choices?.[0]?.message;
  if (!msg) return null;

  // 1. OpenRouter / NewAPI `message.images` array
  if (Array.isArray(msg.images)) {
    for (const img of msg.images) {
      const urlCandidate = img?.image_url?.url || img?.url;
      if (typeof urlCandidate === 'string') {
        const safe = isSafeImageResultUrl(urlCandidate);
        if (safe) return safe;
      }
      if (typeof img?.b64_json === 'string' && img.b64_json.trim()) {
        return `data:image/png;base64,${img.b64_json.trim()}`;
      }
    }
  }

  // 2. Multimodal array `message.content`
  let textToScan = '';
  if (Array.isArray(msg.content)) {
    for (const part of msg.content) {
      if (!part) continue;
      const urlCandidate =
        part?.image_url?.url ||
        (typeof part?.image_url === 'string' ? part.image_url : '') ||
        (part?.type === 'image' ? part?.url : '');
      if (urlCandidate) {
        const safe = isSafeImageResultUrl(urlCandidate);
        if (safe) return safe;
      }
      const inline = part?.inline_data || part?.inlineData;
      if (inline?.data) {
        const mime = inline.mime_type || inline.mimeType || 'image/png';
        if (/^image\/(png|jpeg|jpg|webp|gif)$/i.test(mime)) {
          return `data:${mime};base64,${String(inline.data).replace(/\s+/g, '')}`;
        }
      }
      if (typeof part?.text === 'string') {
        textToScan += '\n' + part.text;
      }
    }
  } else if (typeof msg.content === 'string') {
    textToScan = msg.content;
  }

  if (!textToScan) return null;

  // 3. Markdown image syntax `![alt](url-or-data-uri)`
  const mdMatches = textToScan.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g);
  for (const m of mdMatches) {
    const safe = isSafeImageResultUrl(m[1]);
    if (safe) return safe;
  }

  // 4. Inline base64 data URI
  const dataUriMatch = textToScan.match(/data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]{32,}/i);
  if (dataUriMatch) {
    return dataUriMatch[0];
  }

  // 5. Direct HTTP(S) image link inside reply text
  const urlMatches = Array.from(textToScan.matchAll(/https?:\/\/[^\s"'<>)\]]+/gi)).map((m) =>
    m[0].replace(/[.,;!?]+$/, '')
  );
  const preferredUrl =
    urlMatches.find((u) => /\.(png|jpe?g|webp|gif)(?:[?#]|$)/i.test(u)) ||
    urlMatches.find((u) => /(oaidalle|blob\.core|images|img|file|cdn|oss|cos|r2\.dev|storage)/i.test(u)) ||
    urlMatches[0];
  if (preferredUrl) {
    return isSafeImageResultUrl(preferredUrl);
  }

  return null;
}

export function extractImageFromGeminiResponse(data: any): string | null {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return null;
  for (const part of parts) {
    const inline = part?.inlineData || part?.inline_data;
    if (inline?.data) {
      const mime = inline.mimeType || inline.mime_type || 'image/jpeg';
      if (/^image\/(png|jpeg|jpg|webp|gif)$/i.test(mime)) {
        return `data:${mime};base64,${String(inline.data).replace(/\s+/g, '')}`;
      }
    }
  }
  return null;
}

function buildRelayCandidates(
  rawEndpointOrBase: string,
  suffix: '/images/generations' | '/chat/completions'
): string[] {
  const trimmed = (rawEndpointOrBase || '').trim().replace(/\/+$/, '');
  if (!trimmed) return [];
  if (trimmed.toLowerCase().endsWith(suffix)) {
    return [trimmed];
  }
  const cleanBase = normalizeApiBaseUrl(trimmed);
  const hasVersionSuffix = /\/(v\d+[a-z0-9-]*|openai|compatible-mode\/v\d+)$/i.test(cleanBase);
  if (hasVersionSuffix) {
    return [`${cleanBase}${suffix}`];
  }
  // Prioritize `/v1/...` first because nearly all third-party relays (OneAPI/NewAPI) mount APIs under `/v1`
  // while root paths serve the relay's HTML dashboard SPA.
  return [`${cleanBase}/v1${suffix}`, `${cleanBase}${suffix}`];
}

function buildGeminiHttpRelayEndpoint(rawBase: string, model: string): string | undefined {
  const trimmed = (rawBase || '').trim().replace(/\/+$/, '');
  if (!trimmed) return undefined;
  if (/:generateContent$/i.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(normalizeApiBaseUrl(trimmed));
    return `${parsed.origin}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  } catch {
    return undefined;
  }
}

function isChatPreferredImageModel(model: string): boolean {
  return /(gpt-4o-image|sora_image|gemini.*image|nano-banana|midjourney|mj_)/i.test(model || '');
}

function resolveGeminiImageModelName(requested?: string): string {
  const cleaned = (requested || '').trim();
  if (cleaned && /^(gemini|imagen)/i.test(cleaned)) {
    return cleaned;
  }
  return DEFAULT_GEMINI_IMAGE_MODEL;
}

export function resolveImageGenerationPlan(
  cfg: UniversalApiConfig = {},
  env: Record<string, string | undefined> = process.env
): ImageGenerationPlan {
  const provider = inferEffectiveProvider(cfg);
  const rawCustomImageEndpoint = (cfg.imageEndpoint || env.UNIVERSAL_IMAGE_ENDPOINT || '').trim().replace(/\/+$/, '');
  const baseUrl = normalizeApiBaseUrl(cfg.baseUrl || env.UNIVERSAL_API_BASE_URL || '');
  const lowerCustomImg = rawCustomImageEndpoint.toLowerCase();
  const lowerBase = baseUrl.toLowerCase();

  const rawEnvGeminiKey = (env.GEMINI_API_KEY || '').trim();
  const validEnvGeminiKey = rawEnvGeminiKey && rawEnvGeminiKey !== 'MY_GEMINI_API_KEY' ? rawEnvGeminiKey : '';

  // 1. Official Google Gemini endpoint or native Gemini provider (including Gemini OpenAI-compat URL)
  const isGeminiImageEndpoint = lowerCustomImg.includes('generativelanguage.googleapis.com');
  const isGeminiMainBase = !rawCustomImageEndpoint && lowerBase.includes('generativelanguage.googleapis.com');
  if (isGeminiImageEndpoint || (!rawCustomImageEndpoint && (provider === 'gemini' || isGeminiMainBase))) {
    const geminiKey = (cfg.imageApiKey || cfg.apiKey || validEnvGeminiKey || '').trim();
    return {
      mode: 'gemini',
      apiKey: geminiKey,
      baseUrl: isGeminiImageEndpoint ? rawCustomImageEndpoint : baseUrl,
      model: resolveGeminiImageModelName(cfg.imageModel),
    };
  }

  // 2. User explicitly configured a dedicated third-party / OpenAI-compatible image endpoint
  if (rawCustomImageEndpoint) {
    const model = (cfg.imageModel || 'dall-e-3').trim();
    const explicitMode = /:generateContent$/i.test(rawCustomImageEndpoint)
      ? 'gemini_http'
      : /\/chat\/completions$/i.test(rawCustomImageEndpoint)
      ? 'chat'
      : /\/images\/generations$/i.test(rawCustomImageEndpoint)
      ? 'images'
      : undefined;
    const isGeminiLikeModel = /(gemini|imagen|nano-banana)/i.test(model);
    return {
      mode: 'openai_compat',
      candidateEndpoints: buildRelayCandidates(rawCustomImageEndpoint, '/images/generations'),
      chatEndpoints: buildRelayCandidates(rawCustomImageEndpoint, '/chat/completions'),
      geminiHttpEndpoint:
        explicitMode === 'gemini_http' || isGeminiLikeModel
          ? buildGeminiHttpRelayEndpoint(rawCustomImageEndpoint, model)
          : undefined,
      preferChatFirst: explicitMode === 'chat' || (explicitMode !== 'images' && isChatPreferredImageModel(model)),
      explicitMode,
      apiKey: (cfg.imageApiKey || cfg.apiKey || env.UNIVERSAL_API_KEY || '').trim(),
      model,
    };
  }

  // 3. No dedicated imageEndpoint: guard known text-only official providers (DeepSeek / Kimi / Ollama / Groq)
  const textOnlyName = detectTextOnlyProviderName(baseUrl);
  if (textOnlyName) {
    if (validEnvGeminiKey) {
      return {
        mode: 'gemini',
        apiKey: validEnvGeminiKey,
        model: resolveGeminiImageModelName(cfg.imageModel),
      };
    }
    return {
      mode: 'unsupported_text_only',
      providerName: textOnlyName,
    };
  }

  // 4. Third-party relay (OneAPI / NewAPI / OpenRouter / custom proxy) or OpenAI-compatible main endpoint
  if (baseUrl) {
    const model = (cfg.imageModel || 'dall-e-3').trim();
    const isGeminiLikeModel = /(gemini|imagen|nano-banana)/i.test(model);
    return {
      mode: 'openai_compat',
      candidateEndpoints: buildRelayCandidates(baseUrl, '/images/generations'),
      chatEndpoints: buildRelayCandidates(baseUrl, '/chat/completions'),
      geminiHttpEndpoint: isGeminiLikeModel ? buildGeminiHttpRelayEndpoint(baseUrl, model) : undefined,
      preferChatFirst: isChatPreferredImageModel(model),
      apiKey: (cfg.imageApiKey || cfg.apiKey || env.UNIVERSAL_API_KEY || '').trim(),
      model,
    };
  }

  if (validEnvGeminiKey) {
    return {
      mode: 'gemini',
      apiKey: validEnvGeminiKey,
      model: resolveGeminiImageModelName(cfg.imageModel),
    };
  }

  return { mode: 'missing_config' };
}

export interface ImageGenerationProgressEvent {
  stage: 'init' | 'request' | 'fallback' | 'saving' | 'done';
  message: string;
  endpoint?: string;
  model?: string;
  attempt?: number;
  totalAttempts?: number;
}

function createUserAbortError(): Error & { code?: string } {
  const err = new Error('生图已手动停止') as Error & { code?: string };
  err.name = 'AbortError';
  err.code = 'USER_ABORTED';
  return err;
}

function formatEndpointForLog(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    return `${u.host}${u.pathname}`;
  } catch {
    return rawUrl.slice(0, 80);
  }
}

function createAttemptAbortScope(externalSignal: AbortSignal | undefined, timeoutMs: number) {
  const controller = new AbortController();
  let timedOut = false;
  let userAborted = false;

  const onExternalAbort = () => {
    userAborted = true;
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      userAborted = true;
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  return {
    signal: controller.signal,
    isTimedOut: () => timedOut,
    isUserAborted: () => userAborted || Boolean(externalSignal?.aborted),
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

export async function generateImageUnified(opts: {
  promptEn?: string;
  promptZh?: string;
  aspectRatio?: string;
  apiConfig?: UniversalApiConfig;
  usageAction?: string;
  usageActionLabel?: string;
  signal?: AbortSignal;
  onProgress?: (event: ImageGenerationProgressEvent) => void;
}): Promise<string> {
  const cfg = opts.apiConfig || {};
  const emitProgress = (event: ImageGenerationProgressEvent) => {
    try {
      opts.onProgress?.(event);
    } catch {
      // ignore progress callback errors
    }
  };

  if (opts.signal?.aborted) {
    throw createUserAbortError();
  }

  const validRatio = ['1:1', '3:4', '4:3', '9:16', '16:9'].includes(opts.aspectRatio || '')
    ? opts.aspectRatio!
    : '16:9';
  const finalPrompt = opts.promptEn || opts.promptZh || 'A peaceful cinematic documentary scene';
  // Image generation models typically take 10–45s; enforce a sane per-attempt ceiling (default 75s) so hung relays never freeze forever
  const perAttemptTimeoutMs = Math.min(Math.max(Number(cfg.timeoutMs) || 75_000, 15_000), 180_000);
  const timeoutSec = Math.round(perAttemptTimeoutMs / 1000);

  const plan = resolveImageGenerationPlan(cfg);

  if (plan.mode === 'unsupported_text_only') {
    throw new Error(
      `当前主接口（${plan.providerName}）仅提供文本对话模型，暂不支持 AI 生图。请点击「检查生图接口」→「生图与联网」单独配置生图接口（如第三方中转站、硅基流动、OpenAI 或 Gemini），或直接使用下方的免费文字封面与本地上传功能。`
    );
  }

  if (plan.mode === 'missing_config') {
    throw new Error(
      '请在右上角「接口」→「生图与联网」中填写开放生图接口地址（如第三方中转站 / 硅基流动 / OpenAI）或配置 Gemini API Key。'
    );
  }

  // OpenAI-compatible & Third-Party Relay image engine:
  // Supports /v1/images/generations, /v1/chat/completions (multimodal & markdown image relays), and Gemini HTTP relays
  if (plan.mode === 'openai_compat') {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (plan.apiKey) headers['Authorization'] = `Bearer ${plan.apiKey}`;

    const openaiSizeMap: Record<string, string> = {
      '16:9': '1792x1024',
      '4:3': '1024x1024',
      '1:1': '1024x1024',
      '3:4': '1024x1792',
      '9:16': '1024x1792',
    };
    const siliconFlowSizeMap: Record<string, string> = {
      '16:9': '1024x576',
      '4:3': '1024x768',
      '1:1': '1024x1024',
      '3:4': '768x1024',
      '9:16': '576x1024',
    };

    const imageModel = plan.model || 'dall-e-3';
    const triedUrls: string[] = [];
    let lastStatus = 0;
    let lastErrDetail = '';
    let lastWasHtml = false;
    let attemptCount = 0;

    emitProgress({
      stage: 'init',
      model: imageModel,
      message: `已连接开放生图引擎（模型：${imageModel}，单次超时上限 ${timeoutSec} 秒）`,
    });

    const recordImageCall = (endpoint: string, usageObj?: any) => {
      const reportedCostUsd =
        typeof usageObj?.cost === 'number' && Number.isFinite(usageObj.cost) && usageObj.cost >= 0
          ? usageObj.cost
          : undefined;
      void recordAiUsage({
        action: opts.usageAction || 'generate-image-ai',
        actionLabel: opts.usageActionLabel || 'AI 生图',
        kind: 'image',
        provider: guessProviderHint(endpoint, 'universal'),
        model: imageModel,
        promptTokens: Number(usageObj?.input_tokens || usageObj?.prompt_tokens || usageObj?.promptTokenCount || 0),
        completionTokens: Number(
          usageObj?.output_tokens || usageObj?.completion_tokens || usageObj?.candidatesTokenCount || 0
        ),
        totalTokens: Number(usageObj?.total_tokens || usageObj?.totalTokenCount || 0),
        imageCount: 1,
        usageSource: 'api',
        reportedCostUsd,
      });
    };

    const tryImagesGenerations = async (): Promise<string | null> => {
      for (const endpoint of plan.candidateEndpoints) {
        if (opts.signal?.aborted) throw createUserAbortError();
        assertSafeApiEndpointUrl(endpoint);
        triedUrls.push(endpoint);
        attemptCount += 1;
        const shortEndpoint = formatEndpointForLog(endpoint);
        const isSiliconFlow = endpoint.toLowerCase().includes('siliconflow.');

        emitProgress({
          stage: 'request',
          endpoint: shortEndpoint,
          model: imageModel,
          attempt: attemptCount,
          message: `正在请求标准生图接口：${shortEndpoint}（等待模型绘制出图…）`,
        });

        const buildPayload = (includeResponseFormat: boolean) => {
          if (isSiliconFlow) {
            return {
              model: imageModel,
              prompt: finalPrompt,
              image_size: siliconFlowSizeMap[validRatio] || '1024x1024',
              batch_size: 1,
            };
          }
          return {
            model: imageModel,
            prompt: finalPrompt,
            n: 1,
            size: openaiSizeMap[validRatio] || '1024x1024',
            ...(includeResponseFormat ? { response_format: 'b64_json' } : {}),
          };
        };

        const scope = createAttemptAbortScope(opts.signal, perAttemptTimeoutMs);
        try {
          let imgRes = await fetch(endpoint, {
            method: 'POST',
            headers,
            signal: scope.signal,
            body: JSON.stringify(buildPayload(true)),
          });
          let imgParsed = await parseJsonBodySafe(imgRes);

          if (
            !isSiliconFlow &&
            imgRes.status === 400 &&
            /response_format|b64_json/i.test(imgParsed.ok ? JSON.stringify(imgParsed.data) : imgParsed.rawText)
          ) {
            emitProgress({
              stage: 'request',
              endpoint: shortEndpoint,
              model: imageModel,
              attempt: attemptCount,
              message: `接口不支持 b64_json 参数，正在自动切换默认返回格式重试…`,
            });
            imgRes = await fetch(endpoint, {
              method: 'POST',
              headers,
              signal: scope.signal,
              body: JSON.stringify(buildPayload(false)),
            });
            imgParsed = await parseJsonBodySafe(imgRes);
          }

          if (imgRes.status === 401 || imgRes.status === 403) {
            throw new Error('生图接口鉴权失败（401/403），请核对中转站 API Key 是否正确或是否有该生图模型权限。');
          }

          if (imgRes.ok && imgParsed.ok) {
            const imgJson: any = imgParsed.data;
            const b64 = imgJson?.data?.[0]?.b64_json || imgJson?.images?.[0]?.b64_json;
            const url = imgJson?.data?.[0]?.url || imgJson?.images?.[0]?.url;
            if (b64 || url) {
              recordImageCall(endpoint, imgJson?.usage);
              return b64 ? `data:image/png;base64,${b64}` : url;
            }
            const chatExtracted = extractImageFromChatCompletion(imgJson);
            if (chatExtracted) {
              recordImageCall(endpoint, imgJson?.usage);
              return chatExtracted;
            }
            lastErrDetail = '接口返回成功但未包含图片数据字段（data/images）';
            return null;
          }

          lastStatus = imgRes.status;
          lastWasHtml = !imgParsed.ok && imgParsed.isHtml;
          lastErrDetail = imgParsed.ok
            ? String(imgParsed.data?.error?.message || imgParsed.data?.message || JSON.stringify(imgParsed.data)).slice(0, 180)
            : imgParsed.isHtml
            ? '返回了网页 HTML'
            : imgParsed.rawText.slice(0, 180);

          if (!lastWasHtml && imgRes.status !== 404 && imgRes.status !== 405 && imgRes.status !== 501) {
            return null;
          }
        } catch (err: any) {
          if (scope.isUserAborted()) {
            throw createUserAbortError();
          }
          if (scope.isTimedOut()) {
            lastStatus = 504;
            lastErrDetail = `请求 ${shortEndpoint} 超时（${timeoutSec} 秒未返回）`;
            emitProgress({
              stage: 'fallback',
              endpoint: shortEndpoint,
              model: imageModel,
              message: `标准生图接口超时（${timeoutSec} 秒无响应），准备检查备用协议…`,
            });
            return null;
          }
          lastStatus = lastStatus || 502;
          lastErrDetail = err?.message || '网络连接失败';
          return null;
        } finally {
          scope.cleanup();
        }
      }
      return null;
    };

    const tryChatCompletionsImage = async (): Promise<string | null> => {
      for (const endpoint of plan.chatEndpoints) {
        if (opts.signal?.aborted) throw createUserAbortError();
        assertSafeApiEndpointUrl(endpoint);
        triedUrls.push(endpoint);
        attemptCount += 1;
        const shortEndpoint = formatEndpointForLog(endpoint);

        emitProgress({
          stage: 'request',
          endpoint: shortEndpoint,
          model: imageModel,
          attempt: attemptCount,
          message: `正在请求对话生图接口：${shortEndpoint}（模型：${imageModel}）…`,
        });

        const chatPrompt = `Please generate an image with aspect ratio ${validRatio} based on the following description:\n${finalPrompt}`;
        const baseBody: Record<string, any> = {
          model: imageModel,
          messages: [{ role: 'user', content: chatPrompt }],
          stream: false,
        };
        const shouldHintModalities = /(gemini|openrouter)/i.test(`${imageModel} ${endpoint}`);

        const scope = createAttemptAbortScope(opts.signal, perAttemptTimeoutMs);
        try {
          let res = await fetch(endpoint, {
            method: 'POST',
            headers,
            signal: scope.signal,
            body: JSON.stringify(
              shouldHintModalities ? { ...baseBody, modalities: ['image', 'text'] } : baseBody
            ),
          });
          let parsed = await parseJsonBodySafe(res);

          if (
            shouldHintModalities &&
            res.status === 400 &&
            /modalities|unknown|unrecognized|invalid/i.test(parsed.ok ? JSON.stringify(parsed.data) : parsed.rawText)
          ) {
            emitProgress({
              stage: 'request',
              endpoint: shortEndpoint,
              model: imageModel,
              attempt: attemptCount,
              message: `中转站不支持 modalities 字段，正在用标准对话格式重试…`,
            });
            res = await fetch(endpoint, {
              method: 'POST',
              headers,
              signal: scope.signal,
              body: JSON.stringify(baseBody),
            });
            parsed = await parseJsonBodySafe(res);
          }

          if (res.status === 401 || res.status === 403) {
            throw new Error('生图接口鉴权失败（401/403），请核对中转站 API Key 是否正确或是否有该生图模型权限。');
          }

          if (res.ok && parsed.ok) {
            const extracted = extractImageFromChatCompletion(parsed.data);
            if (extracted) {
              recordImageCall(endpoint, parsed.data?.usage);
              return extracted;
            }
            const replyPreview =
              typeof parsed.data?.choices?.[0]?.message?.content === 'string'
                ? parsed.data.choices[0].message.content.slice(0, 100)
                : '';
            lastErrDetail = replyPreview
              ? `模型仅返回了文本而未输出图片（${replyPreview}），请确认「生图模型 ID」填写的是支持出图的模型`
              : '对话生图接口未返回可识别的图片链接或 Base64 数据';
            return null;
          }

          lastStatus = res.status;
          lastWasHtml = !parsed.ok && parsed.isHtml;
          lastErrDetail = parsed.ok
            ? String(parsed.data?.error?.message || parsed.data?.message || JSON.stringify(parsed.data)).slice(0, 180)
            : parsed.isHtml
            ? '返回了网页 HTML'
            : parsed.rawText.slice(0, 180);

          if (!lastWasHtml && res.status !== 404 && res.status !== 405 && res.status !== 501) {
            return null;
          }
        } catch (err: any) {
          if (scope.isUserAborted()) {
            throw createUserAbortError();
          }
          if (scope.isTimedOut()) {
            lastStatus = 504;
            lastErrDetail = `请求 ${shortEndpoint} 超时（${timeoutSec} 秒未返回）`;
            emitProgress({
              stage: 'fallback',
              endpoint: shortEndpoint,
              model: imageModel,
              message: `对话生图接口超时（${timeoutSec} 秒无响应）…`,
            });
            return null;
          }
          lastStatus = lastStatus || 502;
          lastErrDetail = err?.message || '网络连接失败';
          return null;
        } finally {
          scope.cleanup();
        }
      }
      return null;
    };

    const tryGeminiHttpRelay = async (): Promise<string | null> => {
      if (!plan.geminiHttpEndpoint) return null;
      if (opts.signal?.aborted) throw createUserAbortError();
      const endpoint = plan.geminiHttpEndpoint;
      assertSafeApiEndpointUrl(endpoint);
      triedUrls.push(endpoint);
      attemptCount += 1;
      const shortEndpoint = formatEndpointForLog(endpoint);

      emitProgress({
        stage: 'request',
        endpoint: shortEndpoint,
        model: imageModel,
        attempt: attemptCount,
        message: `正在尝试 Gemini 协议中转接口：${shortEndpoint}…`,
      });

      const geminiHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (plan.apiKey) {
        geminiHeaders['Authorization'] = `Bearer ${plan.apiKey}`;
        geminiHeaders['x-goog-api-key'] = plan.apiKey;
      }

      const scope = createAttemptAbortScope(opts.signal, perAttemptTimeoutMs);
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: geminiHeaders,
          signal: scope.signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: finalPrompt }] }],
            generationConfig: {
              responseModalities: ['IMAGE', 'TEXT'],
              imageConfig: { aspectRatio: validRatio },
            },
          }),
        });
        const parsed = await parseJsonBodySafe(res);
        if (res.ok && parsed.ok) {
          const extracted = extractImageFromGeminiResponse(parsed.data);
          if (extracted) {
            recordImageCall(endpoint, parsed.data?.usageMetadata);
            return extracted;
          }
        }
        if (!res.ok) {
          lastStatus = res.status;
          lastErrDetail = parsed.ok
            ? String(parsed.data?.error?.message || JSON.stringify(parsed.data)).slice(0, 180)
            : parsed.rawText.slice(0, 180);
        }
        return null;
      } catch (err: any) {
        if (scope.isUserAborted()) {
          throw createUserAbortError();
        }
        if (scope.isTimedOut()) {
          lastStatus = 504;
          lastErrDetail = `请求 ${shortEndpoint} 超时（${timeoutSec} 秒未返回）`;
        }
        return null;
      } finally {
        scope.cleanup();
      }
    };

    const strategies: Array<{ label: string; run: () => Promise<string | null> }> =
      plan.explicitMode === 'gemini_http'
        ? [{ label: 'Gemini 协议', run: tryGeminiHttpRelay }]
        : plan.preferChatFirst
        ? [
            { label: '对话生图协议', run: tryChatCompletionsImage },
            { label: '标准生图协议', run: tryImagesGenerations },
            ...(plan.geminiHttpEndpoint ? [{ label: 'Gemini 协议', run: tryGeminiHttpRelay }] : []),
          ]
        : [
            { label: '标准生图协议', run: tryImagesGenerations },
            { label: '对话生图协议', run: tryChatCompletionsImage },
            ...(plan.geminiHttpEndpoint ? [{ label: 'Gemini 协议', run: tryGeminiHttpRelay }] : []),
          ];

    for (let i = 0; i < strategies.length; i++) {
      if (opts.signal?.aborted) throw createUserAbortError();
      const result = await strategies[i].run();
      if (result) return result;
      if (i < strategies.length - 1 && !opts.signal?.aborted) {
        emitProgress({
          stage: 'fallback',
          model: imageModel,
          message: `${strategies[i].label}未返回图片（${lastStatus ? `HTTP ${lastStatus}` : '无有效结果'}），正在切换【${strategies[i + 1].label}】…`,
        });
      }
    }

    const triedSummary = triedUrls.slice(0, 3).join(' , ');
    if (lastWasHtml) {
      throw new Error(
        `开放生图接口错误 (${lastStatus || 404}): 中转站返回了网页（HTML）而非 JSON（已尝试：${triedSummary}；模型：${imageModel}）。请核对生图接口地址是否为 API 域名（而非控制台网页），并确认该中转站支持生图模型「${imageModel}」。`
      );
    }
    throw new Error(
      `开放生图接口错误 (${lastStatus || 500}): ${lastErrDetail || '未获取到图片'}（模型：${imageModel}，请求：${triedSummary}）`
    );
  }

  // Open Gemini Native Image Generation
  if (!plan.apiKey) {
    throw new Error('请点击右上角「接口」填写 Gemini API Key 或配置开放生图接口。');
  }

  const ai = getGeminiClient(plan.apiKey, plan.baseUrl);
  const imageModel = plan.model || DEFAULT_GEMINI_IMAGE_MODEL;

  emitProgress({
    stage: 'request',
    model: imageModel,
    endpoint: plan.baseUrl ? formatEndpointForLog(plan.baseUrl) : 'generativelanguage.googleapis.com',
    message: `正在请求 Google Gemini 原生生图模型（${imageModel}，单次超时上限 ${timeoutSec} 秒）…`,
  });

  const scope = createAttemptAbortScope(opts.signal, perAttemptTimeoutMs);
  let response: any;
  try {
    const abortPromise = new Promise<never>((_, reject) => {
      if (scope.signal.aborted) {
        reject(scope.isUserAborted() ? createUserAbortError() : new Error(`Gemini 生图请求超时（${timeoutSec} 秒未返回）`));
        return;
      }
      scope.signal.addEventListener(
        'abort',
        () => {
          reject(
            scope.isUserAborted()
              ? createUserAbortError()
              : new Error(`Gemini 生图请求超时（${timeoutSec} 秒未返回），请检查网络或更换生图模型`)
          );
        },
        { once: true }
      );
    });

    response = await Promise.race([
      ai.models.generateContent({
        model: imageModel,
        contents: {
          parts: [{ text: finalPrompt }],
        },
        config: {
          abortSignal: scope.signal,
          imageConfig: {
            aspectRatio: validRatio as any,
          },
        },
      }),
      abortPromise,
    ]);
  } catch (err: any) {
    if (scope.isUserAborted()) {
      throw createUserAbortError();
    }
    if (scope.isTimedOut()) {
      throw new Error(`Gemini 生图请求超时（${timeoutSec} 秒未返回），请检查网络连接或在「接口」中调整超时时间。`);
    }
    throw err;
  } finally {
    scope.cleanup();
  }

  for (const part of response.candidates?.[0]?.content?.parts ?? []) {
    if (part.inlineData?.data) {
      const meta: any = (response as any)?.usageMetadata;
      void recordAiUsage({
        action: opts.usageAction || 'generate-image-ai',
        actionLabel: opts.usageActionLabel || 'AI 生图',
        kind: 'image',
        provider: 'Google Gemini',
        model: imageModel,
        promptTokens: Number(meta?.promptTokenCount || 0),
        completionTokens: Number(meta?.candidatesTokenCount || 0),
        totalTokens: Number(meta?.totalTokenCount || 0),
        imageCount: 1,
        usageSource: 'api',
      });
      const mime = part.inlineData.mimeType || 'image/jpeg';
      return `data:${mime};base64,${part.inlineData.data}`;
    }
  }

  throw new Error('模型未返回有效的图像数据，请尝试调整提示词、更换生图模型或使用“本地上传替换”');
}
