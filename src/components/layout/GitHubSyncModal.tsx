import React, { useState, useEffect } from 'react';
import { useStory } from '../../context/StoryContext';
import { generateWeChatInlineHtml } from '../../utils/wechatHtmlGenerator';
import {
  X,
  GitBranch,
  UploadCloud,
  DownloadCloud,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Terminal,
  Save,
  KeyRound,
  Eye,
  EyeOff,
  Trash2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

export const GitHubSyncModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  const {
    currentProject,
    projects,
    mergePulledProjects,
    gitStatus,
    refreshGitStatus,
    setSelectedGitHubRepo,
  } = useStory();

  const [remoteUrl, setRemoteUrl] = useState('');
  const [branch, setBranch] = useState('main');
  const [tokenInput, setTokenInput] = useState('');
  const [tokenUsername, setTokenUsername] = useState('');
  const [saveTokenToEnv, setSaveTokenToEnv] = useState(true);
  const [showToken, setShowToken] = useState(false);

  const [showAuthorOptions, setShowAuthorOptions] = useState(false);
  const [userName, setUserName] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [commitMessage, setCommitMessage] = useState('');

  const [isBusy, setIsBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [cmdLog, setCmdLog] = useState<string>('');

  useEffect(() => {
    if (isOpen) {
      setFeedback(null);
      setTokenInput('');
      refreshGitStatus();
    }
  }, [isOpen, refreshGitStatus]);

  useEffect(() => {
    if (gitStatus) {
      if (gitStatus.remoteUrl) setRemoteUrl(gitStatus.remoteUrl);
      if (gitStatus.branch) setBranch(gitStatus.branch);
      if (gitStatus.userName) setUserName(gitStatus.userName);
      if (gitStatus.userEmail) setUserEmail(gitStatus.userEmail);
      if (gitStatus.tokenUsername) setTokenUsername(gitStatus.tokenUsername);
    }
  }, [gitStatus]);

  if (!isOpen) return null;

  const handleSaveTokenOnly = async () => {
    if (!tokenInput.trim()) {
      setFeedback({ ok: false, msg: '请先输入临时 Token 再保存到本地 .env' });
      return;
    }
    setIsBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/git/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: tokenInput.trim(),
          tokenUsername: tokenUsername.trim(),
        }),
      });
      const data = await res.json();
      if (data.success) {
        setTokenInput('');
        await refreshGitStatus();
        setFeedback({ ok: true, msg: data.message || '临时 Token 已保存至本地 .env' });
      } else {
        setFeedback({ ok: false, msg: data.error || '保存 Token 失败' });
      }
    } catch (err: any) {
      setFeedback({ ok: false, msg: err?.message || '网络请求异常' });
    } finally {
      setIsBusy(false);
    }
  };

  const handleClearSavedToken = async () => {
    setIsBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/git/token', { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setTokenInput('');
        setTokenUsername('');
        await refreshGitStatus();
        setFeedback({ ok: true, msg: data.message || '已清除本地 .env 中保存的 Token' });
      } else {
        setFeedback({ ok: false, msg: data.error || '清除 Token 失败' });
      }
    } catch (err: any) {
      setFeedback({ ok: false, msg: err?.message || '网络请求异常' });
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfigureRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remoteUrl.trim()) {
      setFeedback({ ok: false, msg: '请输入 Git 远程仓库地址（推荐 HTTPS 地址搭配临时 Token）' });
      return;
    }
    setIsBusy(true);
    setFeedback(null);
    setCmdLog('');
    try {
      const res = await fetch('/api/git/configure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          remoteUrl: remoteUrl.trim(),
          branch: branch.trim() || 'main',
          userName: userName.trim(),
          userEmail: userEmail.trim(),
          token: tokenInput.trim() || undefined,
          tokenUsername: tokenUsername.trim() || undefined,
          saveTokenToEnv,
        }),
      });
      const data = await res.json();
      if (data.log) setCmdLog(data.log);
      if (data.success) {
        if (tokenInput.trim() && saveTokenToEnv) {
          setTokenInput('');
        }
        setSelectedGitHubRepo(remoteUrl.trim());
        await refreshGitStatus();
        setFeedback({
          ok: Boolean(data.remoteReachable),
          msg: data.message || 'Git 仓库配置已保存',
        });
      } else {
        setFeedback({ ok: false, msg: data.error || '配置 Git 仓库失败' });
      }
    } catch (err: any) {
      setFeedback({ ok: false, msg: err?.message || '网络请求异常' });
    } finally {
      setIsBusy(false);
    }
  };

  const handlePushProjects = async (targetProjects: typeof projects) => {
    if (!remoteUrl.trim()) {
      setFeedback({ ok: false, msg: '请先填写远程 Git 仓库地址。' });
      return;
    }
    setIsBusy(true);
    setFeedback(null);
    setCmdLog('');
    try {
      const items = targetProjects.map((p) => ({
        project: p,
        wechatHtml: generateWeChatInlineHtml(p),
      }));

      const res = await fetch('/api/git/push-projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          remoteUrl: remoteUrl.trim(),
          branch: branch.trim() || 'main',
          token: tokenInput.trim() || undefined,
          tokenUsername: tokenUsername.trim() || undefined,
          saveTokenToEnv,
          items,
          commitMessage:
            commitMessage.trim() ||
            `update: 同步 ${targetProjects.length} 篇公众号创作工程 (${new Date().toLocaleDateString('zh-CN')})`,
        }),
      });
      const data = await res.json();
      if (data.log) setCmdLog(data.log);
      if (data.success) {
        if (tokenInput.trim() && saveTokenToEnv) {
          setTokenInput('');
        }
        setSelectedGitHubRepo(remoteUrl.trim());
        await refreshGitStatus();
        setCommitMessage('');
        setFeedback({
          ok: true,
          msg: `推送成功！已将 ${data.syncedCount} 篇工程（正文.md、公众号排版.html、project.json 与配图）同步至远程仓库。`,
        });
      } else {
        setFeedback({ ok: false, msg: data.error || 'git push 失败' });
      }
    } catch (err: any) {
      setFeedback({ ok: false, msg: err?.message || '推送请求失败' });
    } finally {
      setIsBusy(false);
    }
  };

  const handlePullFromRepo = async () => {
    if (!remoteUrl.trim()) {
      setFeedback({ ok: false, msg: '请先填写远程 Git 仓库地址。' });
      return;
    }
    setIsBusy(true);
    setFeedback(null);
    setCmdLog('');
    try {
      const res = await fetch('/api/git/pull-projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          remoteUrl: remoteUrl.trim(),
          branch: branch.trim() || 'main',
          token: tokenInput.trim() || undefined,
          tokenUsername: tokenUsername.trim() || undefined,
          saveTokenToEnv,
        }),
      });
      const data = await res.json();
      if (data.log) setCmdLog(data.log);
      if (data.success) {
        if (tokenInput.trim() && saveTokenToEnv) {
          setTokenInput('');
        }
        await refreshGitStatus();
        const count = mergePulledProjects(data.projects || []);
        setFeedback({
          ok: true,
          msg:
            count > 0
              ? `已拉取并智能合并 ${count} 个故事工程到本地工作台。`
              : '已拉取远端最新提交，暂未发现 stories/ 目录，可先执行一次推送。',
        });
      } else {
        setFeedback({ ok: false, msg: data.error || 'git pull 失败' });
      }
    } catch (err: any) {
      setFeedback({ ok: false, msg: err?.message || '拉取请求失败' });
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl max-w-xl w-full shadow-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-stone-100 dark:border-stone-800">
          <div>
            <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 font-editorial-serif flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Git 仓库同步（临时 Token）</span>
            </h3>
            <p className="text-xs text-stone-500 mt-1">
              通过临时访问令牌同步至 GitHub / Gitee / GitLab，Token 保存在本地 .env，绝不写入 Git 仓库。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭窗口"
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-4 space-y-4 overflow-y-auto flex-1">
          {/* Quiet unboxed status summary */}
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-stone-100 dark:border-stone-800 text-xs">
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-stone-700 dark:text-stone-300">
                <span className="font-semibold">
                  {!gitStatus
                    ? '检测 Git 环境中...'
                    : gitStatus.gitAvailable
                    ? gitStatus.gitVersion
                    : '未检测到本机 Git'}
                </span>
                {gitStatus?.gitAvailable && (
                  <>
                    <span className="text-stone-300 dark:text-stone-600" aria-hidden="true">·</span>
                    <span>
                      {gitStatus.hasSavedToken
                        ? `本地 .env Token：${gitStatus.maskedToken}`
                        : '本地 .env 未保存 Token'}
                    </span>
                  </>
                )}
              </div>
              <div className="text-2xs text-stone-400 font-mono truncate">
                {gitStatus?.lastCommit
                  ? `最近提交：${gitStatus.lastCommit}`
                  : gitStatus?.envFilePath
                  ? `.env 位置：${gitStatus.envFilePath}`
                  : '同步目录：.local-data/git-sync-repo'}
              </div>
            </div>

            <button
              type="button"
              onClick={refreshGitStatus}
              className="p-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-500 hover:text-stone-900 dark:hover:text-stone-200 shrink-0"
              title="刷新状态"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Repository & Temporary Token Form */}
          <form onSubmit={handleConfigureRepo} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <div className="sm:col-span-3">
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                  远程仓库地址（HTTPS）
                </label>
                <input
                  type="text"
                  value={remoteUrl}
                  onChange={(e) => setRemoteUrl(e.target.value)}
                  placeholder="https://github.com/yourname/wechat-stories.git"
                  className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 focus:bg-white dark:focus:bg-stone-900"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                  目标分支
                </label>
                <input
                  type="text"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  placeholder="main"
                  className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 focus:bg-white dark:focus:bg-stone-900"
                />
              </div>
            </div>

            {/* Temporary Token Input */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-amber-600" />
                  <span>Git 临时访问令牌（Personal Access Token）</span>
                </label>
                {gitStatus?.hasSavedToken && (
                  <button
                    type="button"
                    onClick={handleClearSavedToken}
                    disabled={isBusy}
                    className="text-2xs text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>清除已保存 Token</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="sm:col-span-2 relative">
                  <input
                    type={showToken ? 'text' : 'password'}
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder={
                      gitStatus?.hasSavedToken
                        ? `已保存 (${gitStatus.maskedToken})，留空即复用或输入新 Token 替换`
                        : '粘贴 github_pat_... 或 ghp_... 临时 Token'
                    }
                    className="w-full pl-3 pr-9 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 focus:bg-white dark:focus:bg-stone-900"
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600"
                    title={showToken ? '隐藏 Token' : '显示 Token'}
                  >
                    {showToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>

                <div>
                  <input
                    type="text"
                    value={tokenUsername}
                    onChange={(e) => setTokenUsername(e.target.value)}
                    placeholder="用户名（GitHub 可留空）"
                    className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-2xs text-stone-500">
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={saveTokenToEnv}
                    onChange={(e) => setSaveTokenToEnv(e.target.checked)}
                    className="rounded border-stone-300 text-amber-600 focus:ring-amber-500"
                  />
                  <span>将临时 Token 保存到本地 .env（GIT_SYNC_TOKEN）</span>
                </label>

                {tokenInput.trim() && (
                  <button
                    type="button"
                    onClick={handleSaveTokenOnly}
                    disabled={isBusy}
                    className="text-amber-700 dark:text-amber-400 font-medium hover:underline whitespace-nowrap shrink-0"
                  >
                    仅保存到 .env
                  </button>
                )}
              </div>
            </div>

            {/* Collapsible Git Author Identity */}
            <div>
              <button
                type="button"
                onClick={() => setShowAuthorOptions((v) => !v)}
                className="text-2xs font-medium text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 inline-flex items-center gap-1"
              >
                <span>提交者信息（可选）</span>
                {showAuthorOptions ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {showAuthorOptions && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-2">
                  <input
                    type="text"
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    placeholder="Git 提交用户名（例如：老陈）"
                    className="w-full px-3 py-1.5 text-xs bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none"
                  />
                  <input
                    type="text"
                    value={userEmail}
                    onChange={(e) => setUserEmail(e.target.value)}
                    placeholder="Git 提交邮箱（you@example.com）"
                    className="w-full px-3 py-1.5 text-xs font-mono bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none"
                  />
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={isBusy || !gitStatus?.gitAvailable || !remoteUrl.trim()}
              className="w-full py-2 px-3 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5 text-amber-600" />
              <span>{isBusy ? '正在测试连通性...' : '保存配置并测试远端连通性'}</span>
            </button>
          </form>

          {/* Commit & Sync Actions */}
          <div className="space-y-2.5 pt-3 border-t border-stone-100 dark:border-stone-800">
            <input
              type="text"
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              placeholder="提交说明（可选，例如：feat: 完成第 2 稿润色与微信排版）"
              className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handlePushProjects([currentProject])}
                disabled={isBusy || !gitStatus?.gitAvailable || !remoteUrl.trim()}
                className="py-2.5 px-3 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                <span>推送当前故事</span>
              </button>

              <button
                type="button"
                onClick={() => handlePushProjects(projects)}
                disabled={isBusy || !gitStatus?.gitAvailable || !remoteUrl.trim()}
                className="py-2.5 px-3 bg-stone-900 dark:bg-stone-100 hover:opacity-90 text-white dark:text-stone-900 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                <span>全量推送 ({projects.length})</span>
              </button>

              <button
                type="button"
                onClick={handlePullFromRepo}
                disabled={isBusy || !gitStatus?.gitAvailable || !remoteUrl.trim()}
                className="py-2.5 px-3 border border-stone-200 dark:border-stone-700 hover:border-amber-500 text-stone-700 dark:text-stone-200 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <DownloadCloud className="w-3.5 h-3.5 text-amber-600" />
                <span>拉取恢复</span>
              </button>
            </div>
          </div>

          {feedback && (
            <div
              className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-start gap-2 ${
                feedback.ok
                  ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300'
                  : 'bg-rose-50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-300'
              }`}
            >
              {feedback.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span className="leading-relaxed">{feedback.msg}</span>
            </div>
          )}

          {cmdLog && (
            <div className="space-y-1">
              <div className="text-2xs font-medium text-stone-500 flex items-center gap-1">
                <Terminal className="w-3 h-3" />
                <span>执行日志（已自动隐藏敏感令牌）</span>
              </div>
              <pre className="p-3 rounded-xl bg-stone-950 text-stone-200 text-[11px] font-mono leading-relaxed overflow-x-auto max-h-36 whitespace-pre-wrap break-all">
                {cmdLog}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
