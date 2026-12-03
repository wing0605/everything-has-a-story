import React, { useState, useEffect, useCallback } from 'react';
import { useStory } from '../../context/StoryContext';
import { GitHubRepoItem } from '../../types/story';
import { generateWeChatInlineHtml } from '../../utils/wechatHtmlGenerator';
import {
  X,
  Lock,
  GitBranch,
  UploadCloud,
  DownloadCloud,
  Plus,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  ExternalLink,
  LogOut,
} from 'lucide-react';

export const GitHubSyncModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  const {
    currentProject,
    projects,
    mergePulledProjects,
    githubSessionToken,
    githubUser,
    githubAuthMode,
    githubOAuthConfigured,
    githubHasServerToken,
    githubCallbackUrl,
    selectedGitHubRepo,
    setSelectedGitHubRepo,
    refreshGitHubStatus,
    connectGitHubOAuth,
    disconnectGitHub,
  } = useStory();

  const [repos, setRepos] = useState<GitHubRepoItem[]>([]);
  const [newRepoName, setNewRepoName] = useState('wechat-stories-private');
  const [commitMessage, setCommitMessage] = useState('');
  const [isLoadingRepos, setIsLoadingRepos] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [copiedCallback, setCopiedCallback] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (githubSessionToken) {
      h['Authorization'] = `Bearer ${githubSessionToken}`;
    }
    return h;
  }, [githubSessionToken]);

  const loadRepos = useCallback(async () => {
    if (githubAuthMode === 'none') return;
    setIsLoadingRepos(true);
    try {
      const res = await fetch('/api/github/repos', { headers: authHeaders() });
      const data = await res.json();
      if (data.success && Array.isArray(data.repos)) {
        setRepos(data.repos);
        if (!selectedGitHubRepo && data.repos.length > 0) {
          const privateFirst = data.repos.find((r: GitHubRepoItem) => r.private) || data.repos[0];
          setSelectedGitHubRepo(privateFirst.fullName);
        }
      }
    } catch (err) {
      console.warn('Load repos error:', err);
    } finally {
      setIsLoadingRepos(false);
    }
  }, [authHeaders, githubAuthMode, selectedGitHubRepo, setSelectedGitHubRepo]);

  useEffect(() => {
    if (isOpen) {
      setFeedback(null);
      refreshGitHubStatus();
      if (githubAuthMode !== 'none') {
        loadRepos();
      }
    }
  }, [isOpen, githubAuthMode]);

  if (!isOpen) return null;

  const isConnected = githubAuthMode !== 'none';

  const handleConnectOAuth = async () => {
    setIsBusy(true);
    setFeedback(null);
    const res = await connectGitHubOAuth();
    if (res.ok) {
      setFeedback({ ok: true, msg: 'GitHub 授权成功！正在加载你的私有仓库列表。' });
      await loadRepos();
    } else {
      setFeedback({ ok: false, msg: res.error || '连接 GitHub 失败' });
    }
    setIsBusy(false);
  };

  const handleCreatePrivateRepo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRepoName.trim()) return;
    setIsBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/github/create-repo', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          name: newRepoName.trim(),
          description: '万物皆可故事 · 公众号全流程创作草稿与排版私有备份仓库',
        }),
      });
      const data = await res.json();
      if (data.success && data.repo) {
        setRepos((prev) => [data.repo, ...prev.filter((r) => r.fullName !== data.repo.fullName)]);
        setSelectedGitHubRepo(data.repo.fullName);
        setFeedback({ ok: true, msg: `已成功创建私有仓库：${data.repo.fullName}` });
      } else {
        setFeedback({ ok: false, msg: data.error || '创建私有仓库失败' });
      }
    } catch (err: any) {
      setFeedback({ ok: false, msg: err?.message || '网络请求异常' });
    } finally {
      setIsBusy(false);
    }
  };

  const handlePushProjects = async (targetProjects: typeof projects) => {
    if (!selectedGitHubRepo) {
      setFeedback({ ok: false, msg: '请先选择或创建一个目标私有仓库。' });
      return;
    }
    setIsBusy(true);
    setFeedback(null);
    try {
      const items = targetProjects.map((p) => {
        // Strip base64 images inside project.json if excessively large so GitHub Contents API stays snappy
        const slimProject = {
          ...p,
          illustrations: (p.illustrations || []).map((ill) => ({
            ...ill,
            generatedImageUrl:
              ill.generatedImageUrl && ill.generatedImageUrl.length > 350000
                ? ''
                : ill.generatedImageUrl,
          })),
        };
        return {
          project: slimProject,
          wechatHtml: generateWeChatInlineHtml(p),
        };
      });

      const res = await fetch('/api/github/sync-project', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          repoFullName: selectedGitHubRepo,
          items,
          commitMessage:
            commitMessage.trim() ||
            `update: 同步 ${targetProjects.length} 篇公众号创作工程 (${new Date().toLocaleDateString('zh-CN')})`,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({
          ok: true,
          msg: `在线更新成功！已将 ${data.syncedCount} 个故事工程（正文 Markdown、微信排版 HTML 与快照 JSON）推送至 ${selectedGitHubRepo}。`,
        });
        setCommitMessage('');
      } else {
        setFeedback({ ok: false, msg: data.error || '推送更新失败' });
      }
    } catch (err: any) {
      setFeedback({ ok: false, msg: err?.message || '同步请求失败' });
    } finally {
      setIsBusy(false);
    }
  };

  const handlePullFromRepo = async () => {
    if (!selectedGitHubRepo) {
      setFeedback({ ok: false, msg: '请先选择要拉取的仓库。' });
      return;
    }
    setIsBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/github/pull-projects', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ repoFullName: selectedGitHubRepo }),
      });
      const data = await res.json();
      if (data.success) {
        const count = mergePulledProjects(data.projects || []);
        setFeedback({
          ok: true,
          msg:
            count > 0
              ? `已从 ${selectedGitHubRepo} 拉取并智能合并 ${count} 个在线故事工程。`
              : `仓库 ${selectedGitHubRepo} 中暂未找到 stories/ 备份目录，可先执行一次推送。`,
        });
      } else {
        setFeedback({ ok: false, msg: data.error || '拉取恢复失败' });
      }
    } catch (err: any) {
      setFeedback({ ok: false, msg: err?.message || '拉取请求失败' });
    } finally {
      setIsBusy(false);
    }
  };

  const copyCallback = () => {
    if (!githubCallbackUrl) return;
    navigator.clipboard.writeText(githubCallbackUrl);
    setCopiedCallback(true);
    setTimeout(() => setCopiedCallback(false), 1800);
  };

  const selectedRepoObj = repos.find((r) => r.fullName === selectedGitHubRepo);

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
          <div>
            <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100 font-editorial-serif flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-amber-600" />
              <span>GitHub 私有仓库与在线更新</span>
            </h3>
            <p className="text-xs text-stone-500 mt-1">
              直接通过 GitHub API 创建私有备份仓库，在线推送 Markdown 正文、微信 HTML 排版及项目快照。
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

        {/* Connection Section */}
        {!isConnected ? (
          <div className="space-y-3">
            <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200 dark:border-stone-800 space-y-2.5 text-xs text-stone-600 dark:text-stone-300">
              <div className="font-semibold text-stone-900 dark:text-stone-100">连接你的 GitHub 账号</div>
              <p className="leading-relaxed">
                授权后即可在工作台内一键创建私有（Private）仓库并随时在线更新故事草稿。凭据仅保存在服务端会话或 AI Studio Secrets 中。
              </p>

              {githubCallbackUrl && (
                <div className="p-2.5 rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 space-y-1">
                  <div className="text-2xs text-stone-400">GitHub OAuth App 回调地址（Authorization callback URL）：</div>
                  <div className="flex items-center justify-between gap-2">
                    <code className="text-2xs font-mono text-stone-700 dark:text-stone-300 break-all">
                      {githubCallbackUrl}
                    </code>
                    <button
                      type="button"
                      onClick={copyCallback}
                      className="p-1 text-stone-400 hover:text-amber-600 shrink-0"
                      title="复制回调地址"
                    >
                      {copiedCallback ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              )}

              {!githubOAuthConfigured && !githubHasServerToken && (
                <p className="text-2xs text-amber-700 dark:text-amber-400">
                  提示：请先在 AI Studio 右侧「Settings &gt; Secrets」配置 `GITHUB_CLIENT_ID` 与 `GITHUB_CLIENT_SECRET`（或单人模式直接配置 `GITHUB_TOKEN`）。
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={handleConnectOAuth}
              disabled={isBusy}
              className="w-full py-2.5 px-4 bg-stone-900 dark:bg-stone-100 hover:bg-stone-800 dark:hover:bg-stone-200 text-white dark:text-stone-900 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              <GitBranch className="w-4 h-4" />
              <span>{isBusy ? '正在授权...' : '使用 GitHub OAuth 登录连接'}</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Connected User Header */}
            <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {githubUser?.avatarUrl && (
                  <img
                    src={githubUser.avatarUrl}
                    alt={githubUser.login}
                    className="w-8 h-8 rounded-full border border-stone-200 dark:border-stone-700 shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                    {githubUser?.name || githubUser?.login || 'GitHub 已连接'}
                  </div>
                  <div className="text-2xs text-stone-500">
                    {githubUser?.login ? `@${githubUser.login} · ` : ''}
                    {githubAuthMode === 'oauth' ? 'OAuth 授权会话' : 'Secrets 令牌模式'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={loadRepos}
                  disabled={isLoadingRepos}
                  className="p-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-500 hover:text-stone-900"
                  title="刷新仓库列表"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingRepos ? 'animate-spin' : ''}`} />
                </button>
                {githubAuthMode === 'oauth' && (
                  <button
                    type="button"
                    onClick={disconnectGitHub}
                    className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-2xs text-stone-600 dark:text-stone-400 hover:text-rose-600 flex items-center gap-1"
                  >
                    <LogOut className="w-3 h-3" />
                    <span>断开</span>
                  </button>
                )}
              </div>
            </div>

            {/* Create New Private Repository */}
            <form onSubmit={handleCreatePrivateRepo} className="space-y-2">
              <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-amber-600" />
                <span>创建新的 GitHub 私有仓库</span>
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newRepoName}
                  onChange={(e) => setNewRepoName(e.target.value)}
                  placeholder="wechat-stories-private"
                  className="flex-1 px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
                <button
                  type="submit"
                  disabled={isBusy || !newRepoName.trim()}
                  className="px-3.5 py-2 bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-semibold rounded-lg hover:opacity-90 flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>创建私有库</span>
                </button>
              </div>
            </form>

            {/* Select Target Private Repo */}
            <div className="space-y-2 pt-2 border-t border-stone-100 dark:border-stone-800">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                  选择同步目标仓库
                </label>
                {selectedRepoObj?.htmlUrl && (
                  <a
                    href={selectedRepoObj.htmlUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-2xs text-amber-700 dark:text-amber-400 hover:underline flex items-center gap-1"
                  >
                    <span>在 GitHub 查看</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <select
                value={selectedGitHubRepo}
                onChange={(e) => setSelectedGitHubRepo(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
              >
                <option value="">-- 请选择仓库 --</option>
                {repos.map((r) => (
                  <option key={r.id} value={r.fullName}>
                    {r.private ? '[私有] ' : '[公开] '}
                    {r.fullName}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                placeholder="提交说明（可选，例如：完成第2稿去AI味润色与排版）"
                className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            </div>

            {/* Online Update Actions */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => handlePushProjects([currentProject])}
                disabled={isBusy || !selectedGitHubRepo}
                className="py-2.5 px-3 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition-colors disabled:opacity-50"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                <span>推送当前故事</span>
              </button>

              <button
                type="button"
                onClick={() => handlePushProjects(projects)}
                disabled={isBusy || !selectedGitHubRepo}
                className="py-2.5 px-3 bg-stone-900 dark:bg-stone-100 hover:opacity-90 text-white dark:text-stone-900 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                <span>全量更新 ({projects.length})</span>
              </button>

              <button
                type="button"
                onClick={handlePullFromRepo}
                disabled={isBusy || !selectedGitHubRepo}
                className="py-2.5 px-3 border border-stone-200 dark:border-stone-700 hover:border-amber-500 text-stone-700 dark:text-stone-200 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <DownloadCloud className="w-3.5 h-3.5 text-amber-600" />
                <span>从仓库拉取恢复</span>
              </button>
            </div>
          </div>
        )}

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
      </div>
    </div>
  );
};
