import { createRequire } from 'module';
import path from 'path';

type FetchFn = typeof globalThis.fetch;

let cachedElectronNetFetch: FetchFn | null | undefined;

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
  if (process.versions && (process.versions as any).electron) {
    try {
      const dynReq = createRequire(path.join(process.cwd(), 'package.json'));
      const electronMod = dynReq('electron');
      const netFetch = electronMod?.net?.fetch;
      if (typeof netFetch === 'function') {
        cachedElectronNetFetch = netFetch.bind(electronMod.net) as FetchFn;
        return cachedElectronNetFetch;
      }
    } catch {
      // Not inside Electron main process or net unavailable
    }
  }

  cachedElectronNetFetch = null;
  return null;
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
 * - Inside Electron Desktop (Windows/macOS), uses Chromium's `electron.net.fetch` for non-loopback URLs
 *   so Windows System Proxy (Clash/v2rayN/PAC), system root CAs, and Cloudflare-compatible TLS work automatically.
 * - For loopback URLs (Ollama/LM Studio) or standard Node/Cloud environments, uses Node's global `fetch`.
 */
export async function appFetch(input: string | URL, init?: RequestInit): Promise<globalThis.Response> {
  const urlStr = typeof input === 'string' ? input : input.toString();

  if (!isLoopbackHttpUrl(urlStr)) {
    const electronFetch = resolveElectronNetFetch();
    if (electronFetch) {
      return electronFetch(urlStr, init as any);
    }
  }

  return globalThis.fetch(urlStr, init);
}

export function resetElectronFetchCacheForTest() {
  cachedElectronNetFetch = undefined;
}
