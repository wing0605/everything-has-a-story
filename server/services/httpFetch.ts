import { createRequire } from 'module';
import path from 'path';

type FetchFn = typeof globalThis.fetch;
type ElectronNetRequestFn = (options: { method?: string; url: string; redirect?: 'follow' | 'error' | 'manual' }) => any;

let cachedElectronNetFetch: FetchFn | null | undefined;
let cachedElectronNetRequest: ElectronNetRequestFn | null | undefined;

function tryLoadElectronNet(): any {
  if (process.versions && (process.versions as any).electron) {
    try {
      const dynReq = createRequire(path.join(process.cwd(), 'package.json'));
      const electronMod = dynReq('electron');
      return electronMod?.net || null;
    } catch {
      return null;
    }
  }
  return null;
}

function resolveElectronNetFetch(): FetchFn | null {
  if (cachedElectronNetFetch !== undefined) {
    return cachedElectronNetFetch;
  }

  // 1. Prefer explicit hook exposed by electron/main.cjs
  const hooked = (globalThis as any).__ELECTRON_NET_FETCH__;
  if (typeof hooked === 'function') {
    cachedElectronNetFetch = hooked as FetchFn;
    return cachedElectronNetFetch;
  }

  // 2. Dynamically resolve `require('electron').net.fetch` inside Electron main process
  // (works even inside hot-update server.cjs bundles without reinstalling the .exe shell!)
  const netMod = tryLoadElectronNet();
  if (typeof netMod?.fetch === 'function') {
    cachedElectronNetFetch = netMod.fetch.bind(netMod) as FetchFn;
    return cachedElectronNetFetch;
  }

  cachedElectronNetFetch = null;
  return null;
}

function resolveElectronNetRequest(): ElectronNetRequestFn | null {
  if (cachedElectronNetRequest !== undefined) {
    return cachedElectronNetRequest;
  }

  const hooked = (globalThis as any).__ELECTRON_NET_REQUEST__;
  if (typeof hooked === 'function') {
    cachedElectronNetRequest = hooked as ElectronNetRequestFn;
    return cachedElectronNetRequest;
  }

  const netMod = tryLoadElectronNet();
  if (typeof netMod?.request === 'function') {
    cachedElectronNetRequest = netMod.request.bind(netMod) as ElectronNetRequestFn;
    return cachedElectronNetRequest;
  }

  cachedElectronNetRequest = null;
  return null;
}

function normalizeResponseHeaders(raw: Record<string, string | string[]> | undefined): Headers {
  const headers = new Headers();
  if (!raw || typeof raw !== 'object') return headers;
  for (const [k, v] of Object.entries(raw)) {
    if (Array.isArray(v)) {
      for (const item of v) headers.append(k, String(item));
    } else if (v !== undefined && v !== null) {
      headers.set(k, String(v));
    }
  }
  return headers;
}

/**
 * Electron's `net.fetch(url, { redirect: 'manual' })` aborts on 3xx responses and rejects with
 * `Error: Redirect was cancelled`. Using `electron.net.request({ redirect: 'manual' })` preserves
 * Chromium system proxy/TLS support while returning a standard Fetch Response (including 3xx + Location).
 */
function electronManualRedirectFetch(
  netRequest: ElectronNetRequestFn,
  urlStr: string,
  init?: RequestInit
): Promise<globalThis.Response> {
  return new Promise<globalThis.Response>((resolve, reject) => {
    let settled = false;
    let abortedByRedirect = false;
    const req = netRequest({
      method: (init?.method || 'GET').toUpperCase(),
      url: urlStr,
      redirect: 'manual',
    });

    if (init?.headers) {
      const h = new Headers(init.headers);
      h.forEach((value, key) => {
        try {
          req.setHeader(key, value);
        } catch {
          // ignore restricted Chromium header
        }
      });
    }

    const onAbort = () => {
      if (!settled) {
        settled = true;
        try {
          req.abort();
        } catch {
          // ignore
        }
        reject(new DOMException('The operation was aborted.', 'AbortError'));
      }
    };

    if (init?.signal) {
      if (init.signal.aborted) {
        onAbort();
        return;
      }
      init.signal.addEventListener('abort', onAbort, { once: true });
    }

    const cleanupSignal = () => {
      if (init?.signal) {
        init.signal.removeEventListener('abort', onAbort);
      }
    };

    req.on(
      'redirect',
      (
        statusCode: number,
        _method: string,
        redirectUrl: string,
        responseHeaders?: Record<string, string | string[]>
      ) => {
        if (settled) return;
        settled = true;
        abortedByRedirect = true;
        cleanupSignal();
        const headers = normalizeResponseHeaders(responseHeaders);
        if (redirectUrl) {
          headers.set('location', redirectUrl);
        }
        const safeStatus = statusCode >= 300 && statusCode < 400 ? statusCode : 302;
        try {
          req.abort();
        } catch {
          // ignore
        }
        resolve(new Response(null, { status: safeStatus, headers }));
      }
    );

    req.on('response', (incoming: any) => {
      if (settled) return;
      settled = true;
      cleanupSignal();
      const status = Number(incoming?.statusCode) || 200;
      const headers = normalizeResponseHeaders(incoming?.headers);
      const isNoBody = status === 204 || status === 205 || status === 304;
      if (isNoBody) {
        resolve(new Response(null, { status, headers }));
        return;
      }

      let onBodyAbort: (() => void) | null = null;
      const cleanupBodyAbort = () => {
        if (onBodyAbort && init?.signal) {
          init.signal.removeEventListener('abort', onBodyAbort);
          onBodyAbort = null;
        }
      };

      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          if (init?.signal) {
            onBodyAbort = () => {
              cleanupBodyAbort();
              try {
                req.abort();
              } catch {
                // ignore
              }
              try {
                controller.error(new DOMException('The operation was aborted.', 'AbortError'));
              } catch {
                // ignore
              }
            };
            if (init.signal.aborted) {
              onBodyAbort();
              return;
            }
            init.signal.addEventListener('abort', onBodyAbort, { once: true });
          }

          incoming.on('data', (chunk: Buffer | Uint8Array) => {
            try {
              controller.enqueue(chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk));
            } catch {
              // stream already closed
            }
          });
          incoming.on('end', () => {
            cleanupBodyAbort();
            try {
              controller.close();
            } catch {
              // ignore
            }
          });
          incoming.on('error', (err: any) => {
            cleanupBodyAbort();
            try {
              controller.error(err);
            } catch {
              // ignore
            }
          });
          incoming.on('aborted', () => {
            cleanupBodyAbort();
            try {
              controller.error(new Error('下载连接被远程中断，请重试'));
            } catch {
              // ignore
            }
          });
        },
        cancel() {
          cleanupBodyAbort();
          try {
            req.abort();
          } catch {
            // ignore
          }
        },
      });

      resolve(new Response(stream, { status, headers }));
    });

    req.on('error', (err: any) => {
      if (settled) return;
      settled = true;
      cleanupSignal();
      reject(err);
    });

    req.on('abort', () => {
      if (settled || abortedByRedirect) return;
      settled = true;
      cleanupSignal();
      reject(new DOMException('The operation was aborted.', 'AbortError'));
    });

    // Note: Do NOT reject on `req.on('close')` — in Electron ClientRequest (Node Writable),
    // `'close'` can fire right after `req.end()` finishes flushing request headers before `'response'`/`'redirect'` arrives.

    if (init?.body !== undefined && init?.body !== null) {
      if (typeof init.body === 'string' || Buffer.isBuffer(init.body) || init.body instanceof Uint8Array) {
        req.write(init.body);
      }
    }
    req.end();
  });
}

export function isLoopbackHttpUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    const h = u.hostname.toLowerCase();
    return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
  } catch {
    return false;
  }
}

/**
 * Formats low-level Node/undici/Chromium fetch errors so users see the actual root cause
 * (e.g., ECONNREFUSED, ETIMEDOUT, net::ERR_PROXY_CONNECTION_FAILED, TLS cert mismatch)
 * instead of an opaque "fetch failed".
 */
export function formatFetchErrorDetail(err: any): string {
  if (!err) return '网络连接失败';
  const parts: string[] = [];
  const baseMsg = typeof err?.message === 'string' ? err.message.trim() : String(err);
  if (baseMsg && baseMsg !== 'fetch failed') {
    parts.push(baseMsg);
  }
  const cause = err?.cause;
  if (cause) {
    const code = cause?.code ? String(cause.code) : '';
    const causeMsg = typeof cause?.message === 'string' ? cause.message.trim() : '';
    if (code && causeMsg && !causeMsg.includes(code)) {
      parts.push(`${code}: ${causeMsg}`);
    } else if (causeMsg) {
      parts.push(causeMsg);
    } else if (code) {
      parts.push(code);
    }
  } else if (err?.code && !baseMsg.includes(String(err.code))) {
    parts.push(String(err.code));
  }

  if (parts.length === 0) {
    return '网络连接失败（fetch failed），请检查本机网络或代理设置';
  }
  const combined = parts.join(' | ');
  if (/ERR_PROXY|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT|ECONNRESET/i.test(combined)) {
    return `网络连接失败（${combined}），请检查本机网络或系统代理（Clash/v2ray 等）是否正常`;
  }
  return combined.slice(0, 220);
}

/**
 * Unified outbound HTTP fetch:
 * - Inside Electron Desktop (Windows/macOS), uses Chromium's `electron.net.fetch` (and `electron.net.request`
 *   when `redirect: 'manual'` is requested so 3xx hops aren't cancelled by Chromium's net.fetch) for non-loopback URLs
 *   so Windows System Proxy (Clash/v2rayN/PAC), system root CAs, and Cloudflare-compatible TLS work automatically.
 * - For loopback URLs (Ollama/LM Studio) or standard Node/Cloud environments, uses Node's global `fetch`.
 */
export async function appFetch(input: string | URL, init?: RequestInit): Promise<globalThis.Response> {
  const urlStr = typeof input === 'string' ? input : input.toString();

  if (!isLoopbackHttpUrl(urlStr)) {
    if (init?.redirect === 'manual') {
      const electronRequest = resolveElectronNetRequest();
      if (electronRequest) {
        return electronManualRedirectFetch(electronRequest, urlStr, init);
      }
    }
    const electronFetch = resolveElectronNetFetch();
    if (electronFetch) {
      return electronFetch(urlStr, init as any);
    }
  }

  return globalThis.fetch(urlStr, init);
}

export function resetElectronFetchCacheForTest() {
  cachedElectronNetFetch = undefined;
  cachedElectronNetRequest = undefined;
}
