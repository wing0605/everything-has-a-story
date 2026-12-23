import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { getLocalDataDir } from './runtimePaths.js';

export interface LocalWritingPersona {
  identity: string;
  audience: string;
  tone: string;
  enabled: boolean;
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
  return {
    identity: typeof input.identity === 'string' ? input.identity.trim().slice(0, 120) : '',
    audience: typeof input.audience === 'string' ? input.audience.trim().slice(0, 120) : '',
    tone: typeof input.tone === 'string' ? input.tone.trim().slice(0, 160) : '',
    enabled: Boolean(input.enabled),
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
  const match = /^data:image\/(png|jpeg|jpg|webp|gif);base64,([a-zA-Z0-9+/=\s]+)$/i.exec(dataUrl);
  if (!match) {
    throw new Error('仅支持 PNG、JPG、WEBP 或 GIF 格式的图片上传');
  }
  const rawSubtype = match[1].toLowerCase();
  const extMap: Record<string, string> = {
    jpeg: 'jpg',
    jpg: 'jpg',
    png: 'png',
    webp: 'webp',
    gif: 'gif',
  };
  const ext = extMap[rawSubtype];
  const buf = Buffer.from(match[2], 'base64');
  if (buf.byteLength === 0 || buf.byteLength > 12 * 1024 * 1024) {
    throw new Error('上传图片大小无效或超过 12MB 限制');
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
