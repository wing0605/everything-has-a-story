import fs from 'fs';
import path from 'path';

/**
 * Runtime path resolution across all 4 deployment modes:
 * 1. Local dev (`tsx server.ts`)
 * 2. Docker / Node production (`dist-server/server.cjs` or `tsx server.ts`)
 * 3. Portable single-file Windows `.exe` (`@yao-pkg/pkg`)
 * 4. Electron desktop `.exe` (`electron/main.cjs`)
 */

export function isPkgRuntime(): boolean {
  return Boolean((process as any).pkg);
}

export function isElectronRuntime(): boolean {
  return Boolean(
    (process.versions as any)?.electron ||
      process.env.ELECTRON_RUN_AS_NODE ||
      process.env.APP_DESKTOP_MODE === 'electron'
  );
}

export function isPackagedExecutable(): boolean {
  return isPkgRuntime() || isElectronRuntime();
}

/**
 * Base directory where writable user files (`.env`, `.local-data/`) are stored.
 * - Electron: uses `APP_DATA_ROOT` (set to portable exe folder or Electron userData)
 * - Portable pkg `.exe`: uses the directory containing the `.exe` itself (`path.dirname(process.execPath)`)
 * - Dev / Docker: uses `process.cwd()`
 */
export function getWritableRootDir(): string {
  const override = (process.env.APP_DATA_ROOT || '').trim();
  if (override) {
    return path.resolve(override);
  }
  if (isPkgRuntime()) {
    return path.dirname(process.execPath);
  }
  return path.resolve(process.cwd());
}

/**
 * Directory for persistent JSON database, sessions, offloaded images, and git-sync repo.
 */
export function getLocalDataDir(): string {
  const override = (process.env.APP_DATA_DIR || '').trim();
  if (override) {
    return path.resolve(override);
  }
  return path.resolve(getWritableRootDir(), '.local-data');
}

/**
 * Path to the writable `.env` file used for API keys & WeChat AppID/AppSecret.
 */
export function getEnvFilePath(): string {
  const override = (process.env.APP_ENV_FILE || '').trim();
  if (override) {
    return path.resolve(override);
  }
  return path.resolve(getWritableRootDir(), '.env');
}

/**
 * Read-only application bundle root (where `dist/` and `src/assets/` live).
 * In pkg `.exe`, this resolves inside the read-only snapshot filesystem.
 */
export function getBundleRootDir(): string {
  const override = (process.env.APP_BUNDLE_ROOT || '').trim();
  if (override) {
    return path.resolve(override);
  }

  const candidates: string[] = [];
  if (typeof __dirname !== 'undefined') {
    candidates.push(path.resolve(__dirname, '..'));
    candidates.push(path.resolve(__dirname));
  }
  if (isPkgRuntime()) {
    candidates.push(path.dirname(process.execPath));
  }
  candidates.push(path.resolve(process.cwd()));

  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'dist', 'index.html'))) {
      return dir;
    }
  }
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'package.json'))) {
      return dir;
    }
  }
  return path.resolve(process.cwd());
}

/**
 * Directory containing the built Vite frontend (`index.html` + `assets/`).
 */
export function getDistDir(): string {
  const override = (process.env.APP_DIST_DIR || '').trim();
  if (override) {
    return path.resolve(override);
  }
  return path.resolve(getBundleRootDir(), 'dist');
}

/**
 * Directory containing bundled static assets (`src/assets/`).
 */
export function getBundledAssetsDir(): string {
  const override = (process.env.APP_ASSETS_DIR || '').trim();
  if (override) {
    return path.resolve(override);
  }
  return path.resolve(getBundleRootDir(), 'src', 'assets');
}
