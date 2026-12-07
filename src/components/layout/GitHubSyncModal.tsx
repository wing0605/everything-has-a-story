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
  FolderGit2,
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
  const [userName, setUserName] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [commitMessage, setCommitMessage] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [cmdLog, setCmdLog] = useState<string>('');

  useEffect(() => {
    if (isOpen) {
      setFeedback(null);
      refreshGitStatus();
    }
  }, [isOpen, refreshGitStatus]);

  useEffect(() => {
    if (gitStatus) {
      if (gitStatus.remoteUrl) setRemoteUrl(gitStatus.remoteUrl);
      if (gitStatus.branch) setBranch(gitStatus.branch);
      if (gitStatus.userName) setUserName(gitStatus.userName);
      if (gitStatus.userEmail) setUserEmail(gitStatus.userEmail);
    }
  }, [gitStatus]);

  if (!isOpen) return null;

  const handleConfigureRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!remoteUrl.trim()) {
      setFeedback({ ok: false, msg: '请输入 Git 远程仓库地址（SSH 或 HTTPS）' });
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
        }),
      });
      const data = await res.json();
      if (data.log) setCmdLog(data.log);
      if (data.success) {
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
      setFeedback({ ok: false, msg: '请先填写并绑定远程 Git 仓库地址。' });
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
          items,
          commitMessage:
            commitMessage.trim() ||
            `update: 同步 ${targetProjects.length} 篇公众号创作工程 (${new Date().toLocaleDateString('zh-CN')})`,
        }),
      });
      const data = await res.json();
      if (data.log) setCmdLog(data.log);
      if (data.success) {
        setSelectedGitHubRepo(remoteUrl.trim());
        await refreshGitStatus();
        setCommitMessage('');
        setFeedback({
          ok: true,
          msg: `Git 推送成功！已通过本地 git 命令将 ${data.syncedCount} 篇工程（正文.md、公众号排版.html、project.json 与配图）推送至远端仓库。`,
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
        }),
      });
      const data = await res.json();
      if (data.log) setCmdLog(data.log);
      if (data.success) {
        await refreshGitStatus();
        const count = mergePulledProjects(data.projects || []);
        setFeedback({
          ok: true,
          msg:
            count > 0
              ? `已通过 git pull 拉取并智能合并 ${count} 个故事工程到本地工作台。`
              : '已拉取远端仓库最新提交，暂未发现 stories/ 备份目录，可先执行一次推送。',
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
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
          <div>
            <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100 font-editorial-serif flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-amber-600" />
              <span>Git 仓库命令行同步（免 OAuth）</span>
            </h3>
            <p className="text-xs text-stone-500 mt-1">
              直接调用本机 `git` 命令（复用本机 SSH Key / Git 凭据），支持推送到任意 GitHub / Gitee / GitLab 私有仓库。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Git Environment Status */}
        <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <FolderGit2
              className={`w-5 h-5 shrink-0 ${
                gitStatus?.gitAvailable ? 'text-emerald-600' : 'text-rose-500'
              }`}
            />
            <div className="min-w-0">
              <div className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                {!gitStatus
                  ? '正在检测服务器 Git 环境（或 /api/git/status 暂不可达）...'
                  : gitStatus.gitAvailable
                  ? `${gitStatus.gitVersion} · ${gitStatus.initialized ? `已初始化 (${gitStatus.branch})` : '待绑定远端'}`
                  : '未检测到服务器 git 命令，请先在服务器安装 Git'}
              </div>
              <div className="text-2xs text-stone-500 font-mono truncate">
                {gitStatus?.lastCommit
                  ? `最近提交：${gitStatus.lastCommit}`
                  : `本地同步目录：${gitStatus?.repoPath || '.local-data/git-sync-repo'}`}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={refreshGitStatus}
            className="p-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-500 hover:text-stone-900 shrink-0"
            title="刷新 Git 状态"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Remote Repository Configuration */}
        <form onSubmit={handleConfigureRepo} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <div className="sm:col-span-3">
              <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                Git 远程仓库地址（SSH 或 HTTPS）
              </label>
              <input
                type="text"
                value={remoteUrl}
                onChange={(e) => setRemoteUrl(e.target.value)}
                placeholder="git@github.com:yourname/wechat-stories.git"
                className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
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
                className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="text-2xs font-medium text-stone-500 block mb-1">
                Git 提交用户名（可选，默认沿用全局配置）
              </label>
              <input
                type="text"
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                placeholder="例如：老陈"
                className="w-full px-3 py-1.5 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none"
              />
            </div>
            <div>
              <label className="text-2xs font-medium text-stone-500 block mb-1">
                Git 提交邮箱（可选）
              </label>
              <input
                type="text"
                value={userEmail}
                onChange={(e) => setUserEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3 py-1.5 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isBusy || !gitStatus?.gitAvailable || !remoteUrl.trim()}
            className="w-full py-2 px-3 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5 text-amber-600" />
            <span>{isBusy ? '正在检查远端...' : '保存仓库地址并测试连通性'}</span>
          </button>
        </form>

        {/* Commit & Sync Actions */}
        <div className="space-y-2.5 pt-2 border-t border-stone-100 dark:border-stone-800">
          <input
            type="text"
            value={commitMessage}
            onChange={(e) => setCommitMessage(e.target.value)}
            placeholder="Commit 说明（可选，例如：feat: 完成第2稿润色与微信排版）"
            className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => handlePushProjects([currentProject])}
              disabled={isBusy || !gitStatus?.gitAvailable || !remoteUrl.trim()}
              className="py-2.5 px-3 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition-colors disabled:opacity-50"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>推送当前故事</span>
            </button>

            <button
              type="button"
              onClick={() => handlePushProjects(projects)}
              disabled={isBusy || !gitStatus?.gitAvailable || !remoteUrl.trim()}
              className="py-2.5 px-3 bg-stone-900 dark:bg-stone-100 hover:opacity-90 text-white dark:text-stone-900 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>全量推送 ({projects.length})</span>
            </button>

            <button
              type="button"
              onClick={handlePullFromRepo}
              disabled={isBusy || !gitStatus?.gitAvailable || !remoteUrl.trim()}
              className="py-2.5 px-3 border border-stone-200 dark:border-stone-700 hover:border-amber-500 text-stone-700 dark:text-stone-200 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <DownloadCloud className="w-3.5 h-3.5 text-amber-600" />
              <span>git pull 拉取恢复</span>
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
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
            <div className="text-2xs font-semibold text-stone-500 flex items-center gap-1">
              <Terminal className="w-3 h-3" />
              <span>Git 命令执行日志</span>
            </div>
            <pre className="p-3 rounded-xl bg-stone-950 text-stone-200 text-[11px] font-mono leading-relaxed overflow-x-auto max-h-40 whitespace-pre-wrap break-all">
              {cmdLog}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};
