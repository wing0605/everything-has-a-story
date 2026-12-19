import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { getEnvFilePath } from './runtimePaths.js';

const ENV_KEY_PATTERN = /^[A-Z][A-Z0-9_]{1,63}$/;

export function sanitizeEnvValue(raw: string): string {
  return String(raw ?? '')
    .replace(/[\r\n\0]/g, '')
    .trim();
}

export function formatEnvAssignment(key: string, value: string): string {
  const clean = sanitizeEnvValue(value);
  if (!clean) return `${key}=`;
  const needsQuotes = /[\s#"']/.test(clean);
  if (needsQuotes) {
    const escaped = clean.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    return `${key}="${escaped}"`;
  }
  return `${key}=${clean}`;
}

export function maskSecretValue(secret: string): string {
  const clean = sanitizeEnvValue(secret);
  if (!clean) return '';
  if (clean.length <= 8) {
    return `${clean.slice(0, 2)}••••`;
  }
  return `${clean.slice(0, 4)}••••••${clean.slice(-4)}`;
}

/**
 * Reads an environment variable by checking the live local `.env` file first
 * (so changes made via UI or manual edit take effect immediately), then falling back to `process.env`.
 */
export function readLocalEnvVar(key: string, envFilePath: string = getEnvFilePath()): string {
  if (!ENV_KEY_PATTERN.test(key)) return '';
  try {
    if (fs.existsSync(envFilePath)) {
      const parsed = dotenv.parse(fs.readFileSync(envFilePath, 'utf-8'));
      if (Object.prototype.hasOwnProperty.call(parsed, key)) {
        const val = sanitizeEnvValue(parsed[key] || '');
        if (val) return val;
        // Key exists in .env as empty -> treat as explicitly cleared
        return '';
      }
    }
  } catch {
    // Fallback to process.env below
  }
  return sanitizeEnvValue(process.env[key] || '');
}

/**
 * Safely updates or clears specified keys in the local `.env` file while preserving
 * all comments, blank lines, and unrelated environment variables.
 * Also updates `process.env` in memory immediately.
 */
export async function upsertLocalEnvVars(
  updates: Record<string, string | null>,
  envFilePath: string = getEnvFilePath()
): Promise<string> {
  const normalizedUpdates = new Map<string, string | null>();
  for (const [k, v] of Object.entries(updates)) {
    if (!ENV_KEY_PATTERN.test(k)) {
      throw new Error(`无效的环境变量名称: ${k}`);
    }
    normalizedUpdates.set(k, v === null ? null : sanitizeEnvValue(v));
  }

  let existingLines: string[] = [];
  if (fs.existsSync(envFilePath)) {
    const raw = await fs.promises.readFile(envFilePath, 'utf-8');
    existingLines = raw.split(/\r?\n/);
  }

  const seenKeys = new Set<string>();
  const nextLines: string[] = [];

  for (const line of existingLines) {
    const match = line.match(/^\s*([A-Z][A-Z0-9_]{1,63})\s*=/);
    if (match && normalizedUpdates.has(match[1])) {
      const key = match[1];
      seenKeys.add(key);
      const nextVal = normalizedUpdates.get(key);
      if (nextVal == null) {
        // Explicitly remove line when cleared
        continue;
      }
      nextLines.push(formatEnvAssignment(key, nextVal));
    } else {
      nextLines.push(line);
    }
  }

  // Append any new keys that weren't present yet
  const toAppend: string[] = [];
  for (const [key, val] of normalizedUpdates.entries()) {
    if (!seenKeys.has(key) && val !== null) {
      toAppend.push(formatEnvAssignment(key, val));
    }
  }

  if (toAppend.length > 0) {
    if (nextLines.length > 0 && nextLines[nextLines.length - 1].trim() !== '') {
      nextLines.push('');
    }
    nextLines.push(...toAppend);
  }

  const finalContent = nextLines.join('\n').replace(/\n*$/, '\n');
  await fs.promises.mkdir(path.dirname(envFilePath), { recursive: true });
  await fs.promises.writeFile(envFilePath, finalContent, { encoding: 'utf-8', mode: 0o600 });

  // Keep in-memory process.env synced immediately
  for (const [key, val] of normalizedUpdates.entries()) {
    if (val === null || val === '') {
      delete process.env[key];
    } else {
      process.env[key] = val;
    }
  }

  return envFilePath;
}
