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

export const DEFAULT_GEMINI_TEXT_MODEL =
  process.env.GEMINI_TEXT_MODEL || 'gemini-2.5-flash';

export const DEFAULT_GEMINI_IMAGE_MODEL =
  process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image-preview';

function getGeminiClient(apiKey: string, customBaseUrl?: string) {
  const httpOptions: Record<string, any> = {
    headers: {
      'User-Agent': 'everything-has-a-story',
    },
  };
  const cleanBase = (customBaseUrl || '').trim().replace(/\/$/, '');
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
  const provider = cfg.provider === 'gemini' ? 'gemini' : 'universal';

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
    const baseUrl = (cfg.baseUrl || process.env.UNIVERSAL_API_BASE_URL || '').trim().replace(/\/$/, '');
    if (!baseUrl) {
      throw new Error('开放接口 Base URL 未配置，请点击右上角「接口」选择预设或填写接口地址。');
    }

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
  const provider = cfg.provider === 'gemini' ? 'gemini' : 'universal';

  if (provider === 'universal') {
    const baseUrl = (cfg.baseUrl || process.env.UNIVERSAL_API_BASE_URL || '').trim().replace(/\/$/, '');
    if (!baseUrl) {
      throw new Error('开放接口 Base URL 未配置，请点击右上角「接口」填写接口地址与 API Key。');
    }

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
  const provider = cfg.provider === 'gemini' ? 'gemini' : 'universal';
  const validRatio = ['1:1', '3:4', '4:3', '9:16', '16:9'].includes(opts.aspectRatio || '')
    ? opts.aspectRatio!
    : '16:9';
  const finalPrompt = opts.promptEn || opts.promptZh || 'A peaceful cinematic documentary scene';

  const customImageEndpoint = (cfg.imageEndpoint || process.env.UNIVERSAL_IMAGE_ENDPOINT || '').trim();
  const baseUrl = (cfg.baseUrl || process.env.UNIVERSAL_API_BASE_URL || '').trim().replace(/\/$/, '');

  // OpenAI-compatible image endpoint (either explicitly set, or derived from OpenAI-compatible baseUrl)
  if (customImageEndpoint || provider === 'universal') {
    const endpoint =
      customImageEndpoint ||
      (baseUrl ? `${baseUrl.replace(/\/chat\/completions$/, '')}/images/generations` : '');

    if (!endpoint) {
      throw new Error('请在右上角「接口」中填写开放生图接口地址（如 OpenAI / 硅基流动 / OneAPI 的 /images/generations）或切换至 Gemini 接口。');
    }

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
