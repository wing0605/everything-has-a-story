import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import path from 'path';
import type { Express, Request, Response } from 'express';
import { LOCAL_DATA_DIR, LOCAL_IMAGES_DIR } from './localDb.js';
import { getEnvFilePath } from './runtimePaths.js';
import {
  maskSecretValue,
  readLocalEnvVar,
  sanitizeEnvValue,
  upsertLocalEnvVars,
} from './envFile.js';

const execFileAsync = promisify(execFile);

const GIT_SYNC_DIR = path.resolve(LOCAL_DATA_DIR, 'git-sync-repo');
const GIT_CONFIG_META_PATH = path.resolve(LOCAL_DATA_DIR, 'git-sync-config.json');

interface GitSyncMeta {
  remoteUrl: string;
  branch: string;
  userName?: string;
  userEmail?: string;
}

export interface GitAuthContext {
  remoteUrl?: string;
  token?: string;
  tokenUsername?: string;
}

let cachedGitBin: string | null = null;

function resolveGitBinary(): string {
  if (cachedGitBin) return cachedGitBin;
  const envBin = (process.env.GIT_BIN || '').trim();
  if (envBin && fs.existsSync(envBin)) {
    cachedGitBin = envBin;
    return envBin;
  }

  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files\\Git\\cmd\\git.exe',
          'C:\\Program Files\\Git\\bin\\git.exe',
          'C:\\Program Files (x86)\\Git\\cmd\\git.exe',
        ]
      : [
          '/usr/bin/git',
          '/usr/local/bin/git',
          '/usr/local/git/bin/git',
          '/opt/homebrew/bin/git',
          '/bin/git',
        ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      cachedGitBin = candidate;
      return candidate;
    }
  }
  return 'git';
}

/**
 * Strips any accidentally embedded username/token from an HTTPS remote URL
 * so secrets are never written into `.git/config` or `git-sync-config.json`.
 */
export function stripCredentialsFromGitUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!/^https?:\/\//i.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    parsed.username = '';
    parsed.password = '';
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

export function inferGitTokenUsername(remoteUrl: string, explicitUser?: string): string {
  const cleanUser = sanitizeEnvValue(explicitUser || '');
  if (cleanUser) return cleanUser;
  const lower = (remoteUrl || '').toLowerCase();
  if (lower.includes('github.com')) return 'x-access-token';
  if (lower.includes('gitlab.')) return 'oauth2';
  return 'oauth2';
}

/**
 * Builds scoped per-command Git environment variables (`GIT_CONFIG_COUNT`) to attach
 * temporary HTTPS Basic auth headers strictly to the target remote's origin.
 * Never persists the token to `.git/config` or passes it in visible CLI args.
 */
export function buildGitAuthEnv(auth?: GitAuthContext): {
  envPatch: Record<string, string>;
  secretsToRedact: string[];
} {
  const token = sanitizeEnvValue(auth?.token || '');
  const remoteUrl = (auth?.remoteUrl || '').trim();
  if (!token || !/^https?:\/\//i.test(remoteUrl)) {
    return { envPatch: {}, secretsToRedact: token ? [token] : [] };
  }

  let origin = '';
  try {
    origin = new URL(remoteUrl).origin;
  } catch {
    return { envPatch: {}, secretsToRedact: [token] };
  }

  const username = inferGitTokenUsername(remoteUrl, auth?.tokenUsername);
  const basicB64 = Buffer.from(`${username}:${token}`, 'utf-8').toString('base64');

  return {
    envPatch: {
      GIT_CONFIG_COUNT: '2',
      GIT_CONFIG_KEY_0: 'credential.helper',
      GIT_CONFIG_VALUE_0: '',
      GIT_CONFIG_KEY_1: `http.${origin}/.extraheader`,
      GIT_CONFIG_VALUE_1: `AUTHORIZATION: basic ${basicB64}`,
    },
    secretsToRedact: [token, basicB64],
  };
}

export function redactGitOutput(text: string, secrets: string[]): string {
  let out = String(text || '');
  for (const secret of secrets) {
    if (secret && secret.length >= 4) {
      out = out.split(secret).join('***');
    }
  }
  // Also redact any https://user:pass@ patterns defensively
  out = out.replace(/(https?:\/\/)([^:@\s/]+:[^@\s/]+@)/gi, '$1***@');
  return out;
}

async function runGit(
  args: string[],
  cwd: string = GIT_SYNC_DIR,
  timeoutMs = 30_000,
  auth?: GitAuthContext
): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  const gitBin = resolveGitBinary();
  const basePath = process.env.PATH || '';
  const extraPath =
    process.platform === 'win32'
      ? ''
      : '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin';
  const mergedPath = extraPath
    ? basePath
      ? `${basePath}:${extraPath}`
      : extraPath
    : basePath;

  const { envPatch, secretsToRedact } = buildGitAuthEnv(auth);

  try {
    const { stdout, stderr } = await execFileAsync(gitBin, args, {
      cwd,
      timeout: timeoutMs,
      env: {
        ...process.env,
        PATH: mergedPath,
        GIT_TERMINAL_PROMPT: '0',
        ...envPatch,
      },
    });
    return {
      ok: true,
      stdout: redactGitOutput((stdout || '').trim(), secretsToRedact),
      stderr: redactGitOutput((stderr || '').trim(), secretsToRedact),
    };
  } catch (err: any) {
    return {
      ok: false,
      stdout: redactGitOutput(String(err?.stdout || '').trim(), secretsToRedact),
      stderr: redactGitOutput(
        String(err?.stderr || err?.message || 'git command failed').trim(),
        secretsToRedact
      ),
    };
  }
}

function isValidRemoteUrl(url: string): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed || trimmed.length > 300 || /[\r\n\0]/.test(trimmed)) return false;
  return (
    /^https?:\/\/[^\s]+$/i.test(trimmed) ||
    /^ssh:\/\/[^\s]+$/i.test(trimmed) ||
    /^git@[^\s:]+:[^\s]+$/i.test(trimmed)
  );
}

function isValidBranchName(branch: string): boolean {
  return /^[a-zA-Z0-9._/-]{1,80}$/.test(branch) && !branch.includes('..') && !branch.startsWith('-');
}

function sanitizeSlug(rawId: string): string {
  const cleaned = (rawId || 'story')
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 64);
  return cleaned || `story-${Date.now()}`;
}

async function readGitMeta(): Promise<GitSyncMeta> {
  try {
    const raw = await fs.promises.readFile(GIT_CONFIG_META_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    return {
      remoteUrl: stripCredentialsFromGitUrl(parsed?.remoteUrl || ''),
      branch: parsed?.branch || 'main',
      userName: parsed?.userName || '',
      userEmail: parsed?.userEmail || '',
    };
  } catch {
    return { remoteUrl: '', branch: 'main' };
  }
}

async function saveGitMeta(meta: GitSyncMeta) {
  await fs.promises.mkdir(LOCAL_DATA_DIR, { recursive: true });
  const sanitized: GitSyncMeta = {
    ...meta,
    remoteUrl: stripCredentialsFromGitUrl(meta.remoteUrl),
  };
  await fs.promises.writeFile(GIT_CONFIG_META_PATH, JSON.stringify(sanitized, null, 2), 'utf-8');
}

function resolveEffectiveGitAuth(
  remoteUrl: string,
  overrideToken?: string,
  overrideTokenUsername?: string
): GitAuthContext {
  const savedToken = readLocalEnvVar('GIT_SYNC_TOKEN');
  const savedUser = readLocalEnvVar('GIT_SYNC_USERNAME');
  const token = sanitizeEnvValue(overrideToken || '') || savedToken;
  const tokenUsername = sanitizeEnvValue(overrideTokenUsername || '') || savedUser;
  return {
    remoteUrl,
    token,
    tokenUsername,
  };
}

async function ensureSyncRepoInitialized(meta: GitSyncMeta): Promise<string[]> {
  const logs: string[] = [];
  await fs.promises.mkdir(GIT_SYNC_DIR, { recursive: true });

  const gitDirExists = fs.existsSync(path.join(GIT_SYNC_DIR, '.git'));
  if (!gitDirExists) {
    const initRes = await runGit(['init', '-b', meta.branch || 'main'], GIT_SYNC_DIR);
    logs.push(`$ git init -b ${meta.branch || 'main'}\n${initRes.stdout || initRes.stderr}`);
    if (!initRes.ok) {
      await runGit(['init'], GIT_SYNC_DIR);
      await runGit(['checkout', '-B', meta.branch || 'main'], GIT_SYNC_DIR);
    }
  }

  if (meta.userName) {
    await runGit(['config', 'user.name', meta.userName], GIT_SYNC_DIR);
  }
  if (meta.userEmail) {
    await runGit(['config', 'user.email', meta.userEmail], GIT_SYNC_DIR);
  }

  const cleanRemote = stripCredentialsFromGitUrl(meta.remoteUrl);
  if (cleanRemote) {
    const currentRemote = await runGit(['remote', 'get-url', 'origin'], GIT_SYNC_DIR);
    if (currentRemote.ok) {
      if (currentRemote.stdout !== cleanRemote) {
        const setRes = await runGit(['remote', 'set-url', 'origin', cleanRemote], GIT_SYNC_DIR);
        logs.push(`$ git remote set-url origin ${cleanRemote}\n${setRes.stdout || setRes.stderr}`);
      }
    } else {
      const addRes = await runGit(['remote', 'add', 'origin', cleanRemote], GIT_SYNC_DIR);
      logs.push(`$ git remote add origin ${cleanRemote}\n${addRes.stdout || addRes.stderr}`);
    }
  }

  return logs;
}

export function registerGitSyncRoutes(app: Express) {
  app.get('/api/git/status', async (_req: Request, res: Response) => {
    const savedToken = readLocalEnvVar('GIT_SYNC_TOKEN');
    const savedTokenUser = readLocalEnvVar('GIT_SYNC_USERNAME');
    const envFilePath = getEnvFilePath();

    const versionRes = await runGit(['--version'], process.cwd());
    if (!versionRes.ok) {
      return res.json({
        gitAvailable: false,
        gitVersion: '',
        initialized: false,
        remoteUrl: '',
        branch: 'main',
        repoPath: GIT_SYNC_DIR,
        lastCommit: '',
        dirtyCount: 0,
        userName: '',
        userEmail: '',
        hasSavedToken: Boolean(savedToken),
        maskedToken: maskSecretValue(savedToken),
        tokenUsername: savedTokenUser,
        envFilePath,
      });
    }

    const meta = await readGitMeta();
    const initialized = fs.existsSync(path.join(GIT_SYNC_DIR, '.git'));
    let remoteUrl = meta.remoteUrl;
    let branch = meta.branch || 'main';
    let lastCommit = '';
    let dirtyCount = 0;

    const globalName = await runGit(['config', 'user.name'], initialized ? GIT_SYNC_DIR : process.cwd());
    const globalEmail = await runGit(['config', 'user.email'], initialized ? GIT_SYNC_DIR : process.cwd());

    if (initialized) {
      const rUrl = await runGit(['remote', 'get-url', 'origin'], GIT_SYNC_DIR);
      if (rUrl.ok && rUrl.stdout) remoteUrl = stripCredentialsFromGitUrl(rUrl.stdout);

      const curBranch = await runGit(['rev-parse', '--abbrev-ref', 'HEAD'], GIT_SYNC_DIR);
      if (curBranch.ok && curBranch.stdout && curBranch.stdout !== 'HEAD') {
        branch = curBranch.stdout;
      }

      const logRes = await runGit(['log', '-1', '--pretty=format:%h · %s (%cr)'], GIT_SYNC_DIR);
      if (logRes.ok) lastCommit = logRes.stdout;

      const statusRes = await runGit(['status', '--porcelain'], GIT_SYNC_DIR);
      if (statusRes.ok && statusRes.stdout) {
        dirtyCount = statusRes.stdout.split('\n').filter(Boolean).length;
      }
    }

    return res.json({
      gitAvailable: true,
      gitVersion: versionRes.stdout,
      initialized,
      remoteUrl,
      branch,
      repoPath: GIT_SYNC_DIR,
      lastCommit,
      dirtyCount,
      userName: meta.userName || globalName.stdout || '',
      userEmail: meta.userEmail || globalEmail.stdout || '',
      hasSavedToken: Boolean(savedToken),
      maskedToken: maskSecretValue(savedToken),
      tokenUsername: savedTokenUser,
      envFilePath,
    });
  });

  // Save or update temporary Git token in local .env file
  app.post('/api/git/token', async (req: Request, res: Response) => {
    const { token, tokenUsername } = req.body as { token?: string; tokenUsername?: string };
    const cleanToken = sanitizeEnvValue(token || '');
    const cleanUser = sanitizeEnvValue(tokenUsername || '');

    if (!cleanToken) {
      return res.status(400).json({ success: false, error: '请输入有效的 Git 临时访问令牌（Token）' });
    }
    if (cleanToken.length > 512) {
      return res.status(400).json({ success: false, error: 'Token 长度超出限制' });
    }

    try {
      const envPath = await upsertLocalEnvVars({
        GIT_SYNC_TOKEN: cleanToken,
        ...(cleanUser ? { GIT_SYNC_USERNAME: cleanUser } : {}),
      });
      return res.json({
        success: true,
        hasSavedToken: true,
        maskedToken: maskSecretValue(cleanToken),
        tokenUsername: cleanUser || readLocalEnvVar('GIT_SYNC_USERNAME'),
        envFilePath: envPath,
        message: '临时 Token 已安全保存至本地 .env 文件（绝不会写入 Git 仓库）',
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || '写入本地 .env 失败' });
    }
  });

  // Clear saved temporary Git token from local .env file
  app.delete('/api/git/token', async (_req: Request, res: Response) => {
    try {
      await upsertLocalEnvVars({
        GIT_SYNC_TOKEN: null,
        GIT_SYNC_USERNAME: null,
      });
      return res.json({
        success: true,
        hasSavedToken: false,
        maskedToken: '',
        message: '已从本地 .env 中清除保存的 Git 临时 Token',
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || '清除本地 Token 失败' });
    }
  });

  app.post('/api/git/configure', async (req: Request, res: Response) => {
    const {
      remoteUrl,
      branch = 'main',
      userName = '',
      userEmail = '',
      token,
      tokenUsername,
      saveTokenToEnv = true,
    } = req.body as {
      remoteUrl?: string;
      branch?: string;
      userName?: string;
      userEmail?: string;
      token?: string;
      tokenUsername?: string;
      saveTokenToEnv?: boolean;
    };

    const cleanUrl = stripCredentialsFromGitUrl((remoteUrl || '').trim());
    const cleanBranch = (branch || 'main').trim();
    const cleanToken = sanitizeEnvValue(token || '');
    const cleanTokenUser = sanitizeEnvValue(tokenUsername || '');

    if (!isValidRemoteUrl(cleanUrl)) {
      return res.status(400).json({
        success: false,
        error: '仓库地址格式无效，请输入有效的 HTTPS 或 SSH 地址（如 https://github.com/user/repo.git）',
      });
    }
    if (!isValidBranchName(cleanBranch)) {
      return res.status(400).json({ success: false, error: '分支名称格式无效' });
    }

    try {
      if (cleanToken && saveTokenToEnv) {
        await upsertLocalEnvVars({
          GIT_SYNC_TOKEN: cleanToken,
          ...(cleanTokenUser ? { GIT_SYNC_USERNAME: cleanTokenUser } : {}),
        });
      } else if (cleanTokenUser && saveTokenToEnv) {
        await upsertLocalEnvVars({ GIT_SYNC_USERNAME: cleanTokenUser });
      }

      const meta: GitSyncMeta = {
        remoteUrl: cleanUrl,
        branch: cleanBranch,
        userName: userName.trim(),
        userEmail: userEmail.trim(),
      };
      await saveGitMeta(meta);
      const logs = await ensureSyncRepoInitialized(meta);

      const auth = resolveEffectiveGitAuth(cleanUrl, cleanToken, cleanTokenUser);
      const lsRes = await runGit(['ls-remote', '--heads', 'origin'], GIT_SYNC_DIR, 15_000, auth);
      logs.push(
        `$ git ls-remote --heads origin${auth.token ? ' [使用本地 .env 临时 Token 鉴权]' : ''}\n${
          lsRes.stdout || lsRes.stderr || '(空仓库)'
        }`
      );

      const savedNow = readLocalEnvVar('GIT_SYNC_TOKEN');
      return res.json({
        success: true,
        remoteReachable: lsRes.ok,
        hasSavedToken: Boolean(savedNow),
        maskedToken: maskSecretValue(savedNow),
        message: lsRes.ok
          ? `Git 仓库连通成功：${cleanUrl}（分支：${cleanBranch}${auth.token ? ' · 已通过临时 Token 鉴权' : ''}）`
          : `配置已保存，但远端鉴权未通过（请检查 HTTPS 临时 Token 权限或 SSH Key）：${lsRes.stderr.slice(0, 180)}`,
        log: logs.join('\n\n'),
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || '初始化 Git 仓库失败' });
    }
  });

  app.post('/api/git/push-projects', async (req: Request, res: Response) => {
    const {
      items,
      commitMessage,
      remoteUrl,
      branch,
      token,
      tokenUsername,
      saveTokenToEnv = true,
    } = req.body as {
      items?: { project: any; wechatHtml: string }[];
      commitMessage?: string;
      remoteUrl?: string;
      branch?: string;
      token?: string;
      tokenUsername?: string;
      saveTokenToEnv?: boolean;
    };

    if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
      return res.status(400).json({ success: false, error: '同步项目数量需在 1 到 50 之间' });
    }

    const meta = await readGitMeta();
    const targetUrl = stripCredentialsFromGitUrl((remoteUrl || meta.remoteUrl || '').trim());
    const targetBranch = (branch || meta.branch || 'main').trim();
    const cleanToken = sanitizeEnvValue(token || '');
    const cleanTokenUser = sanitizeEnvValue(tokenUsername || '');

    if (!isValidRemoteUrl(targetUrl)) {
      return res.status(400).json({ success: false, error: '请先绑定有效的 Git 远程仓库地址' });
    }

    try {
      if (cleanToken && saveTokenToEnv) {
        await upsertLocalEnvVars({
          GIT_SYNC_TOKEN: cleanToken,
          ...(cleanTokenUser ? { GIT_SYNC_USERNAME: cleanTokenUser } : {}),
        });
      }

      const updatedMeta: GitSyncMeta = { ...meta, remoteUrl: targetUrl, branch: targetBranch };
      await saveGitMeta(updatedMeta);
      const logs = await ensureSyncRepoInitialized(updatedMeta);

      // Ensure README.md exists
      const readmePath = path.join(GIT_SYNC_DIR, 'README.md');
      if (!fs.existsSync(readmePath)) {
        await fs.promises.writeFile(
          readmePath,
          `# 万物皆可故事 · 创作备份仓库\n\n本仓库由「万物皆可故事·公众号全流程创作工作台」通过本地 \`git\` 命令自动同步。\n\n目录结构：\n- \`stories/<项目ID>/正文.md\`：纯净 Markdown 正文\n- \`stories/<项目ID>/公众号排版.html\`：微信公众号内联样式 HTML\n- \`stories/<项目ID>/project.json\`：完整工程状态快照\n`,
          'utf-8'
        );
      }

      const syncedPaths: string[] = [];
      for (const item of items) {
        const proj = item.project;
        if (!proj?.id) continue;
        const slug = sanitizeSlug(proj.id);
        const storyDir = path.join(GIT_SYNC_DIR, 'stories', slug);
        await fs.promises.mkdir(storyDir, { recursive: true });

        const mdTitle = proj.storyDraft?.title || proj.title || '未命名故事';
        const mdBody = `# ${mdTitle}\n\n- 体裁模式：${proj.styleMode || 'urban_realism'}\n- 更新时间：${
          proj.updatedAt || ''
        }\n- 字数统计：${proj.storyDraft?.wordCount || 0} 字\n\n---\n\n${proj.storyDraft?.content || ''}\n`;

        if (Array.isArray(proj.illustrations)) {
          for (const ill of proj.illustrations) {
            const url = ill?.generatedImageUrl;
            if (typeof url === 'string' && url.startsWith('/local-images/')) {
              const baseName = path.basename(url);
              const srcImg = path.resolve(LOCAL_IMAGES_DIR, baseName);
              if (srcImg.startsWith(LOCAL_IMAGES_DIR + path.sep) && fs.existsSync(srcImg)) {
                const imgDestDir = path.join(storyDir, 'images');
                await fs.promises.mkdir(imgDestDir, { recursive: true });
                await fs.promises.copyFile(srcImg, path.join(imgDestDir, baseName));
              }
            }
          }
        }

        await fs.promises.writeFile(path.join(storyDir, '正文.md'), mdBody, 'utf-8');
        await fs.promises.writeFile(path.join(storyDir, '公众号排版.html'), item.wechatHtml || '', 'utf-8');
        await fs.promises.writeFile(
          path.join(storyDir, 'project.json'),
          JSON.stringify(proj, null, 2),
          'utf-8'
        );
        syncedPaths.push(`stories/${slug}`);
      }

      const nameCheck = await runGit(['config', 'user.name'], GIT_SYNC_DIR);
      if (!nameCheck.ok || !nameCheck.stdout) {
        await runGit(['config', 'user.name', 'Story Workbench'], GIT_SYNC_DIR);
      }
      const emailCheck = await runGit(['config', 'user.email'], GIT_SYNC_DIR);
      if (!emailCheck.ok || !emailCheck.stdout) {
        await runGit(['config', 'user.email', 'workbench@local.invalid'], GIT_SYNC_DIR);
      }

      const addRes = await runGit(['add', '-A'], GIT_SYNC_DIR);
      logs.push(`$ git add -A\n${addRes.stdout || addRes.stderr || 'ok'}`);

      const statusRes = await runGit(['status', '--porcelain'], GIT_SYNC_DIR);
      const safeMsg = (commitMessage || `chore: sync ${syncedPaths.length} stories`).slice(0, 140);

      if (statusRes.stdout) {
        const commitRes = await runGit(['commit', '-m', safeMsg], GIT_SYNC_DIR);
        logs.push(`$ git commit -m "${safeMsg}"\n${commitRes.stdout || commitRes.stderr}`);
        if (!commitRes.ok) {
          return res.status(500).json({
            success: false,
            error: `git commit 失败：${commitRes.stderr}`,
            log: logs.join('\n\n'),
          });
        }
      } else {
        logs.push('工作区无新变更，跳过 git commit，直接检查推送状态。');
      }

      const auth = resolveEffectiveGitAuth(targetUrl, cleanToken, cleanTokenUser);
      const pushRes = await runGit(
        ['push', '-u', 'origin', `HEAD:${targetBranch}`],
        GIT_SYNC_DIR,
        45_000,
        auth
      );
      logs.push(
        `$ git push -u origin HEAD:${targetBranch}${auth.token ? ' [临时 Token 鉴权]' : ''}\n${
          pushRes.stdout || pushRes.stderr
        }`
      );

      if (!pushRes.ok) {
        return res.status(500).json({
          success: false,
          error: `git push 失败（如远端有更新请先点击「拉取恢复」，或检查临时 Token 是否包含 Contents 读写权限）：${pushRes.stderr.slice(0, 220)}`,
          log: logs.join('\n\n'),
        });
      }

      return res.json({
        success: true,
        syncedCount: syncedPaths.length,
        syncedPaths,
        syncedAt: new Date().toLocaleString('zh-CN'),
        log: logs.join('\n\n'),
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || 'Git 推送失败',
      });
    }
  });

  app.post('/api/git/pull-projects', async (req: Request, res: Response) => {
    const {
      remoteUrl,
      branch,
      token,
      tokenUsername,
      saveTokenToEnv = true,
    } = req.body as {
      remoteUrl?: string;
      branch?: string;
      token?: string;
      tokenUsername?: string;
      saveTokenToEnv?: boolean;
    };
    const meta = await readGitMeta();
    const targetUrl = stripCredentialsFromGitUrl((remoteUrl || meta.remoteUrl || '').trim());
    const targetBranch = (branch || meta.branch || 'main').trim();
    const cleanToken = sanitizeEnvValue(token || '');
    const cleanTokenUser = sanitizeEnvValue(tokenUsername || '');

    if (!isValidRemoteUrl(targetUrl)) {
      return res.status(400).json({ success: false, error: '请先绑定有效的 Git 远程仓库地址' });
    }

    try {
      if (cleanToken && saveTokenToEnv) {
        await upsertLocalEnvVars({
          GIT_SYNC_TOKEN: cleanToken,
          ...(cleanTokenUser ? { GIT_SYNC_USERNAME: cleanTokenUser } : {}),
        });
      }

      const updatedMeta: GitSyncMeta = { ...meta, remoteUrl: targetUrl, branch: targetBranch };
      await saveGitMeta(updatedMeta);
      const logs = await ensureSyncRepoInitialized(updatedMeta);

      const auth = resolveEffectiveGitAuth(targetUrl, cleanToken, cleanTokenUser);
      const fetchRes = await runGit(['fetch', 'origin', targetBranch], GIT_SYNC_DIR, 30_000, auth);
      logs.push(
        `$ git fetch origin ${targetBranch}${auth.token ? ' [临时 Token 鉴权]' : ''}\n${
          fetchRes.stdout || fetchRes.stderr
        }`
      );

      if (fetchRes.ok) {
        const hasHead = await runGit(['rev-parse', '--verify', 'HEAD'], GIT_SYNC_DIR);
        if (hasHead.ok) {
          const pullRes = await runGit(['pull', '--rebase', 'origin', targetBranch], GIT_SYNC_DIR, 30_000, auth);
          logs.push(`$ git pull --rebase origin ${targetBranch}\n${pullRes.stdout || pullRes.stderr}`);
          if (!pullRes.ok) {
            return res.status(500).json({
              success: false,
              error: `git pull --rebase 失败：${pullRes.stderr.slice(0, 200)}`,
              log: logs.join('\n\n'),
            });
          }
        } else {
          const coRes = await runGit(['checkout', '-B', targetBranch, `origin/${targetBranch}`], GIT_SYNC_DIR);
          logs.push(`$ git checkout -B ${targetBranch} origin/${targetBranch}\n${coRes.stdout || coRes.stderr}`);
        }
      } else {
        return res.status(500).json({
          success: false,
          error: `git fetch 失败（请确认远端分支 ${targetBranch} 存在及临时 Token 有效）：${fetchRes.stderr.slice(0, 200)}`,
          log: logs.join('\n\n'),
        });
      }

      const storiesRoot = path.join(GIT_SYNC_DIR, 'stories');
      const pulledProjects: any[] = [];
      if (fs.existsSync(storiesRoot)) {
        const entries = await fs.promises.readdir(storiesRoot, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.isDirectory()) continue;
          const jsonPath = path.join(storiesRoot, entry.name, 'project.json');
          if (fs.existsSync(jsonPath)) {
            try {
              const raw = await fs.promises.readFile(jsonPath, 'utf-8');
              const parsed = JSON.parse(raw);
              if (parsed?.id && parsed?.storyDraft) {
                pulledProjects.push(parsed);
              }
            } catch (e) {
              console.warn(`Failed reading ${jsonPath}:`, e);
            }
          }
        }
      }

      return res.json({
        success: true,
        projects: pulledProjects,
        log: logs.join('\n\n'),
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || '从 Git 仓库拉取失败',
      });
    }
  });
}
