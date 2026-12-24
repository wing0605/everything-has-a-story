import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getLocalDataDir } from './runtimePaths.js';
import { appFetch } from './httpFetch.js';

export interface LocalStyleSampleItem {
  id: string;
  title: string;
  excerpt: string;
}

export interface LocalWritingPersona {
  identity: string;
  audience: string;
  tone: string;
  enabled: boolean;
  styleSamples?: LocalStyleSampleItem[];
}

export interface LocalDatabaseSchema {
  stories: any[];
  persona?: LocalWritingPersona;
}

export const LOCAL_DATA_DIR = getLocalDataDir();
export const LOCAL_IMAGES_DIR = path.resolve(LOCAL_DATA_DIR, 'images');
const LOCAL_DB_PATH = path.resolve(LOCAL_DATA_DIR, 'workbench-db.json');

let localDbQueue: Promise<any> = Promise.resolve();

function assertSafeLocalPath(targetPath: string, baseDir: string) {
  const resolvedBase = path.resolve(baseDir) + path.sep;
  if (!path.resolve(targetPath).startsWith(resolvedBase)) {
    throw new Error('Unsafe local storage path');
  }
}

export function sanitizeWritingPersona(input: any): LocalWritingPersona | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const rawSamples = Array.isArray(input.styleSamples) ? input.styleSamples : [];
  const styleSamples: LocalStyleSampleItem[] = [];
  for (const item of rawSamples) {
    if (!item || typeof item !== 'object') continue;
    const excerpt = typeof item.excerpt === 'string' ? item.excerpt.trim().slice(0, 1200) : '';
    if (!excerpt) continue;
    const id =
      typeof item.id === 'string' && item.id.trim()
        ? item.id.trim().slice(0, 64)
        : `sample-${styleSamples.length + 1}`;
    const title = typeof item.title === 'string' ? item.title.trim().slice(0, 60) : '';
    styleSamples.push({ id, title, excerpt });
    if (styleSamples.length >= 3) break;
  }

  return {
    identity: typeof input.identity === 'string' ? input.identity.trim().slice(0, 120) : '',
    audience: typeof input.audience === 'string' ? input.audience.trim().slice(0, 120) : '',
    tone: typeof input.tone === 'string' ? input.tone.trim().slice(0, 160) : '',
    enabled: Boolean(input.enabled),
    ...(styleSamples.length > 0 ? { styleSamples } : {}),
  };
}

export function isValidLocalStoryId(id: string): boolean {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

export function mergeStoryListsServer(existingList: any[], incomingList: any[]): any[] {
  const map = new Map<string, any>();
  for (const item of existingList) {
    if (item?.id && isValidLocalStoryId(String(item.id))) {
      map.set(item.id, item);
    }
  }
  for (const item of incomingList) {
    if (!item?.id || !isValidLocalStoryId(String(item.id))) continue;
    const prev = map.get(item.id);
    if (!prev || (Number(item.updatedAtMs) || 0) >= (Number(prev.updatedAtMs) || 0)) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values()).sort((a, b) => (Number(b.updatedAtMs) || 0) - (Number(a.updatedAtMs) || 0));
}

/**
 * Normalize workbench-db.json (backward-compatible with older multi-account map format
 * so no previously saved local drafts are ever lost).
 */
export function normalizeLocalDbPayload(parsed: any): LocalDatabaseSchema {
  let stories: any[] = [];
  if (Array.isArray(parsed?.stories)) {
    stories = mergeStoryListsServer([], parsed.stories);
  } else if (parsed?.stories && typeof parsed.stories === 'object') {
    for (const bucket of Object.values(parsed.stories)) {
      if (Array.isArray(bucket)) {
        stories = mergeStoryListsServer(stories, bucket);
      }
    }
  }

  let persona = sanitizeWritingPersona(parsed?.persona);
  if (!persona && Array.isArray(parsed?.accounts)) {
    const firstWithPersona = parsed.accounts.find((a: any) => a?.persona);
    if (firstWithPersona?.persona) {
      persona = sanitizeWritingPersona(firstWithPersona.persona);
    }
  }

  return { stories, ...(persona ? { persona } : {}) };
}

export async function readLocalDb(): Promise<LocalDatabaseSchema> {
  assertSafeLocalPath(LOCAL_DB_PATH, LOCAL_DATA_DIR);
  await fs.promises.mkdir(LOCAL_DATA_DIR, { recursive: true });
  try {
    const raw = await fs.promises.readFile(LOCAL_DB_PATH, 'utf-8');
    return normalizeLocalDbPayload(JSON.parse(raw));
  } catch (err: any) {
    if (err?.code === 'ENOENT') {
      const initial: LocalDatabaseSchema = { stories: [] };
      await fs.promises.writeFile(LOCAL_DB_PATH, JSON.stringify(initial, null, 2), 'utf-8');
      return initial;
    }
    throw err;
  }
}

export function mutateLocalDb<T>(mutator: (db: LocalDatabaseSchema) => Promise<T> | T): Promise<T> {
  const next = localDbQueue.then(async () => {
    const db = await readLocalDb();
    const result = await mutator(db);
    assertSafeLocalPath(LOCAL_DB_PATH, LOCAL_DATA_DIR);
    const tmpPath = path.resolve(LOCAL_DATA_DIR, `workbench-db.${process.pid}.tmp`);
    assertSafeLocalPath(tmpPath, LOCAL_DATA_DIR);
    await fs.promises.writeFile(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
    await fs.promises.rename(tmpPath, LOCAL_DB_PATH);
    return result;
  });
  localDbQueue = next.catch(() => {});
  return next;
}

/**
 * Save a data:image/* DataURL onto disk (.local-data/images/) and return a clean /local-images/<file> URL
 * so neither localStorage nor workbench-db.json bloats with megabytes of Base64 strings.
 */
export async function saveDataUrlToLocalDisk(dataUrl: string, prefix = 'img'): Promise<string> {
  const match = /^data:image\/(png|jpeg|jpg|webp|gif|bmp|avif);base64,([a-zA-Z0-9+/=\s]+)$/i.exec(dataUrl.trim());
  if (!match) {
    throw new Error('仅支持 PNG、JPG、WEBP、GIF、BMP 或 AVIF 格式的图片上传');
  }
  const rawSubtype = match[1].toLowerCase();
  const extMap: Record<string, string> = {
    jpeg: 'jpg',
    jpg: 'jpg',
    png: 'png',
    webp: 'webp',
    gif: 'gif',
    bmp: 'bmp',
    avif: 'avif',
  };
  const ext = extMap[rawSubtype];
  const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (buf.byteLength === 0 || buf.byteLength > 30 * 1024 * 1024) {
    throw new Error('上传图片大小无效或超过 30MB 限制');
  }
  const hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 12);
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'img';
  const filename = `${safePrefix}_${hash}.${ext}`;
  const fullPath = path.resolve(LOCAL_IMAGES_DIR, filename);
  assertSafeLocalPath(fullPath, LOCAL_IMAGES_DIR);

  await fs.promises.mkdir(LOCAL_IMAGES_DIR, { recursive: true });
  if (!fs.existsSync(fullPath)) {
    await fs.promises.writeFile(fullPath, buf);
  }
  return `/local-images/${filename}`;
}

function detectImageExtFromBuffer(buf: Buffer, contentType: string): string | null {
  if (buf.byteLength >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf.byteLength >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.byteLength >= 6 && buf.subarray(0, 6).toString('ascii').startsWith('GIF8')) return 'gif';
  if (
    buf.byteLength >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  if (buf.byteLength >= 2 && buf[0] === 0x42 && buf[1] === 0x4d) return 'bmp';
  const ct = (contentType || '').toLowerCase();
  if (ct.includes('image/png')) return 'png';
  if (ct.includes('image/jpeg') || ct.includes('image/jpg')) return 'jpg';
  if (ct.includes('image/webp')) return 'webp';
  if (ct.includes('image/gif')) return 'gif';
  if (ct.includes('image/avif')) return 'avif';
  if (ct.includes('image/bmp')) return 'bmp';
  return null;
}

function isPublicHttpUrlForCache(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const h = u.hostname.toLowerCase();
    if (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '::1' ||
      h === '[::1]' ||
      h === '0.0.0.0' ||
      h === '169.254.169.254' ||
      h.startsWith('127.') ||
      h.startsWith('10.') ||
      h.startsWith('169.254.') ||
      h.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(h) ||
      h.endsWith('.internal') ||
      h.endsWith('.local')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Best-effort server-side download of a remote AI-generated image URL to `.local-data/images/`
 * so paid relay images never expire, suffer hotlink/CORS failures, or vanish from drafts.
 * Returns null if download fails so caller can safely fall back to the original URL.
 */
export async function cacheRemoteImageToLocalDisk(
  remoteUrl: string,
  prefix = 'ai',
  externalSignal?: AbortSignal
): Promise<string | null> {
  if (!isPublicHttpUrlForCache(remoteUrl)) return null;
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) return null;
    externalSignal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const res = await appFetch(remoteUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; everything-has-a-story)',
        Accept: 'image/avif,image/webp,image/png,image/jpeg,image/*;q=0.9,*/*;q=0.5',
      },
    });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html') || ct.includes('svg')) return null;

    const ab = await res.arrayBuffer();
    const buf = Buffer.from(ab);
    if (buf.byteLength < 64 || buf.byteLength > 30 * 1024 * 1024) return null;

    const ext = detectImageExtFromBuffer(buf, ct);
    if (!ext) return null;

    const hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 12);
    const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'ai';
    const filename = `${safePrefix}_${hash}.${ext}`;
    const fullPath = path.resolve(LOCAL_IMAGES_DIR, filename);
    assertSafeLocalPath(fullPath, LOCAL_IMAGES_DIR);

    await fs.promises.mkdir(LOCAL_IMAGES_DIR, { recursive: true });
    if (!fs.existsSync(fullPath)) {
      await fs.promises.writeFile(fullPath, buf);
    }
    return `/local-images/${filename}`;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onAbort);
    }
  }
}

export async function offloadProjectImages(project: any): Promise<any> {
  if (!project || !Array.isArray(project.illustrations)) return project;
  const updatedIllustrations = await Promise.all(
    project.illustrations.map(async (ill: any) => {
      if (typeof ill?.generatedImageUrl === 'string' && ill.generatedImageUrl.startsWith('data:image/')) {
        const diskUrl = await saveDataUrlToLocalDisk(ill.generatedImageUrl, ill.id || 'ill');
        return { ...ill, generatedImageUrl: diskUrl };
      }
      return ill;
    })
  );
  return { ...project, illustrations: updatedIllustrations };
}
