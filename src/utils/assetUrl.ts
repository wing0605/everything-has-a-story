const RAW_BASE = (((import.meta as any).env?.BASE_URL as string | undefined) || '/').trim();
export const BASE_PREFIX =
  RAW_BASE === '/' || RAW_BASE === './' ? '' : RAW_BASE.replace(/\/$/, '');

/**
 * Prefix app-internal absolute paths (/api/, /local-images/, /src/assets/)
 * with BASE_PREFIX when deployed under a subpath like /everything/.
 */
export function withBasePath(url?: string): string {
  if (!url) return '';
  if (!BASE_PREFIX) return url;
  if (url.startsWith(`${BASE_PREFIX}/`)) return url;
  if (
    url.startsWith('/api/') ||
    url.startsWith('/local-images/') ||
    url.startsWith('/src/assets/')
  ) {
    return `${BASE_PREFIX}${url}`;
  }
  return url;
}

export function installBasePathFetchInterceptor() {
  if (!BASE_PREFIX || typeof window === 'undefined') return;
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input === 'string') {
      return originalFetch(withBasePath(input), init);
    }
    return originalFetch(input, init);
  };
}
