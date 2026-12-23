import type React from 'react';
import { CoverFocusY, WeChatDraftMeta } from '../types/story';

export interface NormalizedCropRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export type CoverCropTarget = '235_1' | '1_1';

export const TARGET_RATIO_235 = 900 / 383; // ~2.349869 (WeChat official headline spec)
export const TARGET_RATIO_1_1 = 1;

const CROP_REGEX =
  /^(?:0(?:\.\d{1,6})?|1(?:\.0{1,6})?)_(?:0(?:\.\d{1,6})?|1(?:\.0{1,6})?)_(?:0(?:\.\d{1,6})?|1(?:\.0{1,6})?)_(?:0(?:\.\d{1,6})?|1(?:\.0{1,6})?)$/;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function fmtCoord(n: number): string {
  return Number(clamp(n, 0, 1).toFixed(6)).toString();
}

export function formatCropRect(rect: NormalizedCropRect): string {
  const x1 = clamp(rect.x1, 0, 0.999);
  const y1 = clamp(rect.y1, 0, 0.999);
  const x2 = clamp(rect.x2, x1 + 0.001, 1);
  const y2 = clamp(rect.y2, y1 + 0.001, 1);
  return `${fmtCoord(x1)}_${fmtCoord(y1)}_${fmtCoord(x2)}_${fmtCoord(y2)}`;
}

export function parseCropRect(raw?: string | null): NormalizedCropRect | null {
  if (!raw || !CROP_REGEX.test(raw.trim())) return null;
  const parts = raw.trim().split('_').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  const [x1, y1, x2, y2] = parts;
  if (x1 < 0 || y1 < 0 || x2 > 1 || y2 > 1) return null;
  if (x2 - x1 < 0.02 || y2 - y1 < 0.02) return null;
  return { x1, y1, x2, y2 };
}

/**
 * Computes the maximum normalized box (zoom = 1) inside [0,1]x[0,1] that matches
 * the exact target pixel aspect ratio for a source image of natural aspect ratio `srcRatio`.
 */
export function getMaxCropBoxSize(
  srcRatio: number,
  targetRatio: number
): { maxW: number; maxH: number } {
  const safeSrc = Number.isFinite(srcRatio) && srcRatio > 0.05 ? srcRatio : 16 / 9;
  const safeTarget = Number.isFinite(targetRatio) && targetRatio > 0.05 ? targetRatio : TARGET_RATIO_235;

  if (safeSrc >= safeTarget) {
    return {
      maxW: clamp(safeTarget / safeSrc, 0.05, 1),
      maxH: 1,
    };
  }
  return {
    maxW: 1,
    maxH: clamp(safeSrc / safeTarget, 0.05, 1),
  };
}

/**
 * Builds a default normalized crop rect at a given preset position & zoom level.
 */
export function buildDefaultCropRect(
  srcRatio: number,
  targetRatio: number,
  preset: 'center' | 'top' | 'bottom' | 'left' | 'right' = 'center',
  zoom = 1
): NormalizedCropRect {
  const safeZoom = clamp(zoom, 1, 4);
  const { maxW, maxH } = getMaxCropBoxSize(srcRatio, targetRatio);
  const w = maxW / safeZoom;
  const h = maxH / safeZoom;

  let x1 = (1 - w) / 2;
  let y1 = (1 - h) / 2;

  if (preset === 'top') y1 = 0;
  else if (preset === 'bottom') y1 = 1 - h;
  else if (preset === 'left') x1 = 0;
  else if (preset === 'right') x1 = 1 - w;

  return clampCropRect({ x1, y1, x2: x1 + w, y2: y1 + h }, srcRatio, targetRatio);
}

/**
 * Clamps and enforces exact aspect ratio on a normalized crop rect.
 */
export function clampCropRect(
  rect: NormalizedCropRect,
  srcRatio: number,
  targetRatio: number
): NormalizedCropRect {
  const { maxW, maxH } = getMaxCropBoxSize(srcRatio, targetRatio);
  const minZoom = 1;
  const maxZoom = 4;

  const rawW = Math.max(0.02, rect.x2 - rect.x1);
  const zoom = clamp(maxW / rawW, minZoom, maxZoom);
  const w = maxW / zoom;
  const h = maxH / zoom;

  const x1 = clamp(rect.x1, 0, Math.max(0, 1 - w));
  const y1 = clamp(rect.y1, 0, Math.max(0, 1 - h));

  return {
    x1,
    y1,
    x2: clamp(x1 + w, w, 1),
    y2: clamp(y1 + h, h, 1),
  };
}

/**
 * Computes current zoom factor (1.0 .. 4.0) for a given crop rect.
 */
export function getCropZoom(
  rect: NormalizedCropRect,
  srcRatio: number,
  targetRatio: number
): number {
  const { maxW } = getMaxCropBoxSize(srcRatio, targetRatio);
  const w = Math.max(0.01, rect.x2 - rect.x1);
  return clamp(maxW / w, 1, 4);
}

/**
 * Zooms a crop rect around its current center point while keeping it inside [0, 1].
 */
export function zoomCropRect(
  rect: NormalizedCropRect,
  nextZoom: number,
  srcRatio: number,
  targetRatio: number
): NormalizedCropRect {
  const safeZoom = clamp(nextZoom, 1, 4);
  const { maxW, maxH } = getMaxCropBoxSize(srcRatio, targetRatio);
  const w = maxW / safeZoom;
  const h = maxH / safeZoom;
  const cx = (rect.x1 + rect.x2) / 2;
  const cy = (rect.y1 + rect.y2) / 2;
  const x1 = clamp(cx - w / 2, 0, Math.max(0, 1 - w));
  const y1 = clamp(cy - h / 2, 0, Math.max(0, 1 - h));
  return {
    x1,
    y1,
    x2: x1 + w,
    y2: y1 + h,
  };
}

/**
 * Centers a target crop box (e.g. 1:1) on the same focal point as another crop box (e.g. 2.35:1).
 */
export function syncCropCenterToTarget(
  sourceRect: NormalizedCropRect,
  srcRatio: number,
  targetRatio: number,
  zoom = 1
): NormalizedCropRect {
  const { maxW, maxH } = getMaxCropBoxSize(srcRatio, targetRatio);
  const safeZoom = clamp(zoom, 1, 4);
  const w = maxW / safeZoom;
  const h = maxH / safeZoom;
  const cx = (sourceRect.x1 + sourceRect.x2) / 2;
  const cy = (sourceRect.y1 + sourceRect.y2) / 2;
  const x1 = clamp(cx - w / 2, 0, Math.max(0, 1 - w));
  const y1 = clamp(cy - h / 2, 0, Math.max(0, 1 - h));
  return {
    x1,
    y1,
    x2: x1 + w,
    y2: y1 + h,
  };
}

/**
 * Returns active custom crop strings only if they belong to the current cover image URL.
 */
export function resolveActiveCoverCrops(
  wechatDraft: WeChatDraftMeta | undefined,
  coverImageUrl: string | undefined
): { picCrop235_1?: string; picCrop1_1?: string } {
  if (!wechatDraft || !coverImageUrl) return {};
  if (wechatDraft.coverCropSourceUrl && wechatDraft.coverCropSourceUrl !== coverImageUrl) {
    return {};
  }
  return {
    picCrop235_1: parseCropRect(wechatDraft.picCrop235_1) ? wechatDraft.picCrop235_1 : undefined,
    picCrop1_1: parseCropRect(wechatDraft.picCrop1_1) ? wechatDraft.picCrop1_1 : undefined,
  };
}

/**
 * Computes exact CSS positioning for rendering a normalized crop rect inside a container
 * whose aspect ratio matches the cropped target ratio (e.g. aspect-[2.35/1] or aspect-square).
 */
export function getCroppedImgStyle(cropStr?: string | null): React.CSSProperties | null {
  const rect = parseCropRect(cropStr);
  if (!rect) return null;
  const w = rect.x2 - rect.x1;
  const h = rect.y2 - rect.y1;
  if (w <= 0.001 || h <= 0.001) return null;
  return {
    position: 'absolute',
    maxWidth: 'none',
    width: `${(1 / w) * 100}%`,
    height: `${(1 / h) * 100}%`,
    left: `${(-rect.x1 / w) * 100}%`,
    top: `${(-rect.y1 / h) * 100}%`,
  };
}

export function focusYToObjectPositionClass(focusY: CoverFocusY = 'center'): string {
  return focusY === 'top' ? 'object-top' : focusY === 'bottom' ? 'object-bottom' : 'object-center';
}

/**
 * Exports a cropped JPEG from the cover image using either an exact normalized crop rect
 * (`picCrop235_1` / `picCrop1_1`) or fallback `focusY` alignment.
 */
export function exportCroppedCoverImage(
  url: string,
  targetW: number,
  targetH: number,
  filename: string,
  options?: {
    cropStr?: string;
    focusY?: CoverFocusY;
  }
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas unavailable'));
        return;
      }

      const customRect = parseCropRect(options?.cropStr);
      let sx = 0;
      let sy = 0;
      let sw = img.width;
      let sh = img.height;

      if (customRect) {
        sx = customRect.x1 * img.width;
        sy = customRect.y1 * img.height;
        sw = (customRect.x2 - customRect.x1) * img.width;
        sh = (customRect.y2 - customRect.y1) * img.height;
      } else {
        const srcRatio = img.width / img.height;
        const dstRatio = targetW / targetH;
        const focusY = options?.focusY || 'center';
        if (srcRatio > dstRatio) {
          sw = img.height * dstRatio;
          sx = (img.width - sw) / 2;
        } else {
          sh = img.width / dstRatio;
          const maxOffsetY = Math.max(0, img.height - sh);
          sy = focusY === 'top' ? 0 : focusY === 'bottom' ? maxOffsetY : maxOffsetY / 2;
        }
      }

      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('裁切导出失败'));
            return;
          }
          const dlUrl = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = dlUrl;
          a.download = `${filename}_${targetW}x${targetH}.jpg`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(dlUrl);
          resolve();
        },
        'image/jpeg',
        0.92
      );
    };
    img.onerror = () => reject(new Error('图片加载失败，无法裁切导出'));
    img.src = url;
  });
}

export const WECHAT_MIN_CROP_235_PX = { width: 470, height: 200 };
export const WECHAT_MIN_CROP_1_1_PX = { width: 200, height: 200 };

export function getCroppedPixelSize(
  rect: NormalizedCropRect,
  naturalW: number,
  naturalH: number
): { width: number; height: number } {
  return {
    width: Math.max(1, Math.round((rect.x2 - rect.x1) * naturalW)),
    height: Math.max(1, Math.round((rect.y2 - rect.y1) * naturalH)),
  };
}

/**
 * Ensures an existing normalized crop rect matches `targetRatio` on a real image aspect ratio `srcRatio`.
 * If the stored rect was computed from a mismatched placeholder ratio (e.g. 16:9 on a 1536x1024 GPT image),
 * smoothly re-projects it around the same focal center `(cx, cy)`.
 */
export function reconcileCropRectForRatio(
  rect: NormalizedCropRect,
  srcRatio: number,
  targetRatio: number
): NormalizedCropRect {
  const safeSrc = Number.isFinite(srcRatio) && srcRatio > 0.05 ? srcRatio : 16 / 9;
  const w = Math.max(0.02, rect.x2 - rect.x1);
  const h = Math.max(0.02, rect.y2 - rect.y1);
  const actualRatio = (w * safeSrc) / h;
  if (Math.abs(actualRatio - targetRatio) / targetRatio <= 0.015) {
    return clampCropRect(rect, safeSrc, targetRatio);
  }
  const { maxW, maxH } = getMaxCropBoxSize(safeSrc, targetRatio);
  const nextW = clamp(w, maxW / 4, maxW);
  const nextH = nextW * (maxH / maxW);
  const cx = (rect.x1 + rect.x2) / 2;
  const cy = (rect.y1 + rect.y2) / 2;
  const x1 = clamp(cx - nextW / 2, 0, Math.max(0, 1 - nextW));
  const y1 = clamp(cy - nextH / 2, 0, Math.max(0, 1 - nextH));
  return {
    x1,
    y1,
    x2: clamp(x1 + nextW, nextW, 1),
    y2: clamp(y1 + nextH, nextH, 1),
  };
}

/**
 * Prepares a cover image and its 2.35:1 / 1:1 crop coordinates for WeChat Draft Box API (`draft/add`).
 * - Reconciles crop boxes against the real loaded `naturalWidth × naturalHeight`
 * - If the image is WebP or either cropped pixel region is below WeChat's safe pixel minimum
 *   (e.g. a small uploaded photo or a deeply zoomed-in free crop), proportionally scales the
 *   cover onto an offscreen canvas as a crisp JPEG so the exact custom crop boxes stay valid
 *   and never trigger WeChat `errcode 53401`.
 */
export function prepareCoverForWeChatPush(
  rawUrl: string,
  resolvedLoadUrl: string,
  options?: {
    picCrop235_1?: string;
    picCrop1_1?: string;
    focusY?: CoverFocusY;
  }
): Promise<{
  coverImageUrl: string;
  picCrop235_1?: string;
  picCrop1_1?: string;
}> {
  const fallback = {
    coverImageUrl: rawUrl,
    picCrop235_1: options?.picCrop235_1,
    picCrop1_1: options?.picCrop1_1,
  };

  if (typeof window === 'undefined' || typeof Image === 'undefined' || !rawUrl) {
    return Promise.resolve(fallback);
  }

  return new Promise((resolve) => {
    const img = new Image();
    if (/^https?:\/\//i.test(resolvedLoadUrl)) {
      img.crossOrigin = 'anonymous';
    }
    const timer = window.setTimeout(() => resolve(fallback), 6000);

    img.onload = () => {
      window.clearTimeout(timer);
      const nw = img.naturalWidth;
      const nh = img.naturalHeight;
      if (!nw || !nh) {
        resolve(fallback);
        return;
      }

      const srcRatio = nw / nh;
      const focusY = options?.focusY || 'center';
      const parsed235 = parseCropRect(options?.picCrop235_1);
      const parsed11 = parseCropRect(options?.picCrop1_1);

      const rect235 = parsed235
        ? reconcileCropRectForRatio(parsed235, srcRatio, TARGET_RATIO_235)
        : buildDefaultCropRect(srcRatio, TARGET_RATIO_235, focusY, 1);
      const rect11 = parsed11
        ? reconcileCropRectForRatio(parsed11, srcRatio, TARGET_RATIO_1_1)
        : buildDefaultCropRect(srcRatio, TARGET_RATIO_1_1, focusY, 1);

      const finalCrop235 = formatCropRect(rect235);
      const finalCrop11 = formatCropRect(rect11);

      const px235 = getCroppedPixelSize(rect235, nw, nh);
      const px11 = getCroppedPixelSize(rect11, nw, nh);

      const isWebp =
        /^data:image\/webp/i.test(rawUrl) || /\.webp(?:$|\?)/i.test(rawUrl);
      const tooSmallFor235 = px235.width < 600 || px235.height < 255;
      const tooSmallFor11 = px11.width < 300 || px11.height < 300;
      const rawTooSmall = nw < 600 || nh < 300;

      if (!isWebp && !tooSmallFor235 && !tooSmallFor11 && !rawTooSmall) {
        resolve({
          coverImageUrl: rawUrl,
          picCrop235_1: finalCrop235,
          picCrop1_1: finalCrop11,
        });
        return;
      }

      try {
        // Compute proportional upscale factor so BOTH 2.35:1 and 1:1 cropped areas comfortably exceed WeChat minimums
        const scaleFor235 = Math.max(900 / Math.max(1, px235.width), 383 / Math.max(1, px235.height));
        const scaleFor11 = Math.max(400 / Math.max(1, px11.width), 400 / Math.max(1, px11.height));
        let scale = Math.max(1, scaleFor235, scaleFor11);

        // Keep total pixel count well under WeChat's 6M pixel / 10MB cap (max side 2048px)
        const maxSide = 2048;
        if (nw * scale > maxSide) scale = Math.min(scale, maxSide / nw);
        if (nh * scale > maxSide) scale = Math.min(scale, maxSide / nh);

        const outW = Math.max(1, Math.round(nw * scale));
        const outH = Math.max(1, Math.round(nh * scale));

        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ coverImageUrl: rawUrl, picCrop235_1: finalCrop235, picCrop1_1: finalCrop11 });
          return;
        }

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, outW, outH);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, outW, outH);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
        resolve({
          coverImageUrl: dataUrl,
          picCrop235_1: finalCrop235,
          picCrop1_1: finalCrop11,
        });
      } catch {
        // Tainted cross-origin canvas fallback: still pass reconciled coords and let server handle it
        resolve({
          coverImageUrl: rawUrl,
          picCrop235_1: finalCrop235,
          picCrop1_1: finalCrop11,
        });
      }
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(fallback);
    };

    img.src = resolvedLoadUrl;
  });
}

