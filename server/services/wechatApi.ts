import fs from 'fs';
import path from 'path';
import type { Express, Request, Response } from 'express';
import { LOCAL_IMAGES_DIR } from './localDb.js';
import { getEnvFilePath, getBundledAssetsDir } from './runtimePaths.js';
import { upsertLocalEnvVars, readLocalEnvVar, maskSecretValue } from './envFile.js';
import { appFetch, formatFetchErrorDetail } from './httpFetch.js';

interface CachedToken {
  token: string;
  expiresAt: number;
}

const tokenCache = new Map<string, CachedToken>();

const WECHAT_ERROR_HINTS: Record<number, string> = {
  40001: 'access_token 无效或已过期，系统将自动刷新凭证，请重试一次。',
  40007: '无效的媒体文件 media_id，请重新上传封面素材。',
  40013: '无效的 AppID，请检查服务端 .env 中的 WECHAT_APP_ID 是否正确。',
  40125: '无效的 AppSecret，请检查服务端 .env 中的 WECHAT_APP_SECRET 是否正确且未重置。',
  40164: '当前服务器出口 IP 未加入微信公众平台白名单，请将下方识别出的 IP 填入「设置与开发 → 基本配置 → IP 白名单」。',
  45009: '接口调用超过今日频率限制，请稍后重试。',
  45002: '文章正文超过微信 20,000 字符限制，请精简正文或减少冗余内联样式后再推送。',
  45003: '文章标题超过微信字数限制（请控制在 64 字以内）。',
  45004: '文章摘要超过微信 120 字限制，请精简摘要内容。',
  45166: '草稿内容包含微信禁止的标签或非法外链，请检查正文 HTML。',
  48001: '当前公众号暂无草稿箱 API 权限（个人未认证订阅号无法调用官方接口，请使用右侧「4 步极速复制粘贴」直接发布到微信公众平台）。',
  53401: '封面图片尺寸或裁剪区域不满足微信规范（推荐分辨率不低于 900×383 像素，且裁剪区域不可过小），请更换高清封面图或适当缩小放大倍数后重试。',
  53402: '目标草稿不存在或已被群发/删除，建议改选「作为新草稿推送」。',
};

const CROP_REGEX = /^(?:0(?:\.\d{1,6})?|1(?:\.0{1,6})?)_(?:0(?:\.\d{1,6})?|1(?:\.0{1,6})?)_(?:0(?:\.\d{1,6})?|1(?:\.0{1,6})?)_(?:0(?:\.\d{1,6})?|1(?:\.0{1,6})?)$/;

export function computeWeChatCropCoords(
  aspectRatio: '16:9' | '2.35:1' | '4:3' | '1:1' | string,
  focusY: 'top' | 'center' | 'bottom' = 'center'
): { pic_crop_235_1: string; pic_crop_1_1: string } {
  // Determine natural ratio (width / height)
  let srcRatio = 2.35;
  if (aspectRatio === '16:9') srcRatio = 16 / 9;
  else if (aspectRatio === '4:3') srcRatio = 4 / 3;
  else if (aspectRatio === '1:1') srcRatio = 1;
  else if (aspectRatio === '2.35:1') srcRatio = 900 / 383;

  const fmt = (n: number) => {
    const clamped = Math.max(0, Math.min(1, n));
    return Number(clamped.toFixed(6)).toString();
  };

  // Compute 2.35:1 crop box
  const target235 = 2.35;
  let crop235: string;
  if (Math.abs(srcRatio - target235) < 0.05) {
    crop235 = '0_0_1_1';
  } else if (srcRatio < target235) {
    // Taller than 2.35:1 -> full width, crop vertically
    const h = srcRatio / target235;
    const y1 = focusY === 'top' ? 0 : focusY === 'bottom' ? 1 - h : (1 - h) / 2;
    crop235 = `0_${fmt(y1)}_1_${fmt(y1 + h)}`;
  } else {
    // Wider than 2.35:1 -> full height, crop horizontally centered
    const w = target235 / srcRatio;
    const x1 = (1 - w) / 2;
    crop235 = `${fmt(x1)}_0_${fmt(x1 + w)}_1`;
  }

  // Compute 1:1 crop box (for chat share card)
  let crop11: string;
  if (Math.abs(srcRatio - 1) < 0.05) {
    crop11 = '0_0_1_1';
  } else if (srcRatio > 1) {
    // Landscape -> full height, centered horizontally
    const w = 1 / srcRatio;
    const x1 = (1 - w) / 2;
    crop11 = `${fmt(x1)}_0_${fmt(x1 + w)}_1`;
  } else {
    // Portrait -> full width, crop vertically
    const h = srcRatio;
    const y1 = focusY === 'top' ? 0 : focusY === 'bottom' ? 1 - h : (1 - h) / 2;
    crop11 = `0_${fmt(y1)}_1_${fmt(y1 + h)}`;
  }

  return { pic_crop_235_1: crop235, pic_crop_1_1: crop11 };
}

export interface ImageDimensions {
  width: number;
  height: number;
}

/**
 * Reads actual pixel dimensions directly from PNG / JPEG / GIF / WebP / BMP buffers
 * with zero native dependencies so WeChat cover crop coordinates always match real pixels.
 */
export function readImageDimensions(buffer: Buffer): ImageDimensions | null {
  if (!buffer || buffer.length < 10) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A + IHDR
  if (
    buffer.length >= 24 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    if (width > 0 && height > 0 && width <= 65535 && height <= 65535) {
      return { width, height };
    }
  }

  // GIF: GIF87a / GIF89a
  if (
    buffer.length >= 10 &&
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38
  ) {
    const width = buffer.readUInt16LE(6);
    const height = buffer.readUInt16LE(8);
    if (width > 0 && height > 0) return { width, height };
  }

  // BMP: BM
  if (buffer.length >= 26 && buffer[0] === 0x42 && buffer[1] === 0x4d) {
    const width = Math.abs(buffer.readInt32LE(18));
    const height = Math.abs(buffer.readInt32LE(22));
    if (width > 0 && height > 0 && width <= 65535 && height <= 65535) {
      return { width, height };
    }
  }

  // WebP: RIFF....WEBP
  if (
    buffer.length >= 30 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    const chunk = buffer.toString('ascii', 12, 16);
    if (chunk === 'VP8X' && buffer.length >= 30) {
      const width = 1 + (buffer[24] | (buffer[25] << 8) | (buffer[26] << 16));
      const height = 1 + (buffer[27] | (buffer[28] << 8) | (buffer[29] << 16));
      if (width > 0 && height > 0) return { width, height };
    } else if (chunk === 'VP8L' && buffer.length >= 25 && buffer[20] === 0x2f) {
      const bits = buffer.readUInt32LE(21);
      const width = 1 + (bits & 0x3fff);
      const height = 1 + ((bits >> 14) & 0x3fff);
      if (width > 0 && height > 0) return { width, height };
    } else if (
      chunk === 'VP8 ' &&
      buffer.length >= 30 &&
      buffer[23] === 0x9d &&
      buffer[24] === 0x01 &&
      buffer[25] === 0x2a
    ) {
      const width = buffer.readUInt16LE(26) & 0x3fff;
      const height = buffer.readUInt16LE(28) & 0x3fff;
      if (width > 0 && height > 0) return { width, height };
    }
  }

  // JPEG: FF D8 ... SOF0..SOF15
  if (buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset + 4 <= buffer.length) {
      while (offset < buffer.length && buffer[offset] === 0xff) {
        offset++;
      }
      if (offset >= buffer.length) break;
      const marker = buffer[offset++];
      if (marker === 0xd9 || marker === 0xda) break; // EOI / SOS
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue; // standalone marker
      if (offset + 2 > buffer.length) break;
      const segmentLen = buffer.readUInt16BE(offset);
      if (segmentLen < 2 || offset + segmentLen > buffer.length) break;
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && offset + 7 <= buffer.length) {
        const height = buffer.readUInt16BE(offset + 3);
        const width = buffer.readUInt16BE(offset + 5);
        if (width > 0 && height > 0) return { width, height };
      }
      offset += segmentLen;
    }
  }

  return null;
}

const MIN_WECHAT_CROP_235_W = 470;
const MIN_WECHAT_CROP_235_H = 200;
const MIN_WECHAT_CROP_1_1_W = 200;
const MIN_WECHAT_CROP_1_1_H = 200;

function parseFallbackRatio(aspectRatio: string): number {
  if (aspectRatio === '16:9') return 16 / 9;
  if (aspectRatio === '4:3') return 4 / 3;
  if (aspectRatio === '1:1') return 1;
  if (aspectRatio === '3:4') return 3 / 4;
  if (aspectRatio === '9:16') return 9 / 16;
  if (aspectRatio === '2.35:1') return 2.35;
  return 16 / 9;
}

function resolveSingleCropRect(params: {
  rawCrop?: string;
  srcRatio: number;
  targetRatio: number;
  focusY: 'top' | 'center' | 'bottom';
  dims: ImageDimensions | null;
  minPxW: number;
  minPxH: number;
}): { coord: string; adjusted: boolean } {
  const { rawCrop, srcRatio, targetRatio, focusY, dims, minPxW, minPxH } = params;
  const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
  const fmt = (n: number) => Number(clamp(n, 0, 1).toFixed(6)).toString();

  const maxW = srcRatio >= targetRatio ? clamp(targetRatio / srcRatio, 0.05, 1) : 1;
  const maxH = srcRatio >= targetRatio ? 1 : clamp(srcRatio / targetRatio, 0.05, 1);

  let requiredMinW = 0.05;
  if (dims && dims.width > 0 && dims.height > 0) {
    const reqFromW = minPxW / dims.width;
    const reqFromH = (minPxH / dims.height) * (maxW / maxH);
    requiredMinW = Math.min(maxW, Math.max(0.05, reqFromW, reqFromH));
  }

  if (rawCrop && CROP_REGEX.test(rawCrop.trim())) {
    const parts = rawCrop.trim().split('_').map(Number);
    if (parts.length === 4 && parts.every((n) => Number.isFinite(n))) {
      const [x1, y1, x2, y2] = parts;
      const w = x2 - x1;
      const h = y2 - y1;
      if (x1 >= 0 && y1 >= 0 && x2 <= 1 && y2 <= 1 && w >= 0.02 && h >= 0.02) {
        const actualRatio = (w * srcRatio) / h;
        const ratioOk = Math.abs(actualRatio - targetRatio) / targetRatio <= 0.015;
        const pxOk =
          !dims ||
          (w * dims.width >= Math.min(minPxW, maxW * dims.width) - 1 &&
            h * dims.height >= Math.min(minPxH, maxH * dims.height) - 1);

        if (ratioOk && pxOk) {
          return {
            coord: `${fmt(x1)}_${fmt(y1)}_${fmt(x2)}_${fmt(y2)}`,
            adjusted: false,
          };
        }

        // Re-project around the same user focal point (cx, cy) using the true image aspect ratio & minimum pixel bounds
        const cx = (x1 + x2) / 2;
        const cy = (y1 + y2) / 2;
        const desiredW = clamp(w, requiredMinW, maxW);
        const nextW = clamp(desiredW, requiredMinW, maxW);
        const nextH = clamp(nextW * (maxH / maxW), 0.02, 1);
        const nx1 = clamp(cx - nextW / 2, 0, Math.max(0, 1 - nextW));
        const ny1 = clamp(cy - nextH / 2, 0, Math.max(0, 1 - nextH));
        return {
          coord: `${fmt(nx1)}_${fmt(ny1)}_${fmt(nx1 + nextW)}_${fmt(ny1 + nextH)}`,
          adjusted: true,
        };
      }
    }
  }

  // Default full-fit crop using the real image aspect ratio
  if (Math.abs(srcRatio - targetRatio) / targetRatio < 0.015) {
    return { coord: '0_0_1_1', adjusted: false };
  }
  const x1 = (1 - maxW) / 2;
  const y1 = focusY === 'top' ? 0 : focusY === 'bottom' ? 1 - maxH : (1 - maxH) / 2;
  return {
    coord: `${fmt(x1)}_${fmt(y1)}_${fmt(x1 + maxW)}_${fmt(y1 + maxH)}`,
    adjusted: false,
  };
}

/**
 * Resolves WeChat-compliant `pic_crop_235_1` and `pic_crop_1_1` coordinates verified against
 * the actual cover pixel dimensions so mismatched AI outputs (e.g. GPT 1536x1024 labeled 16:9)
 * or overly tight zooms never trigger errcode 53401.
 */
export function resolveSafeWeChatCropCoords(input: {
  dims: ImageDimensions | null;
  fallbackAspectRatio: string;
  focusY: 'top' | 'center' | 'bottom';
  picCrop235_1?: string;
  picCrop1_1?: string;
}): {
  pic_crop_235_1: string;
  pic_crop_1_1: string;
  adjusted: boolean;
} {
  const srcRatio =
    input.dims && input.dims.width > 0 && input.dims.height > 0
      ? input.dims.width / input.dims.height
      : parseFallbackRatio(input.fallbackAspectRatio);

  const r235 = resolveSingleCropRect({
    rawCrop: input.picCrop235_1,
    srcRatio,
    targetRatio: 2.35,
    focusY: input.focusY,
    dims: input.dims,
    minPxW: MIN_WECHAT_CROP_235_W,
    minPxH: MIN_WECHAT_CROP_235_H,
  });

  const r11 = resolveSingleCropRect({
    rawCrop: input.picCrop1_1,
    srcRatio,
    targetRatio: 1,
    focusY: input.focusY,
    dims: input.dims,
    minPxW: MIN_WECHAT_CROP_1_1_W,
    minPxH: MIN_WECHAT_CROP_1_1_H,
  });

  return {
    pic_crop_235_1: r235.coord,
    pic_crop_1_1: r11.coord,
    adjusted: r235.adjusted || r11.adjusted,
  };
}

export function sanitizeWeChatHtml(rawHtml: string): string {
  return (rawHtml || '')
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
    .replace(/<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<svg\b[^<]*(?:(?!<\/svg>)<[^<]*)*<\/svg>/gi, '')
    .replace(/<(?:embed|meta|link|base|form)\b[^>]*>/gi, '')
    .replace(/<\/form>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:javascript|vbscript|data\s*:\s*text\/html)\s*:/gi, '');
}

export function assertSafeRemoteImageUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('图片地址格式无效');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('仅支持 http 或 https 协议的远程图片地址');
  }
  const host = parsed.hostname.toLowerCase();
  const isPrivate =
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.internal') ||
    host.endsWith('.local') ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('169.254.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);

  if (isPrivate) {
    throw new Error('出于安全限制，不允许抓取内网或本机保留地址的图片资源');
  }
  return trimmed;
}

export function extractWhitelistIpFromError(message: string): string | null {
  const match = /invalid ip\s+([0-9a-fA-F.:]+)/i.exec(message || '');
  return match ? match[1] : null;
}

const WECHAT_APP_ID_REGEX = /^[a-zA-Z0-9_-]{6,64}$/;
const WECHAT_APP_SECRET_REGEX = /^[a-zA-Z0-9_-]{16,128}$/;

function loadWeChatCredentialsFromServerEnv(
  envFilePath: string = getEnvFilePath()
): { appId: string; appSecret: string } {
  const appId = readLocalEnvVar('WECHAT_APP_ID', envFilePath);
  const appSecret = readLocalEnvVar('WECHAT_APP_SECRET', envFilePath);
  return { appId, appSecret };
}

function maskAppId(appId: string): string {
  if (!appId) return '';
  if (appId.length <= 8) return `${appId.slice(0, 2)}****`;
  return `${appId.slice(0, 4)}****${appId.slice(-4)}`;
}

export async function saveWeChatCredentialsConfig(
  input: { appId?: string; appSecret?: string },
  envFilePath: string = getEnvFilePath()
): Promise<{
  configured: boolean;
  hasAppId: boolean;
  hasAppSecret: boolean;
  maskedAppId: string;
  maskedAppSecret: string;
}> {
  const existing = loadWeChatCredentialsFromServerEnv(envFilePath);
  const nextAppId = (input.appId !== undefined ? String(input.appId) : existing.appId).trim();
  const rawSecretInput = input.appSecret !== undefined ? String(input.appSecret).trim() : '';
  const nextAppSecret = rawSecretInput || existing.appSecret;

  if (!nextAppId) {
    throw new Error('请填写公众号 AppID（开发者 ID，通常以 wx 开头）');
  }
  if (!WECHAT_APP_ID_REGEX.test(nextAppId)) {
    throw new Error('AppID 格式无效，只能包含字母、数字、下划线或短横线（6-64 位）');
  }
  if (!nextAppSecret) {
    throw new Error('请填写公众号 AppSecret（开发者密码）');
  }
  if (rawSecretInput && !WECHAT_APP_SECRET_REGEX.test(rawSecretInput)) {
    throw new Error('AppSecret 格式无效，应为 16-128 位字母或数字，请检查是否误复制了多余空格');
  }

  await upsertLocalEnvVars(
    {
      WECHAT_APP_ID: nextAppId,
      WECHAT_APP_SECRET: nextAppSecret,
    },
    envFilePath
  );
  tokenCache.clear();

  return {
    configured: Boolean(nextAppId && nextAppSecret),
    hasAppId: Boolean(nextAppId),
    hasAppSecret: Boolean(nextAppSecret),
    maskedAppId: maskAppId(nextAppId),
    maskedAppSecret: maskSecretValue(nextAppSecret),
  };
}

export async function clearWeChatCredentialsConfig(
  envFilePath: string = getEnvFilePath()
): Promise<void> {
  await upsertLocalEnvVars(
    {
      WECHAT_APP_ID: null,
      WECHAT_APP_SECRET: null,
    },
    envFilePath
  );
  tokenCache.clear();
}

function formatWeChatApiError(
  actionLabel: string,
  data: any,
  httpStatus?: number
): { message: string; errcode?: number; whitelistIp?: string | null } {
  const errcode = typeof data?.errcode === 'number' ? data.errcode : undefined;
  const errmsg = String(data?.errmsg || '').trim();
  const whitelistIp = errcode === 40164 ? extractWhitelistIpFromError(errmsg) : null;
  const friendlyHint = errcode !== undefined ? WECHAT_ERROR_HINTS[errcode] : undefined;

  const base = `${actionLabel}失败${errcode ? ` (errcode ${errcode})` : httpStatus ? ` (HTTP ${httpStatus})` : ''}`;
  const detail = friendlyHint
    ? `${friendlyHint}${whitelistIp ? ` [当前出口 IP: ${whitelistIp}]` : ''}`
    : errmsg || '请检查网络连接与微信公众号配置';

  return {
    message: `${base}：${detail}`,
    errcode,
    whitelistIp,
  };
}

async function getWeChatStableToken(
  appId: string,
  appSecret: string,
  forceRefresh = false
): Promise<{ token: string; expiresIn: number }> {
  const cacheKey = `${appId}:${appSecret.length}`;
  if (!forceRefresh) {
    const cached = tokenCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt - 120_000) {
      return {
        token: cached.token,
        expiresIn: Math.max(60, Math.floor((cached.expiresAt - Date.now()) / 1000)),
      };
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    // Official WeChat recommended stable_token endpoint (avoids multi-process invalidation)
    const res = await appFetch('https://api.weixin.qq.com/cgi-bin/stable_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        grant_type: 'client_credential',
        appid: appId,
        secret: appSecret,
        force_refresh: forceRefresh,
      }),
    });
    const data: any = await res.json();
    if (!data?.access_token) {
      const formatted = formatWeChatApiError('获取微信稳定版凭证 (stable_token)', data, res.status);
      const err: any = new Error(formatted.message);
      err.errcode = formatted.errcode;
      err.whitelistIp = formatted.whitelistIp;
      throw err;
    }

    const expiresIn = Number(data.expires_in) || 7200;
    tokenCache.set(cacheKey, {
      token: data.access_token,
      expiresAt: Date.now() + expiresIn * 1000,
    });
    return { token: data.access_token, expiresIn };
  } finally {
    clearTimeout(timer);
  }
}

async function resolveImageToBuffer(
  src: string
): Promise<{ buffer: Buffer; mime: string; filename: string } | null> {
  if (!src) return null;

  // 1. data:image/*;base64,... (strict raster allowlist — blocks svg+xml)
  const dataMatch = /^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/i.exec(src);
  if (dataMatch) {
    const rawExt = dataMatch[1].toLowerCase();
    const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
    const buffer = Buffer.from(dataMatch[2], 'base64');
    if (buffer.length > 10 * 1024 * 1024) {
      throw new Error('图片体积超过微信 10MB 上限，请压缩后再推送');
    }
    return {
      buffer,
      mime: `image/${rawExt === 'jpg' ? 'jpeg' : rawExt}`,
      filename: `wechat_img.${ext}`,
    };
  }

  // 2. Local disk image (/local-images/<name>)
  if (src.startsWith('/local-images/')) {
    const baseName = path.basename(src);
    const fullPath = path.resolve(LOCAL_IMAGES_DIR, baseName);
    if (fullPath.startsWith(LOCAL_IMAGES_DIR + path.sep) && fs.existsSync(fullPath)) {
      const buffer = await fs.promises.readFile(fullPath);
      const ext = path.extname(baseName).replace('.', '').toLowerCase() || 'jpg';
      const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
      return { buffer, mime, filename: baseName };
    }
  }

  // 3. Static asset under /src/assets/
  if (src.startsWith('/src/assets/')) {
    const baseName = path.basename(src);
    const allowedBase = getBundledAssetsDir();
    const fullPath = path.resolve(allowedBase, baseName);
    if (fullPath.startsWith(allowedBase + path.sep) && fs.existsSync(fullPath)) {
      const buffer = await fs.promises.readFile(fullPath);
      const ext = path.extname(fullPath).replace('.', '').toLowerCase() || 'jpg';
      const mime = ext === 'png' ? 'image/png' : 'image/jpeg';
      return { buffer, mime, filename: path.basename(fullPath) };
    }
  }

  // 4. Remote HTTP(S) image (SSRF-hardened across every redirect hop)
  if (/^https?:\/\//i.test(src)) {
    let currentUrl = assertSafeRemoteImageUrl(src);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      let res: globalThis.Response | null = null;
      for (let hop = 0; hop <= 3; hop++) {
        res = await appFetch(currentUrl, {
          signal: controller.signal,
          redirect: 'manual',
        });
        if (res.status >= 300 && res.status < 400) {
          const loc = res.headers.get('location');
          if (!loc) return null;
          currentUrl = assertSafeRemoteImageUrl(new URL(loc, currentUrl).toString());
          continue;
        }
        break;
      }
      if (!res || !res.ok) return null;
      const mime = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
      if (!/^image\/(png|jpeg|jpg|webp|gif)$/.test(mime)) {
        throw new Error('远程图片地址返回的不是受支持的位图格式（仅支持 PNG/JPG/WEBP/GIF）');
      }
      const arrayBuf = await res.arrayBuffer();
      if (arrayBuf.byteLength > 10 * 1024 * 1024) {
        throw new Error('远程图片体积超过 10MB 限制');
      }
      const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : mime.includes('gif') ? 'gif' : 'jpg';
      return { buffer: Buffer.from(arrayBuf), mime, filename: `remote.${ext}` };
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

async function uploadWeChatThumb(
  accessToken: string,
  img: { buffer: Buffer; mime: string; filename: string }
): Promise<string> {
  const formData = new FormData();
  const blob = new Blob([new Uint8Array(img.buffer)], { type: img.mime });
  formData.append('media', blob, img.filename);

  const res = await appFetch(
    `https://api.weixin.qq.com/cgi-bin/material/add_material?access_token=${encodeURIComponent(
      accessToken
    )}&type=image`,
    {
      method: 'POST',
      body: formData,
    }
  );
  const data: any = await res.json();
  if (!data?.media_id) {
    const formatted = formatWeChatApiError('上传封面永久素材 (add_material)', data, res.status);
    const err: any = new Error(formatted.message);
    err.errcode = formatted.errcode;
    err.whitelistIp = formatted.whitelistIp;
    throw err;
  }
  return data.media_id;
}

async function uploadWeChatInlineImage(
  accessToken: string,
  img: { buffer: Buffer; mime: string; filename: string }
): Promise<string> {
  const formData = new FormData();
  const blob = new Blob([new Uint8Array(img.buffer)], { type: img.mime });
  formData.append('media', blob, img.filename);

  const res = await appFetch(
    `https://api.weixin.qq.com/cgi-bin/media/uploadimg?access_token=${encodeURIComponent(accessToken)}`,
    {
      method: 'POST',
      body: formData,
    }
  );
  const data: any = await res.json();
  if (!data?.url) {
    const formatted = formatWeChatApiError('上传正文插图 (uploadimg)', data, res.status);
    const err: any = new Error(formatted.message);
    err.errcode = formatted.errcode;
    err.whitelistIp = formatted.whitelistIp;
    throw err;
  }
  return data.url;
}

export function registerWeChatRoutes(app: Express) {
  // 1. Live configuration status (never returns raw AppSecret)
  app.get('/api/wechat/status', (_req: Request, res: Response) => {
    const { appId, appSecret } = loadWeChatCredentialsFromServerEnv();
    res.json({
      success: true,
      configured: Boolean(appId && appSecret),
      maskedAppId: maskAppId(appId),
      maskedAppSecret: maskSecretValue(appSecret),
      hasAppId: Boolean(appId),
      hasAppSecret: Boolean(appSecret),
    });
  });

  // 1.5 Save / Update WeChat credentials into local .env (takes effect immediately, never echoes raw secret)
  app.post('/api/wechat/config', async (req: Request, res: Response) => {
    const { appId, appSecret } = (req.body || {}) as {
      appId?: string;
      appSecret?: string;
    };
    try {
      const status = await saveWeChatCredentialsConfig({ appId, appSecret });
      return res.json({
        success: true,
        ...status,
        message: '公众号凭证已保存至本地配置文件并立即生效。',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: err?.message || '保存公众号配置失败',
      });
    }
  });

  app.delete('/api/wechat/config', async (_req: Request, res: Response) => {
    try {
      await clearWeChatCredentialsConfig();
      return res.json({
        success: true,
        configured: false,
        hasAppId: false,
        hasAppSecret: false,
        maskedAppId: '',
        maskedAppSecret: '',
        message: '已清除本地保存的公众号凭证。',
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || '清除公众号配置失败',
      });
    }
  });

  // 2. Test WeChat stable_token & IP whitelist connectivity
  app.post('/api/wechat/test-connection', async (_req: Request, res: Response) => {
    const { appId, appSecret } = loadWeChatCredentialsFromServerEnv();
    if (!appId || !appSecret) {
      return res.status(400).json({
        success: false,
        error: '服务端尚未配置 WECHAT_APP_ID 与 WECHAT_APP_SECRET，请先在项目根目录 .env 文件中填入并保存。',
      });
    }

    try {
      const { token, expiresIn } = await getWeChatStableToken(appId, appSecret, true);
      // Also probe draft/count to confirm Draft Box API permission
      const countRes = await appFetch(
        `https://api.weixin.qq.com/cgi-bin/draft/count?access_token=${encodeURIComponent(token)}`
      );
      const countData: any = await countRes.json();
      if (typeof countData?.errcode === 'number' && countData.errcode !== 0) {
        const formatted = formatWeChatApiError('检测草稿箱接口权限 (draft/count)', countData, countRes.status);
        return res.status(400).json({
          success: false,
          tokenOk: true,
          errcode: formatted.errcode,
          whitelistIp: formatted.whitelistIp,
          error: formatted.message,
        });
      }

      return res.json({
        success: true,
        maskedAppId: maskAppId(appId),
        expiresIn,
        draftCount: Number(countData?.total_count) || 0,
        message: `公众号连接与草稿箱权限验证通过！当前草稿箱共有 ${Number(countData?.total_count) || 0} 篇草稿。`,
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        errcode: err?.errcode,
        whitelistIp: err?.whitelistIp || null,
        error: formatFetchErrorDetail(err) || '连接微信公众平台失败',
      });
    }
  });

  // 3. List recent drafts in WeChat Official Account Draft Box (draft/batchget)
  app.get('/api/wechat/drafts', async (req: Request, res: Response) => {
    const { appId, appSecret } = loadWeChatCredentialsFromServerEnv();
    if (!appId || !appSecret) {
      return res.status(400).json({
        success: false,
        error: '服务端未配置 WECHAT_APP_ID / WECHAT_APP_SECRET',
      });
    }

    const count = Math.min(20, Math.max(1, Number(req.query.count) || 8));
    try {
      const { token } = await getWeChatStableToken(appId, appSecret);
      const listRes = await appFetch(
        `https://api.weixin.qq.com/cgi-bin/draft/batchget?access_token=${encodeURIComponent(token)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ offset: 0, count, no_content: 1 }),
        }
      );
      const data: any = await listRes.json();
      if (typeof data?.errcode === 'number' && data.errcode !== 0) {
        const formatted = formatWeChatApiError('读取草稿箱列表 (draft/batchget)', data, listRes.status);
        return res.status(400).json({
          success: false,
          errcode: formatted.errcode,
          whitelistIp: formatted.whitelistIp,
          error: formatted.message,
        });
      }

      const drafts = (Array.isArray(data?.item) ? data.item : []).map((it: any) => {
        const firstArticle = it?.content?.news_item?.[0] || {};
        return {
          mediaId: String(it?.media_id || ''),
          title: String(firstArticle?.title || '未命名草稿'),
          author: String(firstArticle?.author || ''),
          digest: String(firstArticle?.digest || ''),
          updateTime: Number(it?.update_time) || 0,
        };
      });

      return res.json({
        success: true,
        totalCount: Number(data?.total_count) || drafts.length,
        items: drafts,
        drafts,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        errcode: err?.errcode,
        whitelistIp: err?.whitelistIp || null,
        error: err?.message || '获取微信草稿箱列表失败',
      });
    }
  });

  // 4. One-click Push (Create draft/add OR Update draft/update) to WeChat Draft Box
  app.post('/api/wechat/push-draft', async (req: Request, res: Response) => {
    const result = await executeWeChatDraftPush(req.body as WeChatPushPayload);
    if (!result.success) {
      return res.status(result.statusCode || 400).json({
        success: false,
        errcode: result.errcode,
        whitelistIp: result.whitelistIp || null,
        error: result.error || '推送微信草稿箱失败',
      });
    }
    return res.json(result);
  });
}

export interface WeChatPushPayload {
  title?: string;
  author?: string;
  digest?: string;
  htmlContent?: string;
  contentHtml?: string;
  coverImageUrl?: string;
  contentSourceUrl?: string;
  needOpenComment?: number | boolean;
  onlyFansCanComment?: number | boolean;
  updateMediaId?: string;
  picCrop235_1?: string;
  picCrop1_1?: string;
  coverAspectRatio?: string;
  coverFocusY?: 'top' | 'center' | 'bottom';
}

export interface WeChatPushResult {
  success: boolean;
  statusCode?: number;
  action?: 'created' | 'updated';
  mediaId?: string;
  thumbMediaId?: string;
  uploadedInlineCount?: number;
  uploadedImages?: number;
  skippedImages?: string[];
  warning?: string;
  message?: string;
  error?: string;
  errcode?: number;
  whitelistIp?: string | null;
}

export function validateWeChatPushPayload(payload: WeChatPushPayload): {
  ok: true;
  normalized: {
    title: string;
    author: string;
    digest: string;
    htmlContent: string;
    coverImageUrl: string;
    contentSourceUrl: string;
    needOpenComment: 0 | 1;
    onlyFansCanComment: 0 | 1;
    updateMediaId: string;
    picCrop235_1?: string;
    picCrop1_1?: string;
    coverAspectRatio: string;
    coverFocusY: 'top' | 'center' | 'bottom';
  };
} | { ok: false; error: string } {
  const resolvedHtml = (payload.htmlContent ?? payload.contentHtml ?? '').trim();
  const cleanTitle = (payload.title || '').trim();
  if (!cleanTitle) {
    return { ok: false, error: '文章标题不能为空' };
  }
  if (!resolvedHtml) {
    return { ok: false, error: '文章正文不能为空' };
  }
  if (!payload.coverImageUrl || !String(payload.coverImageUrl).trim()) {
    return {
      ok: false,
      error: '微信草稿箱 API 要求必须提供封面图（可点击「一键生成 900×383 规范封面」或前往模块 03 生成）',
    };
  }

  const cleanSourceUrl = (payload.contentSourceUrl || '').trim();
  if (cleanSourceUrl && !/^https?:\/\//i.test(cleanSourceUrl)) {
    return { ok: false, error: '阅读原文链接必须以 http:// 或 https:// 开头' };
  }

  const cleanUpdateId = (payload.updateMediaId || '').trim();
  if (cleanUpdateId && !/^[a-zA-Z0-9_-]{4,128}$/.test(cleanUpdateId)) {
    return { ok: false, error: '目标草稿 media_id 格式无效' };
  }

  const safeFocusY: 'top' | 'center' | 'bottom' =
    payload.coverFocusY === 'top' || payload.coverFocusY === 'bottom' ? payload.coverFocusY : 'center';

  return {
    ok: true,
    normalized: {
      title: cleanTitle.slice(0, 64),
      author: (payload.author || '').trim().slice(0, 16),
      digest: (payload.digest || '').trim().slice(0, 120),
      htmlContent: resolvedHtml,
      coverImageUrl: String(payload.coverImageUrl).trim(),
      contentSourceUrl: cleanSourceUrl,
      needOpenComment: payload.needOpenComment ? 1 : 0,
      onlyFansCanComment: payload.onlyFansCanComment ? 1 : 0,
      updateMediaId: cleanUpdateId,
      picCrop235_1: payload.picCrop235_1,
      picCrop1_1: payload.picCrop1_1,
      coverAspectRatio: payload.coverAspectRatio || '16:9',
      coverFocusY: safeFocusY,
    },
  };
}

export async function executeWeChatDraftPush(payload: WeChatPushPayload): Promise<WeChatPushResult> {
  const validated = validateWeChatPushPayload(payload);
  if (!validated.ok) {
    return { success: false, statusCode: 400, error: validated.error };
  }
  const data = validated.normalized;

  const { appId, appSecret } = loadWeChatCredentialsFromServerEnv();
  if (!appId || !appSecret) {
    return {
      success: false,
      statusCode: 400,
      error: '请先在项目根目录 .env 文件或系统环境变量中配置 WECHAT_APP_ID 与 WECHAT_APP_SECRET。',
    };
  }

  try {
    const { token: accessToken } = await getWeChatStableToken(appId, appSecret);

    // Step 1: Upload cover image as permanent material to get thumb_media_id
    const coverBuf = await resolveImageToBuffer(data.coverImageUrl);
    if (!coverBuf) {
      return {
        success: false,
        statusCode: 400,
        error: '无法读取封面图数据，请重新生成或上传封面图',
      };
    }
    const thumbMediaId = await uploadWeChatThumb(accessToken, coverBuf);

    // Step 2: Sanitize HTML and replace all <img src="..."> with WeChat mmbiz URLs
    const sanitizedHtml = sanitizeWeChatHtml(data.htmlContent);
    const imgRegex = /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi;
    const srcs = new Set<string>();
    let m: RegExpExecArray | null;
    while ((m = imgRegex.exec(sanitizedHtml)) !== null) {
      if (m[1] && !m[1].includes('mmbiz.qpic.cn')) {
        srcs.add(m[1]);
      }
    }

    let processedHtml = sanitizedHtml;
    let uploadedInlineCount = 0;
    const skippedImages: string[] = [];

    for (const src of srcs) {
      try {
        const buf = await resolveImageToBuffer(src);
        if (buf) {
          const wechatUrl = await uploadWeChatInlineImage(accessToken, buf);
          processedHtml = processedHtml.split(src).join(wechatUrl);
          uploadedInlineCount++;
        }
      } catch (imgErr: any) {
        skippedImages.push(imgErr?.message || '部分图片上传失败');
      }
    }

    // Compute safe 2.35:1 & 1:1 cover crop coordinates verified against actual cover pixel dimensions
    const coverDims = readImageDimensions(coverBuf.buffer);
    const resolvedCrops = resolveSafeWeChatCropCoords({
      dims: coverDims,
      fallbackAspectRatio: data.coverAspectRatio,
      focusY: data.coverFocusY,
      picCrop235_1: data.picCrop235_1,
      picCrop1_1: data.picCrop1_1,
    });

    const baseArticlePayload = {
      article_type: 'news',
      title: data.title,
      author: data.author,
      digest: data.digest,
      content: processedHtml,
      content_source_url: data.contentSourceUrl,
      thumb_media_id: thumbMediaId,
      need_open_comment: data.needOpenComment,
      only_fans_can_comment: data.onlyFansCanComment,
    };

    const articlePayloadWithCrops = {
      ...baseArticlePayload,
      pic_crop_235_1: resolvedCrops.pic_crop_235_1,
      pic_crop_1_1: resolvedCrops.pic_crop_1_1,
    };

    let cropFallbackWarning: string | undefined;

    // Step 3: Either update existing draft (draft/update) or create new draft (draft/add)
    if (data.updateMediaId) {
      const sendUpdate = async (articleBody: Record<string, unknown>) => {
        const res = await appFetch(
          `https://api.weixin.qq.com/cgi-bin/draft/update?access_token=${encodeURIComponent(accessToken)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
            body: JSON.stringify({
              media_id: data.updateMediaId,
              index: 0,
              articles: articleBody,
            }),
          }
        );
        return { res, json: (await res.json()) as any };
      };

      let { res: updateRes, json: updateData } = await sendUpdate(articlePayloadWithCrops);
      // Automatic recovery on errcode 53401: retry once without custom pic_crop_* so WeChat applies safe default cropping
      if (updateData?.errcode === 53401) {
        const retry = await sendUpdate(baseArticlePayload);
        updateRes = retry.res;
        updateData = retry.json;
        if (!(typeof updateData?.errcode === 'number' && updateData.errcode !== 0)) {
          cropFallbackWarning = '当前封面裁剪区尺寸较紧，已自动切换为微信默认居中裁剪并成功写入草稿箱。';
        }
      }

      if (typeof updateData?.errcode === 'number' && updateData.errcode !== 0) {
        const formatted = formatWeChatApiError('覆盖更新微信草稿 (draft/update)', updateData, updateRes.status);
        const dimSuffix =
          updateData.errcode === 53401 && coverDims
            ? `（检测到当前封面尺寸为 ${coverDims.width}×${coverDims.height} px）`
            : '';
        return {
          success: false,
          statusCode: 400,
          errcode: formatted.errcode,
          whitelistIp: formatted.whitelistIp,
          error: `${formatted.message}${dimSuffix}`,
        };
      }

      const combinedWarning = [
        skippedImages.length > 0 ? `有 ${skippedImages.length} 张正文图片未能转存：${skippedImages[0]}` : '',
        cropFallbackWarning || '',
      ]
        .filter(Boolean)
        .join('；');

      return {
        success: true,
        action: 'updated',
        mediaId: data.updateMediaId,
        thumbMediaId,
        uploadedInlineCount,
        uploadedImages: uploadedInlineCount,
        skippedImages,
        warning: combinedWarning || undefined,
        message: `已覆盖更新微信公众号草稿箱中的原草稿（自动转存 ${uploadedInlineCount} 张正文配图），可直接前往微信后台手机预览并群发。`,
      };
    }

    const sendAdd = async (articleBody: Record<string, unknown>) => {
      const res = await appFetch(
        `https://api.weixin.qq.com/cgi-bin/draft/add?access_token=${encodeURIComponent(accessToken)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
          body: JSON.stringify({ articles: [articleBody] }),
        }
      );
      return { res, json: (await res.json()) as any };
    };

    let { res: draftRes, json: draftData } = await sendAdd(articlePayloadWithCrops);
    // Automatic recovery on errcode 53401: retry once without custom pic_crop_* so WeChat applies safe default cropping
    if (!draftData?.media_id && draftData?.errcode === 53401) {
      const retry = await sendAdd(baseArticlePayload);
      draftRes = retry.res;
      draftData = retry.json;
      if (draftData?.media_id) {
        cropFallbackWarning = '当前封面裁剪区尺寸较紧，已自动切换为微信默认居中裁剪并成功写入草稿箱。';
      }
    }

    if (!draftData?.media_id) {
      const formatted = formatWeChatApiError('写入微信草稿箱 (draft/add)', draftData, draftRes.status);
      const dimSuffix =
        draftData?.errcode === 53401 && coverDims
          ? `（检测到当前封面尺寸为 ${coverDims.width}×${coverDims.height} px）`
          : '';
      return {
        success: false,
        statusCode: 400,
        errcode: formatted.errcode,
        whitelistIp: formatted.whitelistIp,
        error: `${formatted.message}${dimSuffix}`,
      };
    }

    const combinedWarning = [
      skippedImages.length > 0 ? `有 ${skippedImages.length} 张正文图片未能转存：${skippedImages[0]}` : '',
      cropFallbackWarning || '',
    ]
      .filter(Boolean)
      .join('；');

    return {
      success: true,
      action: 'created',
      mediaId: draftData.media_id,
      thumbMediaId,
      uploadedInlineCount,
      uploadedImages: uploadedInlineCount,
      skippedImages,
      warning: combinedWarning || undefined,
      message: `已成功推送至微信公众号草稿箱（自动转存 ${uploadedInlineCount} 张正文配图），请前往微信公众平台「内容与互动 → 草稿箱」手机预览并发布。`,
    };
  } catch (err: any) {
    return {
      success: false,
      statusCode: 500,
      errcode: err?.errcode,
      whitelistIp: err?.whitelistIp || null,
      error: formatFetchErrorDetail(err) || '推送微信草稿箱失败',
    };
  }
}

