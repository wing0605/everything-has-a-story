import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Request, Response, CookieOptions } from 'express';
import type { StyleMode } from '../prompts/styleModes.js';
import { getLocalDataDir } from './runtimePaths.js';

export interface LocalAccountRecord {
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  passwordSalt: string;
  defaultWeChatAccount: string;
  defaultAuthorName: string;
  preferredMode: StyleMode;
  githubRepoFullName: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface LocalDatabaseSchema {
  accounts: LocalAccountRecord[];
  stories: Record<string, any[]>;
}

interface SessionEntry {
  accountId: string;
  createdAtMs: number;
}

export const LOCAL_DATA_DIR = getLocalDataDir();
export const LOCAL_IMAGES_DIR = path.resolve(LOCAL_DATA_DIR, 'images');
const LOCAL_DB_PATH = path.resolve(LOCAL_DATA_DIR, 'workbench-db.json');
const LOCAL_SESSIONS_PATH = path.resolve(LOCAL_DATA_DIR, 'sessions.json');

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const localAuthSessions = new Map<string, SessionEntry>();
let sessionsLoaded = false;
let localDbQueue: Promise<any> = Promise.resolve();

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  cookieHeader.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > -1) {
      const k = part.slice(0, idx).trim();
      const rawVal = part.slice(idx + 1).trim();
      try {
        cookies[k] = decodeURIComponent(rawVal);
      } catch {
        cookies[k] = rawVal;
      }
    }
  });
  return cookies;
}

/**
 * Dynamically build cookie options so local http://localhost works without dropping cookies,
 * while HTTPS / cross-site iframe deployments still get Secure + SameSite=None + Partitioned.
 */
export function buildSessionCookieOptions(req: Request, maxAgeMs: number): CookieOptions {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const isHttps = req.secure || forwardedProto === 'https';
  if (isHttps) {
    return {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      partitioned: true,
      maxAge: maxAgeMs,
    };
  }
  return {
    httpOnly: true,
    secure: false,
    sameSite: 'lax',
    maxAge: maxAgeMs,
  };
}

function assertSafeLocalPath(targetPath: string, baseDir: string) {
  const resolvedBase = path.resolve(baseDir) + path.sep;
  if (!path.resolve(targetPath).startsWith(resolvedBase)) {
    throw new Error('Unsafe local storage path');
  }
}

async function ensureSessionsLoaded() {
  if (sessionsLoaded) return;
  sessionsLoaded = true;
  try {
    await fs.promises.mkdir(LOCAL_DATA_DIR, { recursive: true });
    const raw = await fs.promises.readFile(LOCAL_SESSIONS_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Record<string, SessionEntry>;
    const now = Date.now();
    for (const [token, entry] of Object.entries(parsed || {})) {
      if (entry?.accountId && now - (entry.createdAtMs || 0) < SESSION_TTL_MS) {
        localAuthSessions.set(token, entry);
      }
    }
  } catch {
    // No existing session file
  }
}

async function persistSessions() {
  try {
    await fs.promises.mkdir(LOCAL_DATA_DIR, { recursive: true });
    const obj: Record<string, SessionEntry> = {};
    const now = Date.now();
    for (const [k, v] of localAuthSessions.entries()) {
      if (now - v.createdAtMs < SESSION_TTL_MS) {
        obj[k] = v;
      } else {
        localAuthSessions.delete(k);
      }
    }
    const tmpPath = path.resolve(LOCAL_DATA_DIR, `sessions.${process.pid}.tmp`);
    assertSafeLocalPath(tmpPath, LOCAL_DATA_DIR);
    await fs.promises.writeFile(tmpPath, JSON.stringify(obj, null, 2), 'utf-8');
    await fs.promises.rename(tmpPath, LOCAL_SESSIONS_PATH);
  } catch (err) {
    console.warn('Failed to persist local sessions:', err);
  }
}

export async function createLocalSession(accountId: string, req: Request, res: Response): Promise<string> {
  await ensureSessionsLoaded();
  const sessionToken = crypto.randomBytes(24).toString('hex');
  localAuthSessions.set(sessionToken, { accountId, createdAtMs: Date.now() });
  res.cookie('local_sid', sessionToken, buildSessionCookieOptions(req, SESSION_TTL_MS));
  await persistSessions();
  return sessionToken;
}

export async function destroyLocalSession(req: Request, res: Response) {
  await ensureSessionsLoaded();
  const localTokenHeader = (req.headers['x-local-session'] as string) || '';
  if (localTokenHeader) localAuthSessions.delete(localTokenHeader.trim());
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) localAuthSessions.delete(authHeader.slice(7).trim());
  const cookies = parseCookies(req.headers.cookie);
  if (cookies.local_sid) localAuthSessions.delete(cookies.local_sid);

  const opts = buildSessionCookieOptions(req, 0);
  delete opts.maxAge;
  res.clearCookie('local_sid', opts);
  await persistSessions();
}

export async function resolveLocalSession(req: Request): Promise<{ accountId: string | null; viaCookie: boolean }> {
  await ensureSessionsLoaded();
  const localTokenHeader = (req.headers['x-local-session'] as string) || '';
  if (localTokenHeader && localAuthSessions.has(localTokenHeader.trim())) {
    return { accountId: localAuthSessions.get(localTokenHeader.trim())!.accountId, viaCookie: false };
  }
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const tok = authHeader.slice(7).trim();
    if (localAuthSessions.has(tok)) {
      return { accountId: localAuthSessions.get(tok)!.accountId, viaCookie: false };
    }
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies.local_sid && localAuthSessions.has(cookies.local_sid)) {
    return { accountId: localAuthSessions.get(cookies.local_sid)!.accountId, viaCookie: true };
  }
  return { accountId: null, viaCookie: false };
}

export function assertCsrfIfCookieAuth(req: Request, viaCookie: boolean): boolean {
  if (!viaCookie) return true;
  return req.headers['x-requested-with'] === 'XMLHttpRequest';
}

export async function readLocalDb(): Promise<LocalDatabaseSchema> {
  assertSafeLocalPath(LOCAL_DB_PATH, LOCAL_DATA_DIR);
  await fs.promises.mkdir(LOCAL_DATA_DIR, { recursive: true });
  try {
    const raw = await fs.promises.readFile(LOCAL_DB_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    return {
      accounts: Array.isArray(parsed?.accounts) ? parsed.accounts : [],
      stories: parsed?.stories && typeof parsed.stories === 'object' ? parsed.stories : {},
    };
  } catch (err: any) {
    if (err?.code === 'ENOENT') {
      const initial: LocalDatabaseSchema = { accounts: [], stories: {} };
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

export function hashLocalPassword(password: string, existingSalt?: string) {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

export function verifyLocalPassword(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

export function toPublicLocalAccount(acc: LocalAccountRecord) {
  return {
    uid: acc.id,
    username: acc.username,
    displayName: acc.displayName,
    defaultWeChatAccount: acc.defaultWeChatAccount,
    defaultAuthorName: acc.defaultAuthorName,
    preferredMode: acc.preferredMode,
    githubRepoFullName: acc.githubRepoFullName,
    createdAtMs: acc.createdAtMs,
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
