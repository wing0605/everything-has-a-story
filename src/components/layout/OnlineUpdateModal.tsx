import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  RefreshCw,
  Download,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  RotateCw,
  ShieldCheck,
  Loader2,
  Package,
  Zap,
} from 'lucide-react';

interface OnlineUpdateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUpdateFound?: (version: string | null) => void;
}

interface ReleaseAssetInfo {
  name: string;
  size: number;
  downloadUrl: string;
  apiUrl: string;
  kind: 'hot_bundle' | 'installer' | 'portable' | 'checksum' | 'other';
}

interface UpdateCheckResult {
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

interface UpdateTaskStatus {
  state:
    | 'idle'
    | 'downloading'
    | 'verifying'
    | 'extracting'
    | 'ready_restart'
    | 'ready_installer'
    | 'error';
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

interface UpdaterInfo {
  currentVersion: string;
  shellVersion: string;
  isHotUpdated: boolean;
  runtime: 'electron-installer' | 'electron-portable' | 'node-server';
  isPackaged: boolean;
  canHotRestart: boolean;
  repo: string;
  hasGitHubToken: boolean;
  task: UpdateTaskStatus;
  lastCheck: UpdateCheckResult | null;
}

const RUNTIME_LABELS: Record<UpdaterInfo['runtime'], string> = {
  'electron-installer': 'Windows 桌面安装版',
  'electron-portable': 'Windows 独立窗口便携版',
  'node-server': '本地部署 / 开发服务',
};

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDateCn(iso?: string): string {
  if (!iso) return '--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--';
  return d.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

async function parseJsonSafe(res: Response): Promise<any> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { success: false, error: `服务端返回异常 (HTTP ${res.status})` };
  }
}

export const OnlineUpdateModal: React.FC<OnlineUpdateModalProps> = ({
  isOpen,
  onClose,
  onUpdateFound,
}) => {
  const [info, setInfo] = useState<UpdaterInfo | null>(null);
  const [repoInput, setRepoInput] = useState('');
  const [checkResult, setCheckResult] = useState<UpdateCheckResult | null>(null);
  const [task, setTask] = useState<UpdateTaskStatus | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(false);
  const [checking, setChecking] = useState(false);
  const [applying, setApplying] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [applyFeedback, setApplyFeedback] = useState('');

  const loadInfo = useCallback(async () => {
    setLoadingInfo(true);
    try {
      const res = await fetch('/api/updater/info');
      const data = await parseJsonSafe(res);
      if (res.ok && data?.success) {
        setInfo(data);
        setRepoInput(data.repo || '');
        if (data.task) setTask(data.task);
        if (data.lastCheck) {
          setCheckResult(data.lastCheck);
          onUpdateFound?.(data.lastCheck.hasUpdate ? data.lastCheck.latestVersion : null);
        }
      }
    } catch {
      setErrorMsg('无法连接到本地服务端，请确认软件正在运行。');
    } finally {
      setLoadingInfo(false);
    }
  }, [onUpdateFound]);

  useEffect(() => {
    if (isOpen) {
      setErrorMsg('');
      setApplyFeedback('');
      void loadInfo();
    }
  }, [isOpen, loadInfo]);

  // Poll progress while download/verify/extract is running
  useEffect(() => {
    if (!isOpen || !task) return;
    const isBusy =
      task.state === 'downloading' || task.state === 'verifying' || task.state === 'extracting';
    if (!isBusy) return;

    const timer = window.setInterval(async () => {
      try {
        const res = await fetch('/api/updater/progress');
        const data = await parseJsonSafe(res);
        if (res.ok && data?.success && data.task) {
          setTask(data.task);
        }
      } catch {
        // ignore transient poll errors
      }
    }, 600);
    return () => window.clearInterval(timer);
  }, [isOpen, task?.state]);

  const handleCheckUpdate = async () => {
    setErrorMsg('');
    setApplyFeedback('');
    setChecking(true);
    try {
      const res = await fetch('/api/updater/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repo: repoInput.trim() || undefined }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data?.success) {
        setErrorMsg(data?.error || '检查更新失败');
        return;
      }
      setCheckResult(data);
      setInfo((prev) =>
        prev
          ? {
              ...prev,
              repo: data.repo || prev.repo,
              currentVersion: data.currentVersion || prev.currentVersion,
            }
          : prev
      );
      onUpdateFound?.(data.hasUpdate ? data.latestVersion : null);
    } catch (err: any) {
      setErrorMsg(err?.message || '检查更新失败，请检查网络连接');
    } finally {
      setChecking(false);
    }
  };

  const handleStartDownload = async (mode: 'hot_bundle' | 'installer') => {
    setErrorMsg('');
    setApplyFeedback('');
    try {
      const res = await fetch('/api/updater/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data?.success) {
        setErrorMsg(data?.error || '启动下载失败');
        return;
      }
      if (data.task) {
        setTask(data.task);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || '启动在线更新失败');
    }
  };

  const handleApplyUpdate = async () => {
    setErrorMsg('');
    setApplying(true);
    try {
      const res = await fetch('/api/updater/apply', { method: 'POST' });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data?.success) {
        setErrorMsg(data?.error || '应用更新失败');
        return;
      }
      setApplyFeedback(data.message || '正在应用新版本...');
    } catch (err: any) {
      setErrorMsg(err?.message || '触发重启失败');
    } finally {
      setApplying(false);
    }
  };

  if (!isOpen) return null;

  const isBusy =
    task?.state === 'downloading' || task?.state === 'verifying' || task?.state === 'extracting';
  const targetExeAsset =
    info?.runtime === 'electron-portable'
      ? checkResult?.portableAsset || checkResult?.installerAsset
      : checkResult?.installerAsset || checkResult?.portableAsset;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 backdrop-blur-[2px] p-4">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl w-full max-w-2xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-stone-200 dark:border-stone-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0">
              <Download className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-stone-900 dark:text-stone-100 truncate">
                软件在线更新
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                支持秒级热更新（免卸载免重装）与完整安装包一键覆盖升级，保留所有草稿与本地配置
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
            aria-label="关闭"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Current Version & Runtime Strip */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/50 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                <span className="font-semibold text-stone-900 dark:text-stone-100 font-mono tabular-nums">
                  当前版本 v{info?.currentVersion || '1.0.0'}
                </span>
                {info?.isHotUpdated && (
                  <>
                    <span className="text-stone-300 dark:text-stone-700">·</span>
                    <span className="text-xs text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                      已热更新（底座 v{info.shellVersion}）
                    </span>
                  </>
                )}
              </div>
              <div className="text-xs text-stone-500 dark:text-stone-400 flex flex-wrap items-center gap-x-2">
                <span>{info ? RUNTIME_LABELS[info.runtime] : '检测运行环境中...'}</span>
                <span>·</span>
                <span>更新过程不改动 .env 与 .local-data 数据</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleCheckUpdate()}
              disabled={checking || loadingInfo || isBusy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 hover:bg-stone-800 dark:hover:bg-white disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              {checking ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              {checking ? '正在检查...' : '立即检查更新'}
            </button>
          </div>

          {/* Update Source Repo */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label className="font-semibold text-stone-700 dark:text-stone-300">
                GitHub 更新源仓库（格式：用户名/仓库名）
              </label>
              {info?.hasGitHubToken && (
                <span className="text-emerald-700 dark:text-emerald-400">
                  已关联本地 Git Token（支持私有仓库）
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={repoInput}
                onChange={(e) => setRepoInput(e.target.value)}
                placeholder="例如：yourname/everything-has-a-story"
                className="flex-1 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-xs font-mono text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500"
              />
              <button
                type="button"
                onClick={() => void handleCheckUpdate()}
                disabled={checking || !repoInput.trim() || isBusy}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 hover:border-amber-500/60 hover:text-amber-700 dark:hover:text-amber-400 disabled:opacity-40 whitespace-nowrap transition-colors"
              >
                保存并检查
              </button>
            </div>
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              通过 GitHub Actions 新版工作流打包的 .exe 会自动内置本仓库地址；你也可以随时在此手动指定。
            </p>
          </div>

          {/* Error Banner */}
          {(errorMsg || task?.state === 'error') && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 p-3.5 text-xs text-rose-800 dark:text-rose-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{errorMsg || task?.error}</span>
            </div>
          )}

          {/* Download / Verification / Extraction Progress */}
          {task && task.state !== 'idle' && task.state !== 'error' && (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/60 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                  {isBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin text-amber-600 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  )}
                  {task.message}
                </span>
                <span className="font-mono tabular-nums text-stone-500">
                  {task.progressPercent}%
                  {task.totalBytes > 0
                    ? ` · ${formatBytes(task.downloadedBytes)} / ${formatBytes(task.totalBytes)}`
                    : ''}
                </span>
              </div>

              <div className="h-2 rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    task.state === 'ready_restart' || task.state === 'ready_installer'
                      ? 'bg-emerald-600'
                      : 'bg-amber-600'
                  }`}
                  style={{ width: `${Math.max(4, task.progressPercent)}%` }}
                />
              </div>

              {task.checksumVerified && (
                <div className="flex items-center gap-1.5 text-2xs text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>SHA-256 完整性校验已通过</span>
                </div>
              )}

              {applyFeedback && (
                <div className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                  {applyFeedback}
                </div>
              )}

              {(task.state === 'ready_restart' || task.state === 'ready_installer') && (
                <div className="pt-1 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleApplyUpdate()}
                    disabled={applying}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-40 transition-colors whitespace-nowrap"
                  >
                    {applying ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RotateCw className="w-3.5 h-3.5" />
                    )}
                    {task.state === 'ready_restart'
                      ? '立即重启并切换至新版本'
                      : '启动新版安装程序覆盖升级'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Check Result Card */}
          {checkResult && (
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 space-y-3.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {checkResult.hasUpdate ? (
                      <span className="text-sm font-bold text-amber-700 dark:text-amber-400 font-mono tabular-nums">
                        发现新版本 v{checkResult.latestVersion}
                      </span>
                    ) : (
                      <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        当前已是最新版本（v{checkResult.currentVersion}）
                      </span>
                    )}
                    <span className="text-stone-300 dark:text-stone-700">·</span>
                    <span className="text-xs text-stone-500 font-mono tabular-nums">
                      发布于 {formatDateCn(checkResult.publishedAt)}
                    </span>
                  </div>
                  <div className="text-xs text-stone-600 dark:text-stone-400">
                    {checkResult.releaseName}
                  </div>
                </div>

                <a
                  href={checkResult.releaseUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-stone-600 dark:text-stone-300 hover:text-amber-700 dark:hover:text-amber-400 underline whitespace-nowrap"
                >
                  查看 Release 详情
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              {checkResult.releaseNotes && (
                <div className="rounded-lg bg-stone-50 dark:bg-stone-950/60 border border-stone-200/80 dark:border-stone-800 p-3 max-h-40 overflow-y-auto text-xs text-stone-700 dark:text-stone-300 whitespace-pre-wrap leading-relaxed">
                  {checkResult.releaseNotes}
                </div>
              )}

              {checkResult.hasUpdate && (
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  {checkResult.hotBundleAsset && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleStartDownload('hot_bundle')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-500 text-white disabled:opacity-40 transition-colors whitespace-nowrap"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      一键在线热更新（{formatBytes(checkResult.hotBundleAsset.size)} · 免卸载）
                    </button>
                  )}

                  {targetExeAsset && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleStartDownload('installer')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40 transition-colors whitespace-nowrap"
                    >
                      <Package className="w-3.5 h-3.5" />
                      下载完整安装包覆盖升级（{formatBytes(targetExeAsset.size)}）
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* How Future Releases Work */}
          <div className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed border-t border-stone-200 dark:border-stone-800 pt-3">
            发布新版本流程：在 GitHub 仓库的 Actions 页面运行「Build Windows Executables」工作流并填写更高版本号（如 <span className="font-mono">1.1.0</span>），或推送 <span className="font-mono">v1.1.0</span> 标签，系统会自动生成仅数 MB 的热更新包并发布到 GitHub Release，客户端点一下即可完成在线升级。
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end px-6 py-3.5 border-t border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/60 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
};
