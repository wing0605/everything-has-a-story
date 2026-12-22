import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Express, Request, Response } from 'express';
import { getLocalDataDir } from './runtimePaths.js';
import {
  executeWeChatDraftPush,
  validateWeChatPushPayload,
  type WeChatPushPayload,
  type WeChatPushResult,
} from './wechatApi.js';

export type ScheduledDraftStatus = 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled';

export interface ScheduledWeChatDraft {
  id: string;
  projectId: string;
  title: string;
  author: string;
  digest: string;
  mode: 'create' | 'update';
  scheduledAtMs: number;
  createdAtMs: number;
  updatedAtMs: number;
  status: ScheduledDraftStatus;
  executedAtMs?: number;
  mediaId?: string;
  thumbMediaId?: string;
  uploadedImages?: number;
  action?: 'created' | 'updated';
  warning?: string;
  errorMessage?: string;
  whitelistIp?: string | null;
  payload: WeChatPushPayload;
}

export interface ScheduledWeChatDraftPublic {
  id: string;
  projectId: string;
  title: string;
  author: string;
  digest: string;
  mode: 'create' | 'update';
  scheduledAtMs: number;
  createdAtMs: number;
  updatedAtMs: number;
  status: ScheduledDraftStatus;
  executedAtMs?: number;
  mediaId?: string;
  thumbMediaId?: string;
  uploadedImages?: number;
  action?: 'created' | 'updated';
  warning?: string;
  errorMessage?: string;
  whitelistIp?: string | null;
}

export type WeChatPushExecutor = (payload: WeChatPushPayload) => Promise<WeChatPushResult>;

interface ScheduleStoreFile {
  version: 1;
  tasks: ScheduledWeChatDraft[];
}

const MAX_STORED_TASKS = 100;
const MAX_PENDING_TASKS = 50;
const MIN_SCHEDULE_LEAD_MS = 10_000; // at least 10s in the future
const MAX_SCHEDULE_AHEAD_MS = 30 * 24 * 60 * 60 * 1000; // max 30 days ahead
const SCHEDULER_TICK_MS = 15_000;
const TASK_ID_REGEX = /^sched-[a-f0-9]{12,24}$/;

let writeQueue: Promise<unknown> = Promise.resolve();
const runningTaskIds = new Set<string>();
let schedulerTimer: NodeJS.Timeout | null = null;

function resolveStorePath(customFilePath?: string): string {
  if (customFilePath) return customFilePath;
  return path.resolve(getLocalDataDir(), 'wechat-schedules.json');
}

function readStoreSync(filePath: string): ScheduleStoreFile {
  try {
    if (!fs.existsSync(filePath)) {
      return { version: 1, tasks: [] };
    }
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.tasks)) {
      return { version: 1, tasks: parsed.tasks };
    }
  } catch {
    // Corrupted or empty file fallback
  }
  return { version: 1, tasks: [] };
}

function writeStoreSync(filePath: string, data: ScheduleStoreFile): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  // Keep all pending/running tasks plus most recent completed tasks within MAX_STORED_TASKS
  const active = data.tasks.filter((t) => t.status === 'pending' || t.status === 'running');
  const finished = data.tasks
    .filter((t) => t.status !== 'pending' && t.status !== 'running')
    .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
  const keepFinishedCount = Math.max(0, MAX_STORED_TASKS - active.length);
  const pruned: ScheduleStoreFile = {
    version: 1,
    tasks: [...active, ...finished.slice(0, keepFinishedCount)],
  };

  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(pruned, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

function mutateStore<T>(
  filePath: string,
  mutator: (store: ScheduleStoreFile) => T
): Promise<T> {
  const next = writeQueue.then(() => {
    const store = readStoreSync(filePath);
    const result = mutator(store);
    writeStoreSync(filePath, store);
    return result;
  });
  writeQueue = next.catch(() => undefined);
  return next;
}

export function toPublicScheduledDraft(task: ScheduledWeChatDraft): ScheduledWeChatDraftPublic {
  const { payload: _omitPayload, ...rest } = task;
  return rest;
}

function validateScheduleTime(scheduledAtMs: number, nowMs = Date.now()): string | null {
  if (!Number.isFinite(scheduledAtMs)) {
    return '预约时间格式无效，请重新选择日期与时间。';
  }
  if (scheduledAtMs < nowMs + MIN_SCHEDULE_LEAD_MS) {
    return '预约时间至少需要晚于当前时间 1 分钟，如需马上推送请直接点击「立即推送」。';
  }
  if (scheduledAtMs > nowMs + MAX_SCHEDULE_AHEAD_MS) {
    return '定时推送最多支持预约未来 30 天内的时间。';
  }
  return null;
}

export async function listScheduledDrafts(
  customFilePath?: string
): Promise<{ tasks: ScheduledWeChatDraftPublic[]; pendingCount: number; serverNowMs: number }> {
  const filePath = resolveStorePath(customFilePath);
  const store = readStoreSync(filePath);
  const sorted = [...store.tasks].sort((a, b) => {
    // Pending & running first (ascending by scheduledAtMs), then completed/failed (descending by updatedAtMs)
    const aActive = a.status === 'pending' || a.status === 'running';
    const bActive = b.status === 'pending' || b.status === 'running';
    if (aActive && !bActive) return -1;
    if (!aActive && bActive) return 1;
    if (aActive && bActive) return a.scheduledAtMs - b.scheduledAtMs;
    return (b.updatedAtMs || b.scheduledAtMs) - (a.updatedAtMs || a.scheduledAtMs);
  });
  const pendingCount = sorted.filter((t) => t.status === 'pending' || t.status === 'running').length;
  return {
    tasks: sorted.map(toPublicScheduledDraft),
    pendingCount,
    serverNowMs: Date.now(),
  };
}

export interface CreateScheduleInput {
  projectId?: string;
  scheduledAtMs: number;
  payload: WeChatPushPayload;
}

export async function createScheduledDraft(
  input: CreateScheduleInput,
  customFilePath?: string
): Promise<ScheduledWeChatDraftPublic> {
  const now = Date.now();
  const timeErr = validateScheduleTime(Number(input.scheduledAtMs), now);
  if (timeErr) {
    throw new Error(timeErr);
  }

  const validated = validateWeChatPushPayload(input.payload || {});
  if (!validated.ok) {
    throw new Error(validated.error);
  }

  const normalized = validated.normalized;
  const filePath = resolveStorePath(customFilePath);

  const created = await mutateStore(filePath, (store) => {
    const activeCount = store.tasks.filter(
      (t) => t.status === 'pending' || t.status === 'running'
    ).length;
    if (activeCount >= MAX_PENDING_TASKS) {
      throw new Error(`定时队列已达上限（最多同时排队 ${MAX_PENDING_TASKS} 篇），请先清理旧任务。`);
    }

    const task: ScheduledWeChatDraft = {
      id: `sched-${crypto.randomBytes(8).toString('hex')}`,
      projectId: String(input.projectId || '').slice(0, 80),
      title: normalized.title,
      author: normalized.author,
      digest: normalized.digest,
      mode: normalized.updateMediaId ? 'update' : 'create',
      scheduledAtMs: Math.floor(Number(input.scheduledAtMs)),
      createdAtMs: now,
      updatedAtMs: now,
      status: 'pending',
      payload: {
        title: normalized.title,
        author: normalized.author,
        digest: normalized.digest,
        htmlContent: normalized.htmlContent,
        coverImageUrl: normalized.coverImageUrl,
        contentSourceUrl: normalized.contentSourceUrl || undefined,
        needOpenComment: normalized.needOpenComment,
        onlyFansCanComment: normalized.onlyFansCanComment,
        updateMediaId: normalized.updateMediaId || undefined,
        picCrop235_1: normalized.picCrop235_1,
        picCrop1_1: normalized.picCrop1_1,
        coverAspectRatio: normalized.coverAspectRatio,
        coverFocusY: normalized.coverFocusY,
      },
    };
    store.tasks.push(task);
    return task;
  });

  return toPublicScheduledDraft(created);
}

export async function updateScheduledDraft(
  id: string,
  patch: { scheduledAtMs?: number },
  customFilePath?: string
): Promise<ScheduledWeChatDraftPublic> {
  if (!TASK_ID_REGEX.test(id)) {
    throw new Error('无效的定时任务 ID');
  }
  const now = Date.now();
  const nextScheduledAt = Number(patch.scheduledAtMs);
  const timeErr = validateScheduleTime(nextScheduledAt, now);
  if (timeErr) {
    throw new Error(timeErr);
  }

  const filePath = resolveStorePath(customFilePath);
  const updated = await mutateStore(filePath, (store) => {
    const task = store.tasks.find((t) => t.id === id);
    if (!task) {
      throw new Error('未找到对应的定时推送任务');
    }
    if (task.status === 'running') {
      throw new Error('该任务正在推送中，暂时无法修改时间');
    }
    if (task.status === 'succeeded') {
      throw new Error('该任务已推送成功，如需再次推送请新建定时任务');
    }
    task.scheduledAtMs = Math.floor(nextScheduledAt);
    task.status = 'pending';
    task.errorMessage = undefined;
    task.whitelistIp = undefined;
    task.updatedAtMs = now;
    return task;
  });

  return toPublicScheduledDraft(updated);
}

export async function deleteScheduledDraft(
  id: string,
  customFilePath?: string
): Promise<boolean> {
  if (!TASK_ID_REGEX.test(id)) {
    throw new Error('无效的定时任务 ID');
  }
  const filePath = resolveStorePath(customFilePath);
  return mutateStore(filePath, (store) => {
    const idx = store.tasks.findIndex((t) => t.id === id);
    if (idx < 0) return false;
    if (store.tasks[idx].status === 'running') {
      throw new Error('该任务正在执行推送，请稍候片刻再删除');
    }
    store.tasks.splice(idx, 1);
    return true;
  });
}

async function executeTaskById(
  id: string,
  executor: WeChatPushExecutor,
  filePath: string
): Promise<ScheduledWeChatDraftPublic | null> {
  if (runningTaskIds.has(id)) return null;
  runningTaskIds.add(id);

  try {
    // Transition to 'running' atomically
    const snapshot = await mutateStore(filePath, (store) => {
      const task = store.tasks.find((t) => t.id === id);
      if (!task) return null;
      if (task.status !== 'pending' && task.status !== 'failed') return null;
      task.status = 'running';
      task.updatedAtMs = Date.now();
      task.errorMessage = undefined;
      task.whitelistIp = undefined;
      return { ...task };
    });

    if (!snapshot) return null;

    let result: WeChatPushResult;
    try {
      result = await executor(snapshot.payload);
    } catch (err: any) {
      result = {
        success: false,
        error: err?.message || '定时推送执行异常',
      };
    }

    const finishedAt = Date.now();
    const updated = await mutateStore(filePath, (store) => {
      const task = store.tasks.find((t) => t.id === id);
      if (!task) return null;
      task.executedAtMs = finishedAt;
      task.updatedAtMs = finishedAt;
      if (result.success) {
        task.status = 'succeeded';
        task.mediaId = result.mediaId;
        task.thumbMediaId = result.thumbMediaId;
        task.uploadedImages = Number(result.uploadedImages ?? result.uploadedInlineCount ?? 0);
        task.action = result.action || 'created';
        task.warning = result.warning;
        task.errorMessage = undefined;
        task.whitelistIp = undefined;
      } else {
        task.status = 'failed';
        task.errorMessage = result.error || '推送微信草稿箱失败';
        task.whitelistIp = result.whitelistIp || null;
      }
      return task;
    });

    return updated ? toPublicScheduledDraft(updated) : null;
  } finally {
    runningTaskIds.delete(id);
  }
}

export async function runScheduledDraftNow(
  id: string,
  executor: WeChatPushExecutor = executeWeChatDraftPush,
  customFilePath?: string
): Promise<ScheduledWeChatDraftPublic> {
  if (!TASK_ID_REGEX.test(id)) {
    throw new Error('无效的定时任务 ID');
  }
  const filePath = resolveStorePath(customFilePath);
  const store = readStoreSync(filePath);
  const existing = store.tasks.find((t) => t.id === id);
  if (!existing) {
    throw new Error('未找到对应的定时推送任务');
  }
  if (existing.status === 'succeeded') {
    throw new Error('该任务已推送成功，无需重复执行');
  }
  if (existing.status === 'running' || runningTaskIds.has(id)) {
    throw new Error('该任务正在推送中，请稍候');
  }

  const updated = await executeTaskById(id, executor, filePath);
  if (!updated) {
    throw new Error('任务状态已变更，无法执行');
  }
  return updated;
}

export async function processDueScheduledDrafts(
  executor: WeChatPushExecutor = executeWeChatDraftPush,
  customFilePath?: string,
  nowMs = Date.now()
): Promise<ScheduledWeChatDraftPublic[]> {
  const filePath = resolveStorePath(customFilePath);
  const store = readStoreSync(filePath);
  const dueIds = store.tasks
    .filter((t) => t.status === 'pending' && t.scheduledAtMs <= nowMs && !runningTaskIds.has(t.id))
    .sort((a, b) => a.scheduledAtMs - b.scheduledAtMs)
    .map((t) => t.id);

  const results: ScheduledWeChatDraftPublic[] = [];
  for (const id of dueIds) {
    const res = await executeTaskById(id, executor, filePath);
    if (res) {
      results.push(res);
    }
  }
  return results;
}

async function recoverStuckRunningTasks(filePath: string): Promise<void> {
  await mutateStore(filePath, (store) => {
    for (const task of store.tasks) {
      if (task.status === 'running') {
        task.status = 'pending';
        task.updatedAtMs = Date.now();
      }
    }
  });
}

export function startWeChatScheduler(
  executor: WeChatPushExecutor = executeWeChatDraftPush,
  customFilePath?: string
): void {
  if (schedulerTimer) return;
  const filePath = resolveStorePath(customFilePath);

  void recoverStuckRunningTasks(filePath)
    .then(() => processDueScheduledDrafts(executor, filePath))
    .catch((err) => {
      console.warn('[WeChatScheduler] Startup recovery warning:', err?.message || err);
    });

  schedulerTimer = setInterval(() => {
    void processDueScheduledDrafts(executor, filePath).catch((err) => {
      console.warn('[WeChatScheduler] Tick warning:', err?.message || err);
    });
  }, SCHEDULER_TICK_MS);

  // Never block graceful Node shutdown or test runner exit
  schedulerTimer.unref?.();
}

export function stopWeChatScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}

export function registerWeChatScheduleRoutes(app: Express): void {
  app.get('/api/wechat/schedules', async (_req: Request, res: Response) => {
    try {
      const data = await listScheduledDrafts();
      return res.json({ success: true, ...data });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || '读取定时推送队列失败',
      });
    }
  });

  app.post('/api/wechat/schedules', async (req: Request, res: Response) => {
    const { projectId, scheduledAtMs, ...payload } = (req.body || {}) as {
      projectId?: string;
      scheduledAtMs?: number;
    } & WeChatPushPayload;

    try {
      const task = await createScheduledDraft({
        projectId,
        scheduledAtMs: Number(scheduledAtMs),
        payload,
      });
      return res.json({ success: true, task });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: err?.message || '创建定时推送任务失败',
      });
    }
  });

  app.patch('/api/wechat/schedules/:id', async (req: Request, res: Response) => {
    const { id } = req.params;
    const { scheduledAtMs } = (req.body || {}) as { scheduledAtMs?: number };
    try {
      const task = await updateScheduledDraft(id, { scheduledAtMs });
      return res.json({ success: true, task });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: err?.message || '修改定时推送时间失败',
      });
    }
  });

  app.post('/api/wechat/schedules/:id/run-now', async (req: Request, res: Response) => {
    const { id } = req.params;
    try {
      const task = await runScheduledDraftNow(id);
      return res.json({ success: true, task });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: err?.message || '立即执行定时任务失败',
      });
    }
  });

  app.delete('/api/wechat/schedules/:id', async (req: Request, res: Response) => {
    const { id } = req.params;
    try {
      const removed = await deleteScheduledDraft(id);
      if (!removed) {
        return res.status(404).json({ success: false, error: '未找到对应的定时推送任务' });
      }
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(400).json({
        success: false,
        error: err?.message || '取消定时推送任务失败',
      });
    }
  });
}
