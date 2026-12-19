import { GoogleGenAI } from '@google/genai';
import {
  runWebSearch,
  formatSearchResultsForPrompt,
  type WebSearchProvider,
} from './webSearch.js';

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

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`检测模型失败 (${res.status}): ${errText.slice(0, 180)}`);
      }

      const data: any = await res.json();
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

    const modelsEndpoint = `${cleanBase}/models`;
    let res = await fetch(modelsEndpoint, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });

    let rawItems: any[] = [];
    if (res.ok) {
      const payload: any = await res.json();
      if (Array.isArray(payload?.data)) {
        rawItems = payload.data;
      } else if (Array.isArray(payload?.models)) {
        rawItems = payload.models;
      } else if (Array.isArray(payload)) {
        rawItems = payload;
      }
    } else if (res.status === 404 && (parsedUrl.port === '11434' || cleanBase.includes('11434'))) {
      // Fallback for native Ollama /api/tags endpoint
      const ollamaRes = await fetch(`${parsedUrl.origin}/api/tags`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!ollamaRes.ok) {
        const errText = await res.text();
        throw new Error(`检测模型失败 (${res.status}): ${errText.slice(0, 180)}`);
      }
      const ollamaData: any = await ollamaRes.json();
      rawItems = Array.isArray(ollamaData?.models) ? ollamaData.models : [];
    } else {
      const errText = await res.text();
      if (res.status === 401 || res.status === 403) {
        throw new Error('API Key 无效或无权限拉取模型列表（401/403），请核对密钥是否正确');
      }
      throw new Error(`服务商模型列表接口返回 ${res.status}：${errText.slice(0, 180)}`);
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
      normalizedBaseUrl: cleanBase,
      providerHint: guessProviderHint(cleanBase, 'universal'),
      totalCount: models.length,
      textModels,
      imageModels,
      models,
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
  if (cleanBase && /^https?:\/\//i.test(cleanBase) && !cleanBase.includes('openai.com')) {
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
  if (lower.includes('404') || lower.includes('not_found')) {
    return {
      status: 404,
      message: '请求的接口路径或模型 ID 不存在（404），请在右上角「接口」核对 Base URL 与模型名称。',
    };
  }
  if (lower.includes('abort') || lower.includes('timeout')) {
    return {
      status: 504,
      message: '接口请求超时，请检查网络连接或在「接口」中调大超时时间。',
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
}): Promise<{ text: string; webSources: { title: string; url: string }[]; searchProviderLabel?: string }> {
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

    const messages: { role: string; content: string }[] = [];
    if (opts.systemInstruction) {
      messages.push({ role: 'system', content: opts.systemInstruction });
    }
    messages.push({ role: 'user', content: opts.prompt + searchContext });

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

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`开放接口请求失败 (${response.status}): ${errText.slice(0, 200)}`);
      }

      const data: any = await response.json();
      const text = data?.choices?.[0]?.message?.content || '';
      return { text, webSources, searchProviderLabel };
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

  const response = await ai.models.generateContent({
    model,
    contents: opts.prompt + searchContext,
    config,
  });

  return {
    text: response.text || '',
    webSources,
    searchProviderLabel,
  };
}

export async function streamUnifiedLLM(opts: {
  prompt: string;
  systemInstruction?: string;
  apiConfig?: UniversalApiConfig;
  onChunk: (delta: string) => void;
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
      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model,
          messages,
          stream: true,
          temperature: typeof cfg.universalTemperature === 'number' ? cfg.universalTemperature : 0.7,
        }),
      });

      if (!response.ok || !response.body) {
        const errText = await response.text();
        throw new Error(`开放接口流式请求失败 (${response.status}): ${errText.slice(0, 200)}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let fullText = '';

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
  for await (const chunk of stream) {
    const delta = chunk.text || '';
    if (delta) {
      fullText += delta;
      opts.onChunk(delta);
    }
  }
  return fullText;
}

export async function generateImageUnified(opts: {
  promptEn?: string;
  promptZh?: string;
  aspectRatio?: string;
  apiConfig?: UniversalApiConfig;
}): Promise<string> {
  const cfg = opts.apiConfig || {};
  const provider = inferEffectiveProvider(cfg);
  const validRatio = ['1:1', '3:4', '4:3', '9:16', '16:9'].includes(opts.aspectRatio || '')
    ? opts.aspectRatio!
    : '16:9';
  const finalPrompt = opts.promptEn || opts.promptZh || 'A peaceful cinematic documentary scene';

  const rawCustomImageEndpoint = (cfg.imageEndpoint || process.env.UNIVERSAL_IMAGE_ENDPOINT || '').trim().replace(/\/+$/, '');
  const baseUrl = normalizeApiBaseUrl(cfg.baseUrl || process.env.UNIVERSAL_API_BASE_URL || '');

  // OpenAI-compatible image endpoint (accepts either a Base URL or full /images/generations endpoint)
  if (rawCustomImageEndpoint || provider === 'universal') {
    let endpoint = '';
    if (rawCustomImageEndpoint) {
      endpoint = /\/images\/generations$/i.test(rawCustomImageEndpoint)
        ? rawCustomImageEndpoint
        : `${normalizeApiBaseUrl(rawCustomImageEndpoint)}/images/generations`;
    } else if (baseUrl) {
      endpoint = `${baseUrl}/images/generations`;
    }

    if (!endpoint) {
      throw new Error('请在右上角「接口」中填写开放生图接口地址（如 OpenAI / 硅基流动 / OneAPI 的 /images/generations）或切换至 Gemini 接口。');
    }
    assertSafeApiEndpointUrl(endpoint);

    const apiKey = (cfg.imageApiKey || cfg.apiKey || process.env.UNIVERSAL_API_KEY || '').trim();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

    const sizeMap: Record<string, string> = {
      '16:9': '1792x1024',
      '4:3': '1024x1024',
      '1:1': '1024x1024',
      '3:4': '1024x1792',
      '9:16': '1024x1792',
    };

    const imgRes = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: (cfg.imageModel || 'dall-e-3').trim(),
        prompt: finalPrompt,
        n: 1,
        size: sizeMap[validRatio] || '1024x1024',
        response_format: 'b64_json',
      }),
    });

    if (!imgRes.ok) {
      const errText = await imgRes.text();
      throw new Error(`开放生图接口错误 (${imgRes.status}): ${errText.slice(0, 180)}`);
    }

    const imgJson: any = await imgRes.json();
    const b64 = imgJson?.data?.[0]?.b64_json;
    const url = imgJson?.data?.[0]?.url || imgJson?.images?.[0]?.url;
    if (b64) return `data:image/png;base64,${b64}`;
    if (url) return url;
    throw new Error('开放生图接口未返回有效图片数据，请检查生图模型 ID 或使用本地上传替换');
  }

  // Open Gemini Image Generation
  const geminiKey = (cfg.imageApiKey || cfg.apiKey || process.env.GEMINI_API_KEY || '').trim();
  if (!geminiKey) {
    throw new Error('请点击右上角「接口」填写 Gemini API Key 或配置开放生图接口。');
  }

  const ai = getGeminiClient(geminiKey, cfg.baseUrl);
  const imageModel = (cfg.imageModel || '').trim() || DEFAULT_GEMINI_IMAGE_MODEL;

  const response = await ai.models.generateContent({
    model: imageModel,
    contents: {
      parts: [{ text: finalPrompt }],
    },
    config: {
      imageConfig: {
        aspectRatio: validRatio as any,
      },
    },
  });

  for (const part of response.candidates?.[0]?.content?.parts ?? []) {
    if (part.inlineData?.data) {
      const mime = part.inlineData.mimeType || 'image/jpeg';
      return `data:${mime};base64,${part.inlineData.data}`;
    }
  }

  throw new Error('模型未返回有效的图像数据，请尝试调整提示词、更换生图模型或使用“本地上传替换”');
}
