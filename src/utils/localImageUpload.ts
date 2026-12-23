export interface UploadedLocalImage {
  url: string;
  alt: string;
  savedToDisk: boolean;
}

const ALLOWED_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('读取本地图片失败'));
      }
    };
    reader.onerror = () => reject(new Error('读取本地图片失败'));
    reader.readAsDataURL(file);
  });
}

function cleanImageAlt(filename: string): string {
  const base = (filename || '').replace(/\.[^.]+$/, '').trim();
  if (!base || /^image$/i.test(base) || /^pasted/i.test(base)) {
    return '正文配图';
  }
  return base.replace(/[\[\]()]/g, '').slice(0, 40) || '正文配图';
}

/**
 * Uploads a local image File to Express `/api/local/upload-image` (saved under `.local-data/images/`),
 * returning a permanent `/local-images/...` URL compatible with both live preview and WeChat Draft Box push.
 */
export async function uploadImageFileToLocal(
  file: File,
  filenamePrefix = 'inline'
): Promise<UploadedLocalImage> {
  if (!file) {
    throw new Error('未选择图片文件');
  }

  const mime = (file.type || '').toLowerCase();
  if (!ALLOWED_IMAGE_MIME.has(mime)) {
    throw new Error('仅支持 PNG、JPG、WEBP 或 GIF 格式图片');
  }

  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('单张图片请控制在 10MB 以内（微信公众号单图上限 10MB）');
  }

  const dataUrl = await readFileAsDataUrl(file);
  const alt = cleanImageAlt(file.name);

  try {
    const res = await fetch('/api/local/upload-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dataUrl,
        prefix: filenamePrefix,
      }),
    });
    const data = await res.json().catch(() => null);
    const savedUrl = typeof data?.imageUrl === 'string' ? data.imageUrl : typeof data?.url === 'string' ? data.url : '';
    if (res.ok && data?.success && savedUrl) {
      return {
        url: savedUrl,
        alt,
        savedToDisk: true,
      };
    }
    throw new Error(data?.error || '本地图片保存失败');
  } catch (err: any) {
    // Graceful fallback only if server is unavailable (e.g., pure static preview)
    if (err instanceof TypeError) {
      return {
        url: dataUrl,
        alt,
        savedToDisk: false,
      };
    }
    throw err;
  }
}

export function splitLongParagraphsText(content: string): string {
  return (content || '')
    .split('\n\n')
    .map((para) => {
      const trimmed = para.trim();
      if (
        !trimmed ||
        trimmed.startsWith('#') ||
        trimmed.startsWith('>') ||
        trimmed.startsWith('```') ||
        trimmed.startsWith('![') ||
        trimmed.startsWith('|') ||
        /^\[插图\s*\d+\]$/.test(trimmed) ||
        trimmed.length <= 125
      ) {
        return para;
      }
      const sentences = trimmed.match(/[^。！？!?]+[。！？!?]?/g);
      if (!sentences || sentences.length < 2) return para;

      const mid = Math.ceil(sentences.length / 2);
      const part1 = sentences.slice(0, mid).join('').trim();
      const part2 = sentences.slice(mid).join('').trim();
      return part2 ? `${part1}\n\n${part2}` : para;
    })
    .join('\n\n');
}
