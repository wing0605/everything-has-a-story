import { getRealTimeHotTrends } from './hotTrends.js';
import { appFetch } from './httpFetch.js';

export type WebSearchProvider =
  | 'builtin'
  | 'bocha'
  | 'tavily'
  | 'serper'
  | 'searxng'
  | 'custom'
  | 'none';

export interface WebSearchResultItem {
  title: string;
  url: string;
  snippet: string;
  source?: string;
  publishedAt?: string;
}

export interface WebSearchConfig {
  searchProvider?: WebSearchProvider;
  searchApiKey?: string;
  searchEndpoint?: string;
}

export interface WebSearchResponse {
  provider: WebSearchProvider;
  providerLabel: string;
  query: string;
  items: WebSearchResultItem[];
  warning?: string;
}

export const SEARCH_PROVIDER_LABELS: Record<WebSearchProvider, string> = {
  builtin: '内置免费聚合搜索（Bing 新闻 / 鸭鸭 / 热榜）',
  bocha: '博查 AI 搜索 (Bocha)',
  tavily: 'Tavily AI 联网搜索',
  serper: 'Serper 资讯搜索',
  searxng: 'SearXNG 自托管元搜索',
  custom: '自定义搜索 Webhook',
  none: '关闭联网搜索',
};

const VALID_PROVIDERS = new Set<WebSearchProvider>([
  'builtin',
  'bocha',
  'tavily',
  'serper',
  'searxng',
  'custom',
  'none',
]);

export function resolveSearchProvider(cfg?: WebSearchConfig): WebSearchProvider {
  const requested = (cfg?.searchProvider || '').trim() as WebSearchProvider;
  if (requested && VALID_PROVIDERS.has(requested)) {
    return requested;
  }
  const envProvider = (process.env.SEARCH_PROVIDER || '').trim() as WebSearchProvider;
  if (envProvider && VALID_PROVIDERS.has(envProvider)) {
    return envProvider;
  }
  if ((cfg?.searchEndpoint || process.env.SEARXNG_URL || '').trim()) {
    return process.env.SEARXNG_URL ? 'searxng' : 'custom';
  }
  if (process.env.BOCHA_API_KEY) return 'bocha';
  if (process.env.TAVILY_API_KEY) return 'tavily';
  if (process.env.SERPER_API_KEY) return 'serper';
  return 'builtin';
}

export function sanitizeHttpUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // invalid URL
  }
  return '';
}

/**
 * Validates user-supplied custom search endpoints (SearXNG / Custom Webhook).
 * Always blocks cloud metadata endpoints; blocks loopback/private networks unless
 * self-hosted server explicitly enables ALLOW_LOCAL_SEARCH_ENDPOINT=true in .env.
 */
export function assertSafeSearchEndpoint(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('搜索接口地址格式无效，请输入完整的 http:// 或 https:// 地址');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('搜索接口仅支持 http 或 https 协议');
  }

  const host = parsed.hostname.toLowerCase();
  const isMetadataHost =
    host === '169.254.169.254' ||
    host === '100.100.100.200' ||
    host === 'metadata.google.internal' ||
    host === 'metadata' ||
    host.startsWith('169.254.') ||
    host.endsWith('.internal');

  if (isMetadataHost) {
    throw new Error('出于安全限制，不允许访问云元数据或内部保留地址');
  }

  const allowLocal = process.env.ALLOW_LOCAL_SEARCH_ENDPOINT === 'true';
  const isPrivateOrLoopback =
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);

  if (isPrivateOrLoopback && !allowLocal) {
    throw new Error(
      '出于安全限制，默认禁止访问本机或局域网搜索地址。如使用本地自托管 SearXNG，请在服务端 .env 中设置 ALLOW_LOCAL_SEARCH_ENDPOINT=true'
    );
  }

  return trimmed.replace(/\/$/, '');
}

function decodeXmlEntities(input: string): string {
  return (input || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseBingNewsRss(xml: string, limit = 6): WebSearchResultItem[] {
  const items: WebSearchResultItem[] = [];
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRegex.exec(xml || '')) !== null && items.length < limit) {
    const block = match[1];
    const titleMatch = /<title>([\s\S]*?)<\/title>/i.exec(block);
    const linkMatch = /<link>([\s\S]*?)<\/link>/i.exec(block);
    const descMatch = /<description>([\s\S]*?)<\/description>/i.exec(block);
    const sourceMatch = /<News:Source>([\s\S]*?)<\/News:Source>/i.exec(block);
    const pubDateMatch = /<pubDate>([\s\S]*?)<\/pubDate>/i.exec(block);

    const title = decodeXmlEntities(titleMatch?.[1] || '');
    let rawLink = decodeXmlEntities(linkMatch?.[1] || '');
    // Unwrap Bing redirect URLs (`url=https%3a%2f%2f...`) to clean source links
    try {
      const parsedBing = new URL(rawLink);
      const innerUrl = parsedBing.searchParams.get('url');
      if (innerUrl && /^https?:\/\//i.test(innerUrl)) {
        rawLink = innerUrl;
      }
    } catch {
      // keep rawLink
    }

    const url = sanitizeHttpUrl(rawLink);
    const snippet = decodeXmlEntities(descMatch?.[1] || '');
    const source = decodeXmlEntities(sourceMatch?.[1] || '') || 'Bing 实时资讯';
    const publishedAt = decodeXmlEntities(pubDateMatch?.[1] || '');

    if (title && url) {
      items.push({
        title,
        url,
        snippet: snippet || title,
        source,
        publishedAt: publishedAt || undefined,
      });
    }
  }
  return items;
}

async function searchBingNewsRss(query: string, limit = 6): Promise<WebSearchResultItem[]> {
  const url = `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&mkt=zh-CN`;
  const res = await appFetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
    },
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) throw new Error(`Bing News RSS HTTP ${res.status}`);
  const xml = await res.text();
  return parseBingNewsRss(xml, limit);
}

async function searchDuckDuckGoLite(query: string, limit = 6): Promise<WebSearchResultItem[]> {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const res = await appFetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
      'Accept-Language': 'zh-CN,zh;q=0.9',
    },
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) throw new Error(`DuckDuckGo HTTP ${res.status}`);
  const html = await res.text();

  const items: WebSearchResultItem[] = [];
  const blockRegex = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>|<div[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/div>)?/gi;
  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(html)) !== null && items.length < limit) {
    let rawHref = decodeXmlEntities(match[1]);
    if (rawHref.startsWith('//')) rawHref = `https:${rawHref}`;
    try {
      const parsed = new URL(rawHref);
      const uddg = parsed.searchParams.get('uddg');
      if (uddg && /^https?:\/\//i.test(uddg)) rawHref = uddg;
    } catch {
      // ignore
    }
    const safeUrl = sanitizeHttpUrl(rawHref);
    const title = decodeXmlEntities(match[2]);
    const snippet = decodeXmlEntities(match[3] || match[4] || '');
    if (title && safeUrl) {
      items.push({
        title,
        url: safeUrl,
        snippet: snippet || title,
        source: 'DuckDuckGo',
      });
    }
  }
  return items;
}

async function searchBocha(query: string, apiKey: string, limit = 6): Promise<WebSearchResultItem[]> {
  if (!apiKey) {
    throw new Error('使用博查 AI 搜索需要填写 Search API Key（或在服务端 .env 配置 BOCHA_API_KEY）');
  }
  const res = await appFetch('https://api.bochaai.com/v1/web-search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      query,
      freshness: 'oneWeek',
      summary: true,
      count: limit,
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`博查搜索请求失败 (${res.status}): ${errText.slice(0, 160)}`);
  }
  const data: any = await res.json();
  const list = data?.data?.webPages?.value || data?.webPages?.value || [];
  return list
    .slice(0, limit)
    .map((it: any) => ({
      title: String(it?.name || it?.title || '').trim(),
      url: sanitizeHttpUrl(String(it?.url || '')),
      snippet: String(it?.summary || it?.snippet || '').trim(),
      source: String(it?.siteName || '博查搜索').trim(),
      publishedAt: it?.datePublished ? String(it.datePublished) : undefined,
    }))
    .filter((it: WebSearchResultItem) => it.title && it.url);
}

async function searchTavily(query: string, apiKey: string, limit = 6): Promise<WebSearchResultItem[]> {
  if (!apiKey) {
    throw new Error('使用 Tavily 搜索需要填写 Search API Key（或在服务端 .env 配置 TAVILY_API_KEY）');
  }
  const res = await appFetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: apiKey,
      query,
      search_depth: 'basic',
      max_results: limit,
      include_answer: false,
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Tavily 搜索请求失败 (${res.status}): ${errText.slice(0, 160)}`);
  }
  const data: any = await res.json();
  const list = Array.isArray(data?.results) ? data.results : [];
  return list
    .slice(0, limit)
    .map((it: any) => ({
      title: String(it?.title || '').trim(),
      url: sanitizeHttpUrl(String(it?.url || '')),
      snippet: String(it?.content || '').trim(),
      source: 'Tavily',
      publishedAt: it?.published_date ? String(it.published_date) : undefined,
    }))
    .filter((it: WebSearchResultItem) => it.title && it.url);
}

async function searchSerper(query: string, apiKey: string, limit = 6): Promise<WebSearchResultItem[]> {
  if (!apiKey) {
    throw new Error('使用 Serper 搜索需要填写 Search API Key（或在服务端 .env 配置 SERPER_API_KEY）');
  }
  const res = await appFetch('https://google.serper.dev/news', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-KEY': apiKey,
    },
    body: JSON.stringify({
      q: query,
      gl: 'cn',
      hl: 'zh-cn',
      num: limit,
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Serper 搜索请求失败 (${res.status}): ${errText.slice(0, 160)}`);
  }
  const data: any = await res.json();
  const list = Array.isArray(data?.news) ? data.news : Array.isArray(data?.organic) ? data.organic : [];
  return list
    .slice(0, limit)
    .map((it: any) => ({
      title: String(it?.title || '').trim(),
      url: sanitizeHttpUrl(String(it?.link || '')),
      snippet: String(it?.snippet || '').trim(),
      source: String(it?.source || 'Serper').trim(),
      publishedAt: it?.date ? String(it.date) : undefined,
    }))
    .filter((it: WebSearchResultItem) => it.title && it.url);
}

async function fetchSafeSearchWithRedirects(
  initialUrl: string,
  init: RequestInit,
  maxRedirects = 3
): Promise<globalThis.Response> {
  let currentUrl = assertSafeSearchEndpoint(initialUrl);
  const initialOrigin = new URL(currentUrl).origin;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const hopHeaders = new Headers(init.headers || {});
    if (new URL(currentUrl).origin !== initialOrigin) {
      hopHeaders.delete('authorization');
    }
    const res = await appFetch(currentUrl, {
      ...init,
      headers: hopHeaders,
      redirect: 'manual',
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error('搜索接口重定向缺少目标地址');
      currentUrl = assertSafeSearchEndpoint(new URL(loc, currentUrl).toString());
      continue;
    }
    return res;
  }
  throw new Error('搜索接口重定向次数过多');
}

async function searchSearXNG(
  query: string,
  rawEndpoint: string,
  limit = 6
): Promise<WebSearchResultItem[]> {
  const baseUrl = assertSafeSearchEndpoint(rawEndpoint);
  const searchUrl = baseUrl.endsWith('/search')
    ? `${baseUrl}?q=${encodeURIComponent(query)}&format=json&language=zh-CN`
    : `${baseUrl}/search?q=${encodeURIComponent(query)}&format=json&language=zh-CN`;

  const res = await fetchSafeSearchWithRedirects(searchUrl, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error(`SearXNG 返回异常 (${res.status})，请确认已开启 JSON 输出格式`);
  }
  const data: any = await res.json();
  const list = Array.isArray(data?.results) ? data.results : [];
  return list
    .slice(0, limit)
    .map((it: any) => ({
      title: String(it?.title || '').trim(),
      url: sanitizeHttpUrl(String(it?.url || '')),
      snippet: String(it?.content || it?.snippet || '').trim(),
      source: String(it?.engine || 'SearXNG').trim(),
      publishedAt: it?.publishedDate ? String(it.publishedDate) : undefined,
    }))
    .filter((it: WebSearchResultItem) => it.title && it.url);
}

async function searchCustomWebhook(
  query: string,
  rawEndpoint: string,
  apiKey: string,
  limit = 6
): Promise<WebSearchResultItem[]> {
  const safeEndpoint = assertSafeSearchEndpoint(rawEndpoint);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }
  const res = await fetchSafeSearchWithRedirects(safeEndpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query, limit }),
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) {
    throw new Error(`自定义搜索接口失败 (${res.status})`);
  }
  const data: any = await res.json();
  const list = Array.isArray(data?.results)
    ? data.results
    : Array.isArray(data?.items)
    ? data.items
    : Array.isArray(data?.data)
    ? data.data
    : [];
  return list
    .slice(0, limit)
    .map((it: any) => ({
      title: String(it?.title || it?.name || '').trim(),
      url: sanitizeHttpUrl(String(it?.url || it?.link || '')),
      snippet: String(it?.snippet || it?.content || it?.summary || '').trim(),
      source: String(it?.source || '自定义搜索').trim(),
    }))
    .filter((it: WebSearchResultItem) => it.title);
}

export async function runWebSearch(
  query: string,
  cfg?: WebSearchConfig,
  limit = 6
): Promise<WebSearchResponse> {
  const cleanQuery = (query || '').trim().slice(0, 200);
  const provider = resolveSearchProvider(cfg);
  const providerLabel = SEARCH_PROVIDER_LABELS[provider];

  if (provider === 'none' || !cleanQuery) {
    return { provider, providerLabel, query: cleanQuery, items: [] };
  }

  const pickKey = (specificEnv?: string) =>
    (cfg?.searchApiKey || specificEnv || process.env.SEARCH_API_KEY || '').trim();

  if (provider === 'bocha') {
    const items = await searchBocha(cleanQuery, pickKey(process.env.BOCHA_API_KEY), limit);
    return { provider, providerLabel, query: cleanQuery, items };
  }

  if (provider === 'tavily') {
    const items = await searchTavily(cleanQuery, pickKey(process.env.TAVILY_API_KEY), limit);
    return { provider, providerLabel, query: cleanQuery, items };
  }

  if (provider === 'serper') {
    const items = await searchSerper(cleanQuery, pickKey(process.env.SERPER_API_KEY), limit);
    return { provider, providerLabel, query: cleanQuery, items };
  }

  if (provider === 'searxng') {
    const endpoint = (cfg?.searchEndpoint || process.env.SEARXNG_URL || process.env.SEARCH_ENDPOINT || '').trim();
    if (!endpoint) {
      throw new Error('使用 SearXNG 请填写你的实例地址（如 https://searx.example.com）');
    }
    const items = await searchSearXNG(cleanQuery, endpoint, limit);
    return { provider, providerLabel, query: cleanQuery, items };
  }

  if (provider === 'custom') {
    const endpoint = (cfg?.searchEndpoint || process.env.SEARCH_ENDPOINT || '').trim();
    if (!endpoint) {
      throw new Error('使用自定义搜索 Webhook 请先填写接口地址');
    }
    const items = await searchCustomWebhook(cleanQuery, endpoint, pickKey(), limit);
    return { provider, providerLabel, query: cleanQuery, items };
  }

  // Default: `builtin` free multi-source search (Bing News RSS -> DuckDuckGo Lite -> Hot Trends fallback)
  const collected: WebSearchResultItem[] = [];
  const warnings: string[] = [];

  try {
    const bingItems = await searchBingNewsRss(cleanQuery, limit);
    collected.push(...bingItems);
  } catch (err: any) {
    warnings.push(`Bing 资讯暂不可达: ${err?.message || 'timeout'}`);
  }

  if (collected.length < 3) {
    try {
      const ddgItems = await searchDuckDuckGoLite(cleanQuery, limit - collected.length);
      for (const item of ddgItems) {
        if (!collected.some((c) => c.url === item.url)) {
          collected.push(item);
        }
      }
    } catch (err: any) {
      warnings.push(`DuckDuckGo 暂不可达: ${err?.message || 'timeout'}`);
    }
  }

  if (collected.length === 0) {
    const hot = await getRealTimeHotTrends('baidu');
    for (const h of hot.items.slice(0, limit)) {
      collected.push({
        title: h.title,
        url: sanitizeHttpUrl(h.url) || 'https://top.baidu.com/board?tab=realtime',
        snippet: h.summary,
        source: h.source,
      });
    }
    warnings.push(
      hot.isFallback
        ? '全网资讯与实时热榜暂不可达，已回退至内置精选话题'
        : '全网资讯检索暂不可达，已自动回退至国内实时热榜话题'
    );
  }

  return {
    provider: 'builtin',
    providerLabel,
    query: cleanQuery,
    items: collected.slice(0, limit),
    warning: warnings.length > 0 ? warnings.join('；') : undefined,
  };
}

export function formatSearchResultsForPrompt(items: WebSearchResultItem[], providerLabel: string): string {
  if (!items || items.length === 0) return '';
  const lines = items.slice(0, 6).map((item, idx) => {
    const meta = [item.source, item.publishedAt].filter(Boolean).join(' · ');
    return `${idx + 1}. 【${item.title}】${meta ? `（${meta}）` : ''}\n   摘要：${item.snippet.slice(0, 220)}\n   链接：${item.url}`;
  });
  return `\n\n【实时联网检索结果（来源：${providerLabel}）】：\n${lines.join('\n')}\n请优先基于以上真实检索资讯提炼素材与事实细节，不要凭空捏造新闻时间与数据。`;
}
