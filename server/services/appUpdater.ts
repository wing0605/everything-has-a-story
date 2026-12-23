import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import JSZip from 'jszip';
import type { Express, Request, Response } from 'express';
import {
  getBundleRootDir,
  getEnvFilePath,
  getLocalDataDir,
  isElectronRuntime,
  isPackagedExecutable,
} from './runtimePaths.js';
import { readLocalEnvVar, upsertLocalEnvVars } from './envFile.js';
import { appFetch, formatFetchErrorDetail } from './httpFetch.js';

export const REPO_SLUG_REGEX = /^[a-zA-Z0-9_.-]{1,100}\/[a-zA-Z0-9_.-]{1,100}$/;

const ALLOWED_DOWNLOAD_HOSTS = new Set([
  'github.com',
  'api.github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);

const MAX_HOT_BUNDLE_BYTES = 50 * 1024 * 1024; // 50MB
const MAX_INSTALLER_BYTES = 300 * 1024 * 1024; // 300MB
const MAX_EXTRACTED_TOTAL_BYTES = 120 * 1024 * 1024; // 120MB
const MAX_EXTRACTED_FILES = 600;
const ALLOWED_HOT_ENTRY_PREFIXES = ['dist/', 'dist-server/server.cjs', 'version.json'];

export interface ReleaseAssetInfo {
  name: string;
  size: number;
  downloadUrl: string;
  apiUrl: string;
  kind: 'hot_bundle' | 'installer' | 'portable' | 'checksum' | 'other';
}

export interface UpdateCheckResult {
  currentVersion: string;
  shellVersion: string;
  isHotUpdated: boolean;
  runtime: 'electron-installer' | 'electron-portable' | 'node-server';
  repo: string;
  hasUpdate: boolean;
  latestVersion: string;
  releaseTag: string;
  releaseName: string;
  releaseNotes: string;
  publishedAt: string;
  releaseUrl: string;
  hotBundleAsset: ReleaseAssetInfo | null;
  installerAsset: ReleaseAssetInfo | null;
  portableAsset: ReleaseAssetInfo | null;
  checksumAsset: ReleaseAssetInfo | null;
  checkedAtMs: number;
}

export interface UpdateTaskStatus {
  state: 'idle' | 'downloading' | 'verifying' | 'extracting' | 'ready_restart' | 'ready_installer' | 'error';
  mode: 'hot_bundle' | 'installer' | null;
  targetVersion: string;
  progressPercent: number;
  downloadedBytes: number;
  totalBytes: number;
  message: string;
  error?: string;
  downloadedFilePath?: string;
  checksumVerified?: boolean;
}

let currentTaskStatus: UpdateTaskStatus = {
  state: 'idle',
  mode: null,
  targetVersion: '',
  progressPercent: 0,
  downloadedBytes: 0,
  totalBytes: 0,
  message: '',
};

let lastCheckCache: UpdateCheckResult | null = null;
let restartCallback: (() => void) | null = null;
let quitCallback: (() => void) | null = null;

export function registerDesktopRestartHandler(cb: () => void): void {
  restartCallback = cb;
}

export function registerDesktopQuitHandler(cb: () => void): void {
  quitCallback = cb;
}

export function normalizeSemver(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^v/i, '')
    .split('-')[0];
  const parts = cleaned.split('.').map((p) => Number.parseInt(p, 10));
  if (parts.length === 0 || parts.some((n) => !Number.isFinite(n) || n < 0)) {
    return '0.0.0';
  }
  while (parts.length < 3) parts.push(0);
  return `${parts[0]}.${parts[1]}.${parts[2]}`;
}

/**
 * Returns 1 if a > b, -1 if a < b, 0 if equal.
 */
export function compareSemver(a: string, b: string): number {
  const pa = normalizeSemver(a).split('.').map(Number);
  const pb = normalizeSemver(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

export function parseGitHubRepoSlug(raw: string): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  if (REPO_SLUG_REGEX.test(trimmed)) return trimmed;

  // Accept https://github.com/owner/repo(.git) or git@github.com:owner/repo(.git)
  const httpsMatch = /^https?:\/\/github\.com\/([^/\s]+)\/([^/\s#?]+)/i.exec(trimmed);
  if (httpsMatch) {
    const slug = `${httpsMatch[1]}/${httpsMatch[2].replace(/\.git$/i, '')}`;
    return REPO_SLUG_REGEX.test(slug) ? slug : null;
  }
  const sshMatch = /^git@github\.com:([^/\s]+)\/([^/\s]+)/i.exec(trimmed);
  if (sshMatch) {
    const slug = `${sshMatch[1]}/${sshMatch[2].replace(/\.git$/i, '')}`;
    return REPO_SLUG_REGEX.test(slug) ? slug : null;
  }
  return null;
}

export function assertSafeUpdateDownloadUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('更新包下载地址格式无效');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('出于安全限制，在线更新仅允许使用 HTTPS 加密下载');
  }
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_DOWNLOAD_HOSTS.has(host)) {
    throw new Error(`出于安全限制，不支持从非 GitHub 官方域下载更新包（${host}）`);
  }
  return parsed.toString();
}

export function parseSha256Sums(text: string): Record<string, string> {
  const map: Record<string, string> = {};
  for (const line of String(text || '').split(/\r?\n/)) {
    const match = /^\s*([a-fA-F0-9]{64})\s+\*?(.+?)\s*$/.exec(line);
    if (match) {
      const hash = match[1].toLowerCase();
      const fileName = path.basename(match[2].trim());
      if (fileName) {
        map[fileName] = hash;
      }
    }
  }
  return map;
}

export function classifyReleaseAsset(name: string): ReleaseAssetInfo['kind'] {
  const lower = String(name || '').toLowerCase();
  if (lower === 'sha256sums.txt' || lower.endsWith('.sha256') || lower.includes('sha256')) {
    return 'checksum';
  }
  if (lower.endsWith('.zip') && (lower.includes('update') || lower.includes('热更新'))) {
    return 'hot_bundle';
  }
  if (lower.endsWith('.exe') && (lower.includes('portable') || lower.includes('便携'))) {
    return 'portable';
  }
  if (lower.endsWith('.exe')) {
    return 'installer';
  }
  return 'other';
}

export function getRuntimeKind(): UpdateCheckResult['runtime'] {
  if (isElectronRuntime()) {
    return process.env.PORTABLE_EXECUTABLE_DIR ? 'electron-portable' : 'electron-installer';
  }
  return 'node-server';
}

export function getCurrentAppVersionInfo(): {
  currentVersion: string;
  shellVersion: string;
  isHotUpdated: boolean;
} {
  const shellVersion = normalizeSemver(
    process.env.APP_SHELL_VERSION || readPackageVersionFallback()
  );
  const activeHotVersion = (process.env.APP_HOT_UPDATE_VERSION || '').trim();
  if (activeHotVersion) {
    return {
      currentVersion: normalizeSemver(activeHotVersion),
      shellVersion,
      isHotUpdated: true,
    };
  }
  // Check version.json inside bundle root if present
  try {
    const versionJsonPath = path.join(getBundleRootDir(), 'version.json');
    if (fs.existsSync(versionJsonPath)) {
      const parsed = JSON.parse(fs.readFileSync(versionJsonPath, 'utf-8'));
      if (parsed?.version) {
        return {
          currentVersion: normalizeSemver(parsed.version),
          shellVersion,
          isHotUpdated: false,
        };
      }
    }
  } catch {
    // ignore
  }
  return {
    currentVersion: shellVersion,
    shellVersion,
    isHotUpdated: false,
  };
}

function readPackageVersionFallback(): string {
  const candidates = [
    path.join(getBundleRootDir(), 'package.json'),
    path.resolve(process.cwd(), 'package.json'),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        const pkg = JSON.parse(fs.readFileSync(p, 'utf-8'));
        if (pkg?.version && pkg.version !== '0.0.0') {
          return String(pkg.version);
        }
      }
    } catch {
      // ignore
    }
  }
  return '1.0.0';
}

export function getConfiguredUpdateRepo(envFilePath: string = getEnvFilePath()): string {
  const configured = readLocalEnvVar('UPDATE_GITHUB_REPO', envFilePath);
  const parsed = parseGitHubRepoSlug(configured);
  if (parsed) return parsed;

  // Fallback 1: repo embedded in version.json by GitHub Actions CI build
  for (const candidate of [
    path.join(getBundleRootDir(), 'version.json'),
    path.resolve(process.cwd(), 'version.json'),
  ]) {
    try {
      if (fs.existsSync(candidate)) {
        const meta = JSON.parse(fs.readFileSync(candidate, 'utf-8'));
        const embedded = parseGitHubRepoSlug(meta?.repo || '');
        if (embedded) return embedded;
      }
    } catch {
      // ignore
    }
  }

  // Fallback 2: inspect local git-sync config or repo remote URL if already bound
  try {
    const gitMetaPath = path.join(getLocalDataDir(), 'git-sync-config.json');
    if (fs.existsSync(gitMetaPath)) {
      const meta = JSON.parse(fs.readFileSync(gitMetaPath, 'utf-8'));
      const inferred = parseGitHubRepoSlug(meta?.remoteUrl || '');
      if (inferred) return inferred;
    }
    const gitConfigPath = path.join(getLocalDataDir(), 'git-sync-repo', '.git', 'config');
    if (fs.existsSync(gitConfigPath)) {
      const raw = fs.readFileSync(gitConfigPath, 'utf-8');
      const m = /url\s*=\s*(.+)/i.exec(raw);
      if (m) {
        const inferred = parseGitHubRepoSlug(m[1].trim());
        if (inferred) return inferred;
      }
    }
  } catch {
    // ignore
  }

  return '';
}

export async function saveUpdateRepoConfig(
  repoInput: string,
  envFilePath: string = getEnvFilePath()
): Promise<string> {
  const trimmed = String(repoInput || '').trim();
  if (!trimmed) {
    await upsertLocalEnvVars({ UPDATE_GITHUB_REPO: null }, envFilePath);
    lastCheckCache = null;
    return '';
  }
  const slug = parseGitHubRepoSlug(trimmed);
  if (!slug) {
    throw new Error('仓库格式无效，请填写类似 owner/repo 或完整的 GitHub 仓库地址');
  }
  await upsertLocalEnvVars({ UPDATE_GITHUB_REPO: slug }, envFilePath);
  lastCheckCache = null;
  return slug;
}

function buildGitHubHeaders(accept = 'application/vnd.github+json'): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: accept,
    'User-Agent': 'EverythingHasAStory-Desktop-Updater/1.0',
  };
  const token = readLocalEnvVar('GIT_SYNC_TOKEN');
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function checkForUpdates(repoOverride?: string): Promise<UpdateCheckResult> {
  const repo = repoOverride
    ? parseGitHubRepoSlug(repoOverride)
    : getConfiguredUpdateRepo();

  if (!repo) {
    throw new Error('尚未配置更新源仓库（例如 yourname/everything-has-a-story），请在上方填写并保存后再检查更新。');
  }

  const versionInfo = getCurrentAppVersionInfo();
  const apiUrl = `https://api.github.com/repos/${repo}/releases/latest`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);

  try {
    const res = await appFetch(apiUrl, {
      headers: buildGitHubHeaders(),
      signal: controller.signal,
    });

    if (res.status === 404) {
      throw new Error(
        `未在仓库 ${repo} 找到已发布的 GitHub Release。请先在 GitHub 推送 v 开头标签（如 v1.1.0）或在 Actions 中勾选发布 Release；若是私有仓库，请先在「Git 同步」保存临时 Token。`
      );
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        `访问 GitHub Releases 受限 (HTTP ${res.status})。若是私有仓库或触发限流，请在「Git 同步」填写 GitHub Token 后重试。`
      );
    }
    if (!res.ok) {
      throw new Error(`检查更新失败 (HTTP ${res.status})`);
    }

    const data: any = await res.json();
    const releaseTag = String(data?.tag_name || '').trim();
    const latestVersion = normalizeSemver(releaseTag || data?.name || '0.0.0');
    const rawAssets: any[] = Array.isArray(data?.assets) ? data.assets : [];

    const assets: ReleaseAssetInfo[] = rawAssets
      .filter((a) => a && typeof a.name === 'string' && typeof a.browser_download_url === 'string')
      .map((a) => ({
        name: a.name,
        size: Number(a.size) || 0,
        downloadUrl: String(a.browser_download_url),
        apiUrl: String(a.url || ''),
        kind: classifyReleaseAsset(a.name),
      }));

    const hotBundleAsset = assets.find((a) => a.kind === 'hot_bundle') || null;
    const installerAsset = assets.find((a) => a.kind === 'installer') || null;
    const portableAsset = assets.find((a) => a.kind === 'portable') || null;
    const checksumAsset = assets.find((a) => a.kind === 'checksum') || null;

    const result: UpdateCheckResult = {
      ...versionInfo,
      runtime: getRuntimeKind(),
      repo,
      hasUpdate: compareSemver(latestVersion, versionInfo.currentVersion) > 0,
      latestVersion,
      releaseTag: releaseTag || `v${latestVersion}`,
      releaseName: String(data?.name || releaseTag || `v${latestVersion}`),
      releaseNotes: String(data?.body || '').trim(),
      publishedAt: String(data?.published_at || ''),
      releaseUrl: String(data?.html_url || `https://github.com/${repo}/releases`),
      hotBundleAsset,
      installerAsset,
      portableAsset,
      checksumAsset,
      checkedAtMs: Date.now(),
    };

    lastCheckCache = result;
    return result;
  } finally {
    clearTimeout(timer);
  }
}

async function renameWithWindowsRetry(
  src: string,
  dest: string,
  maxAttempts = 6
): Promise<void> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await fs.promises.rename(src, dest);
      return;
    } catch (err: any) {
      lastErr = err;
      const code = String(err?.code || '');
      if (attempt < maxAttempts && (code === 'EPERM' || code === 'EBUSY' || code === 'EACCES')) {
        await new Promise((resolve) => setTimeout(resolve, 120 * attempt));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

async function fetchWithSafeRedirects(
  initialUrl: string,
  headers: Record<string, string>,
  maxRedirects = 5,
  signal?: AbortSignal
): Promise<globalThis.Response> {
  let currentUrl = assertSafeUpdateDownloadUrl(initialUrl);
  for (let hop = 0; hop <= maxRedirects; hop++) {
    // Only send GitHub Authorization header to api.github.com / github.com, never to third-party S3 redirect targets
    const parsed = new URL(currentUrl);
    const hopHeaders = { ...headers };
    if (parsed.hostname !== 'api.github.com' && parsed.hostname !== 'github.com') {
      delete hopHeaders.Authorization;
    }

    const hopSignal = signal || AbortSignal.timeout(30_000);

    // When no Authorization header is sent, use native `redirect: 'follow'` (Chromium net.fetch)
    // directly for maximum reliability across Windows proxies/CDNs, then verify final URL host.
    if (!hopHeaders.Authorization) {
      const followed = await appFetch(currentUrl, {
        headers: hopHeaders,
        redirect: 'follow',
        signal: hopSignal,
      });
      if (followed.url) {
        assertSafeUpdateDownloadUrl(followed.url);
      }
      if (!followed.ok) {
        const err: any = new Error(`下载更新文件失败 (HTTP ${followed.status})`);
        err.httpStatus = followed.status;
        throw err;
      }
      return followed;
    }

    // Authenticated hop (private repo API endpoint): stop at 3xx so Authorization is stripped before S3
    const res = await appFetch(currentUrl, {
      headers: hopHeaders,
      redirect: 'manual',
      signal: hopSignal,
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        throw new Error('更新下载重定向缺少目标地址');
      }
      currentUrl = assertSafeUpdateDownloadUrl(new URL(location, currentUrl).toString());
      continue;
    }

    if (!res.ok) {
      const err: any = new Error(`下载更新文件失败 (HTTP ${res.status})`);
      err.httpStatus = res.status;
      throw err;
    }
    return res;
  }
  throw new Error('更新下载重定向次数过多');
}

async function fetchReleaseAssetResponse(
  asset: ReleaseAssetInfo,
  publicAccept: string,
  signal?: AbortSignal
): Promise<globalThis.Response> {
  const publicHeaders: Record<string, string> = {
    Accept: publicAccept,
    'User-Agent': 'everything-has-a-story-updater',
  };
  const hasToken = Boolean(readLocalEnvVar('GIT_SYNC_TOKEN'));

  try {
    return await fetchWithSafeRedirects(asset.downloadUrl, publicHeaders, 5, signal);
  } catch (err: any) {
    const status = Number(err?.httpStatus || 0);
    // Only fall back to authenticated GitHub API asset endpoint for private repos (401/403/404)
    if (hasToken && asset.apiUrl && (status === 401 || status === 403 || status === 404)) {
      return await fetchWithSafeRedirects(
        asset.apiUrl,
        buildGitHubHeaders('application/octet-stream'),
        5,
        signal
      );
    }
    throw err;
  }
}

async function downloadFileWithProgress(
  asset: ReleaseAssetInfo,
  destPath: string,
  maxBytes: number
): Promise<{ sha256: string; totalBytes: number }> {
  const downloadController = new AbortController();
  let stallTimer: ReturnType<typeof setTimeout> | null = null;
  const resetStallTimer = (ms: number) => {
    if (stallTimer) clearTimeout(stallTimer);
    stallTimer = setTimeout(() => {
      downloadController.abort();
    }, ms);
  };
  resetStallTimer(30_000);

  let res: globalThis.Response;
  try {
    res = await fetchReleaseAssetResponse(asset, '*/*', downloadController.signal);
  } catch (err) {
    if (stallTimer) clearTimeout(stallTimer);
    if (downloadController.signal.aborted) {
      throw new Error('连接 GitHub 下载服务器超时（30秒），请检查网络或代理后重试');
    }
    throw err;
  }
  const contentLength = Number(res.headers.get('content-length')) || asset.size || 0;
  if (contentLength > maxBytes) {
    if (stallTimer) clearTimeout(stallTimer);
    throw new Error(`更新文件体积超出安全上限 (${Math.round(maxBytes / 1024 / 1024)}MB)`);
  }

  await fs.promises.mkdir(path.dirname(destPath), { recursive: true });
  const tmpPath = `${destPath}.${crypto.randomBytes(4).toString('hex')}.part`;
  const writer = fs.createWriteStream(tmpPath);
  const hash = crypto.createHash('sha256');
  let downloaded = 0;

  try {
    resetStallTimer(45_000);
    const reader = res.body?.getReader();
    if (!reader) {
      const arr = Buffer.from(await res.arrayBuffer());
      if (arr.length > maxBytes) {
        throw new Error('更新文件体积超出安全上限');
      }
      hash.update(arr);
      await fs.promises.writeFile(tmpPath, arr);
      downloaded = arr.length;
    } else {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        resetStallTimer(45_000);
        downloaded += value.byteLength;
        if (downloaded > maxBytes) {
          throw new Error('更新文件体积超出安全上限，已中止下载');
        }
        hash.update(value);
        if (!writer.write(value)) {
          await new Promise<void>((resolve) => writer.once('drain', resolve));
        }
        currentTaskStatus = {
          ...currentTaskStatus,
          downloadedBytes: downloaded,
          totalBytes: contentLength || downloaded,
          progressPercent: contentLength
            ? Math.min(99, Math.round((downloaded / contentLength) * 100))
            : 50,
        };
      }
    }

    if (stallTimer) clearTimeout(stallTimer);
    await new Promise<void>((resolve, reject) => {
      writer.end((err?: Error | null) => (err ? reject(err) : resolve()));
    });
    await renameWithWindowsRetry(tmpPath, destPath);
    return { sha256: hash.digest('hex'), totalBytes: downloaded };
  } catch (err) {
    if (stallTimer) clearTimeout(stallTimer);
    writer.destroy();
    await fs.promises.rm(tmpPath, { force: true }).catch(() => undefined);
    if (downloadController.signal.aborted) {
      throw new Error('更新包下载长时间无响应（超过 45 秒），请检查网络或代理后重试');
    }
    throw err;
  }
}

async function fetchExpectedSha256(
  checksumAsset: ReleaseAssetInfo | null,
  targetFileName: string
): Promise<string | null> {
  if (!checksumAsset) return null;
  try {
    const res = await fetchReleaseAssetResponse(checksumAsset, 'text/plain');
    const text = await res.text();
    const map = parseSha256Sums(text);
    return map[path.basename(targetFileName)] || null;
  } catch {
    return null;
  }
}

function isAllowedHotBundleEntry(entryPath: string): boolean {
  const normalized = entryPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('..') || normalized.includes('\0')) {
    return false;
  }
  return ALLOWED_HOT_ENTRY_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(prefix)
  );
}

/**
 * Safely extracts and validates a hot-update ZIP bundle into `<hotUpdateRoot>/versions/<ver>`
 * and writes `<hotUpdateRoot>/active.json` atomically.
 */
export async function extractAndActivateHotBundle(
  zipBuffer: Buffer | Uint8Array,
  expectedVersion: string,
  hotUpdateRoot: string = path.resolve(getLocalDataDir(), 'hot-update')
): Promise<{ version: string; targetDir: string; fileCount: number }> {
  const cleanVersion = normalizeSemver(expectedVersion);
  if (cleanVersion === '0.0.0') {
    throw new Error('热更新版本号无效');
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(zipBuffer);
  } catch {
    throw new Error('更新压缩包已损坏，无法解压');
  }

  const entries = Object.values(zip.files).filter((f) => !f.dir);
  if (entries.length === 0 || entries.length > MAX_EXTRACTED_FILES) {
    throw new Error(`热更新包文件数量异常（${entries.length} 个），已安全中止`);
  }

  const stagingDir = path.resolve(
    hotUpdateRoot,
    `staging-${cleanVersion}-${crypto.randomBytes(4).toString('hex')}`
  );
  const versionsDir = path.resolve(hotUpdateRoot, 'versions');
  const finalDir = path.resolve(versionsDir, cleanVersion);

  await fs.promises.mkdir(stagingDir, { recursive: true });
  let totalUncompressed = 0;

  try {
    for (const entry of entries) {
      const rel = entry.name.replace(/\\/g, '/').replace(/^\/+/, '');
      if (!isAllowedHotBundleEntry(rel)) {
        throw new Error(`热更新包包含未授权路径（${rel}），已安全拦截`);
      }

      const outPath = path.resolve(stagingDir, rel);
      if (!outPath.startsWith(stagingDir + path.sep)) {
        throw new Error(`检测到路径穿越风险（${rel}），已安全拦截`);
      }

      const content = await entry.async('nodebuffer');
      totalUncompressed += content.byteLength;
      if (totalUncompressed > MAX_EXTRACTED_TOTAL_BYTES) {
        throw new Error('热更新包解压后体积超限，已安全中止');
      }

      await fs.promises.mkdir(path.dirname(outPath), { recursive: true });
      await fs.promises.writeFile(outPath, content);
    }

    // Verify required entrypoint files exist before activating
    const requiredIndex = path.join(stagingDir, 'dist', 'index.html');
    const requiredServer = path.join(stagingDir, 'dist-server', 'server.cjs');
    if (!fs.existsSync(requiredIndex) || !fs.existsSync(requiredServer)) {
      throw new Error('热更新包不完整（缺少 dist/index.html 或 dist-server/server.cjs）');
    }

    // Preserve embedded repo metadata from bundle's version.json (or active config) when writing version.json
    let existingRepo = '';
    const extractedVersionPath = path.join(stagingDir, 'version.json');
    try {
      if (fs.existsSync(extractedVersionPath)) {
        const extractedMeta = JSON.parse(fs.readFileSync(extractedVersionPath, 'utf-8'));
        existingRepo = parseGitHubRepoSlug(extractedMeta?.repo || '') || '';
      }
    } catch {
      // ignore
    }
    if (!existingRepo) {
      existingRepo = getConfiguredUpdateRepo();
    }
    await fs.promises.writeFile(
      extractedVersionPath,
      JSON.stringify(
        {
          version: cleanVersion,
          ...(existingRepo ? { repo: existingRepo } : {}),
          installedAt: new Date().toISOString(),
        },
        null,
        2
      ),
      'utf-8'
    );

    await fs.promises.mkdir(versionsDir, { recursive: true });
    await fs.promises.rm(finalDir, { recursive: true, force: true });
    await renameWithWindowsRetry(stagingDir, finalDir);

    // Atomically write active.json pointer for electron/main.cjs
    const activePointerPath = path.resolve(hotUpdateRoot, 'active.json');
    const tmpPointer = `${activePointerPath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    await fs.promises.writeFile(
      tmpPointer,
      JSON.stringify(
        {
          version: cleanVersion,
          dir: finalDir,
          updatedAt: new Date().toISOString(),
        },
        null,
        2
      ),
      'utf-8'
    );
    await renameWithWindowsRetry(tmpPointer, activePointerPath);

    // Clean up older version folders (keep latest 2 for safety)
    try {
      const dirs = await fs.promises.readdir(versionsDir);
      const sorted = dirs.sort((a, b) => compareSemver(b, a));
      for (const oldVer of sorted.slice(2)) {
        if (oldVer !== cleanVersion) {
          await fs.promises.rm(path.join(versionsDir, oldVer), { recursive: true, force: true });
        }
      }
    } catch {
      // non-fatal cleanup
    }

    return { version: cleanVersion, targetDir: finalDir, fileCount: entries.length };
  } catch (err) {
    await fs.promises.rm(stagingDir, { recursive: true, force: true }).catch(() => undefined);
    throw err;
  }
}

export async function startOnlineUpdate(
  mode: 'hot_bundle' | 'installer' = 'hot_bundle'
): Promise<UpdateTaskStatus> {
  if (
    currentTaskStatus.state === 'downloading' ||
    currentTaskStatus.state === 'verifying' ||
    currentTaskStatus.state === 'extracting'
  ) {
    return currentTaskStatus;
  }

  const check = lastCheckCache || (await checkForUpdates());
  const runtime = getRuntimeKind();
  const asset =
    mode === 'hot_bundle'
      ? check.hotBundleAsset
      : runtime === 'electron-portable'
      ? check.portableAsset || check.installerAsset
      : check.installerAsset || check.portableAsset;

  if (!asset) {
    throw new Error(
      mode === 'hot_bundle'
        ? '当前 GitHub Release 未附带在线热更新包 (.zip)，请点击「下载完整安装包」或使用新版工作流重新发布 Release。'
        : '当前 GitHub Release 未找到 Windows .exe 安装包文件。'
    );
  }

  currentTaskStatus = {
    state: 'downloading',
    mode,
    targetVersion: check.latestVersion,
    progressPercent: 1,
    downloadedBytes: 0,
    totalBytes: asset.size,
    message: `正在从 GitHub 下载 ${asset.name}...`,
  };

  // Run download asynchronously so frontend can poll live progress smoothly
  void (async () => {
    const updatesDir = path.resolve(getLocalDataDir(), 'updates');
    const safeFileName = path.basename(asset.name).replace(/[^a-zA-Z0-9._\-\u4e00-\u9fa5]/g, '_');
    const destPath = path.resolve(updatesDir, safeFileName);
    if (!destPath.startsWith(updatesDir + path.sep)) {
      currentTaskStatus = {
        ...currentTaskStatus,
        state: 'error',
        error: '目标更新文件名不合法',
        message: '更新失败',
      };
      return;
    }

    try {
      const maxBytes = mode === 'hot_bundle' ? MAX_HOT_BUNDLE_BYTES : MAX_INSTALLER_BYTES;
      const { sha256, totalBytes } = await downloadFileWithProgress(asset, destPath, maxBytes);

      currentTaskStatus = {
        ...currentTaskStatus,
        state: 'verifying',
        progressPercent: 100,
        downloadedBytes: totalBytes,
        totalBytes,
        message: '正在校验更新包完整性 (SHA-256)...',
      };

      const expectedHash = await fetchExpectedSha256(check.checksumAsset, asset.name);
      let checksumVerified = false;
      if (expectedHash) {
        if (expectedHash.toLowerCase() !== sha256.toLowerCase()) {
          await fs.promises.rm(destPath, { force: true }).catch(() => undefined);
          throw new Error('SHA-256 完整性校验失败，下载文件可能已损坏或被篡改，已自动删除。');
        }
        checksumVerified = true;
      }

      if (mode === 'hot_bundle') {
        currentTaskStatus = {
          ...currentTaskStatus,
          state: 'extracting',
          message: '正在安装热更新包到本机（保留所有配置与草稿）...',
          checksumVerified,
        };
        const zipBuf = await fs.promises.readFile(destPath);
        await extractAndActivateHotBundle(zipBuf, check.latestVersion);
        await fs.promises.rm(destPath, { force: true }).catch(() => undefined);

        currentTaskStatus = {
          state: 'ready_restart',
          mode: 'hot_bundle',
          targetVersion: check.latestVersion,
          progressPercent: 100,
          downloadedBytes: totalBytes,
          totalBytes,
          checksumVerified,
          message: `v${check.latestVersion} 热更新已就绪！点击「立即重启生效」即可完成升级，无需卸载重装。`,
        };
      } else {
        currentTaskStatus = {
          state: 'ready_installer',
          mode: 'installer',
          targetVersion: check.latestVersion,
          progressPercent: 100,
          downloadedBytes: totalBytes,
          totalBytes,
          checksumVerified,
          downloadedFilePath: destPath,
          message: `已下载最新安装包（${safeFileName}），点击下方按钮即可直接覆盖升级。`,
        };
      }
    } catch (err: any) {
      currentTaskStatus = {
        ...currentTaskStatus,
        state: 'error',
        error: formatFetchErrorDetail(err) || '在线更新下载失败',
        message: '更新失败',
      };
    }
  })();

  return currentTaskStatus;
}

export function registerUpdaterRoutes(app: Express): void {
  // 1. Local version & updater config info
  app.get('/api/updater/info', (_req: Request, res: Response) => {
    const versionInfo = getCurrentAppVersionInfo();
    const repo = getConfiguredUpdateRepo();
    res.json({
      success: true,
      ...versionInfo,
      runtime: getRuntimeKind(),
      isPackaged: isPackagedExecutable(),
      canHotRestart: Boolean(restartCallback),
      repo,
      hasGitHubToken: Boolean(readLocalEnvVar('GIT_SYNC_TOKEN')),
      task: currentTaskStatus,
      lastCheck: lastCheckCache,
    });
  });

  // 2. Save GitHub repository slug for online updates into local .env
  app.post('/api/updater/config', async (req: Request, res: Response) => {
    const { repo } = (req.body || {}) as { repo?: string };
    try {
      const saved = await saveUpdateRepoConfig(repo || '');
      return res.json({
        success: true,
        repo: saved,
        message: saved ? `更新源仓库已设置为 ${saved}` : '已清除自定义更新源仓库',
      });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: err?.message || '保存更新源配置失败',
      });
    }
  });

  // 3. Check GitHub Releases for latest version
  app.post('/api/updater/check', async (req: Request, res: Response) => {
    const { repo } = (req.body || {}) as { repo?: string };
    try {
      if (repo && repo.trim()) {
        await saveUpdateRepoConfig(repo);
      }
      const result = await checkForUpdates();
      return res.json({ success: true, ...result });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: formatFetchErrorDetail(err) || '检查更新失败',
      });
    }
  });

  // 4. Start downloading hot-update bundle or full installer
  app.post('/api/updater/download', async (req: Request, res: Response) => {
    const { mode = 'hot_bundle' } = (req.body || {}) as { mode?: 'hot_bundle' | 'installer' };
    const safeMode = mode === 'installer' ? 'installer' : 'hot_bundle';
    try {
      const status = await startOnlineUpdate(safeMode);
      return res.json({ success: true, task: status });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: err?.message || '启动在线更新失败',
      });
    }
  });

  // 5. Poll live download/extraction progress
  app.get('/api/updater/progress', (_req: Request, res: Response) => {
    res.json({ success: true, task: currentTaskStatus });
  });

  // 6. Apply & restart Electron app (for hot update) OR launch downloaded .exe installer safely
  app.post('/api/updater/apply', (_req: Request, res: Response) => {
    if (currentTaskStatus.state === 'ready_restart') {
      if (restartCallback) {
        res.json({ success: true, action: 'restarting', message: '正在重启软件以应用新版本...' });
        setTimeout(() => {
          try {
            restartCallback?.();
          } catch {
            // ignore
          }
        }, 350);
        return;
      }
      return res.json({
        success: true,
        action: 'manual_restart_required',
        message: '热更新文件已写入本地，请关闭并重新打开软件即可生效。',
      });
    }

    if (currentTaskStatus.state === 'ready_installer' && currentTaskStatus.downloadedFilePath) {
      const updatesDir = path.resolve(getLocalDataDir(), 'updates');
      const installerPath = path.resolve(currentTaskStatus.downloadedFilePath);
      if (
        !installerPath.startsWith(updatesDir + path.sep) ||
        !installerPath.toLowerCase().endsWith('.exe') ||
        !fs.existsSync(installerPath)
      ) {
        return res.status(400).json({ success: false, error: '未找到已下载的安装包文件' });
      }
      if (process.platform !== 'win32') {
        return res.status(400).json({
          success: false,
          error: `安装包已保存在 ${installerPath}，请在 Windows 环境下双击运行覆盖升级。`,
        });
      }

      try {
        const child = spawn(installerPath, [], {
          detached: true,
          stdio: 'ignore',
          shell: false,
        });
        child.unref();
        res.json({
          success: true,
          action: 'launching_installer',
          message: '正在启动新版安装程序进行覆盖升级（无需卸载，所有配置与草稿自动保留）...',
        });
        if (quitCallback) {
          // Gracefully close server & quit Electron so NSIS can overwrite app files without file locks
          setTimeout(() => {
            try {
              quitCallback?.();
            } catch {
              process.exit(0);
            }
          }, 500);
        } else if (restartCallback) {
          setTimeout(() => {
            process.exit(0);
          }, 500);
        }
        return;
      } catch (err: any) {
        return res.status(500).json({
          success: false,
          error: err?.message || '启动安装程序失败，请手动打开下载目录运行。',
        });
      }
    }

    return res.status(400).json({
      success: false,
      error: '当前没有已下载就绪的更新包，请先检查并下载更新。',
    });
  });
}
