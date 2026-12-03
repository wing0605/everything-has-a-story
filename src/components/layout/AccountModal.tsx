import React, { useState, useEffect, useRef } from 'react';
import { useStory } from '../../context/StoryContext';
import { STYLE_MODES } from '../../data/defaultData';
import { StoryStyleMode } from '../../types/story';
import {
  X,
  User,
  HardDrive,
  LogOut,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  LogIn,
  UserPlus,
  Download,
  Upload,
  KeyRound,
} from 'lucide-react';

export const AccountModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  const {
    localAccount,
    localAuthReady,
    localAccountsList,
    saveStatus,
    saveError,
    registerLocalAccount,
    loginLocalAccount,
    logoutLocalAccount,
    updateAccountProfile,
    syncNowToLocalDisk,
    exportAllWorkspaceBackup,
    importAllWorkspaceBackup,
    projects,
  } = useStory();

  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [migrateDrafts, setMigrateDrafts] = useState(true);
  const [mergeGuestDrafts, setMergeGuestDrafts] = useState(false);

  // Profile fields
  const [displayName, setDisplayName] = useState('');
  const [defaultAuthorName, setDefaultAuthorName] = useState('');
  const [defaultWeChatAccount, setDefaultWeChatAccount] = useState('');
  const [preferredMode, setPreferredMode] = useState<StoryStyleMode>('urban_realism');

  // Password change fields
  const [showPasswordChange, setShowPasswordChange] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFeedback(null);
    if (localAccount) {
      setDisplayName(localAccount.displayName || '');
      setDefaultAuthorName(localAccount.defaultAuthorName || '');
      setDefaultWeChatAccount(localAccount.defaultWeChatAccount || '');
      setPreferredMode(localAccount.preferredMode || 'urban_realism');
      setShowPasswordChange(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    } else {
      setAuthTab(localAccountsList.length > 0 ? 'login' : 'register');
    }
  }, [isOpen, localAccount, localAccountsList.length]);

  if (!isOpen) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const user = await loginLocalAccount({
        username: username.trim(),
        password,
        mergeGuestDrafts,
      });
      setPassword('');
      setFeedback({
        ok: true,
        msg: `已登录本地账号「${user.displayName || user.username}」，草稿已从本地硬盘加载。`,
      });
    } catch (err: any) {
      setFeedback({ ok: false, msg: err?.message || '登录失败' });
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      setFeedback({ ok: false, msg: '两次输入的密码不一致' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const user = await registerLocalAccount({
        username: username.trim(),
        password,
        displayName: displayName.trim() || username.trim(),
        defaultAuthorName: defaultAuthorName.trim() || username.trim(),
        defaultWeChatAccount: defaultWeChatAccount.trim() || '市井小说家',
        preferredMode,
        migrateCurrentDrafts: migrateDrafts,
      });
      setPassword('');
      setConfirmPassword('');
      setFeedback({
        ok: true,
        msg: `本地账号「${user.username}」创建成功，数据已写入本地硬盘空间。`,
      });
    } catch (err: any) {
      setFeedback({ ok: false, msg: err?.message || '创建账号失败' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!localAccount) return;
    if (showPasswordChange && newPassword) {
      if (newPassword !== confirmNewPassword) {
        setFeedback({ ok: false, msg: '两次输入的新密码不一致' });
        return;
      }
    }

    setBusy(true);
    setFeedback(null);
    try {
      await updateAccountProfile({
        displayName: displayName.trim() || localAccount.username,
        defaultAuthorName: defaultAuthorName.trim() || '老陈的生活切片',
        defaultWeChatAccount: defaultWeChatAccount.trim() || '市井小说家',
        preferredMode,
        ...(showPasswordChange && newPassword
          ? { currentPassword, newPassword }
          : {}),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setShowPasswordChange(false);
      setFeedback({ ok: true, msg: '账号资料与默认署名已保存至本地硬盘。' });
    } catch (err: any) {
      setFeedback({ ok: false, msg: err?.message || '保存设置失败' });
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await syncNowToLocalDisk();
      setFeedback({ ok: true, msg: `已将 ${projects.length} 份故事工程完整写入本地硬盘。` });
    } catch (err: any) {
      setFeedback({ ok: false, msg: err?.message || '写入本地硬盘失败' });
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await logoutLocalAccount();
      setFeedback({ ok: true, msg: '已退出本地账号，当前切换为浏览器离线草稿区。' });
    } finally {
      setBusy(false);
    }
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setFeedback(null);
    try {
      const result = await importAllWorkspaceBackup(file);
      if (result.ok) {
        setFeedback({ ok: true, msg: `成功导入并合并 ${result.count} 份本地草稿。` });
      } else {
        setFeedback({ ok: false, msg: result.error || '导入失败' });
      }
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
          <div>
            <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100 font-editorial-serif flex items-center gap-2">
              <User className="w-4 h-4 text-amber-600" />
              <span>本地创作者账号与数据管理</span>
            </h3>
            <p className="text-xs text-stone-500 mt-1">
              所有账号凭据、署名偏好与故事草稿均存储在本地硬盘与当前浏览器，不依赖 Google 服务。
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

        {!localAuthReady ? (
          <div className="py-8 text-center text-xs text-stone-500">正在检查本地账号状态...</div>
        ) : !localAccount ? (
          <div className="space-y-4">
            {/* Existing local accounts quick selector */}
            {localAccountsList.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-2xs font-medium text-stone-500">本机已创建的本地账号（点击填入账号名）：</div>
                <div className="flex flex-wrap gap-1.5">
                  {localAccountsList.map((acc) => (
                    <button
                      key={acc.uid}
                      type="button"
                      onClick={() => {
                        setAuthTab('login');
                        setUsername(acc.username);
                        setFeedback(null);
                      }}
                      className={`px-2.5 py-1 rounded-lg border text-2xs transition-colors flex items-center gap-1.5 ${
                        username === acc.username && authTab === 'login'
                          ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 font-semibold'
                          : 'border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800/60 text-stone-700 dark:text-stone-300 hover:border-amber-400'
                      }`}
                    >
                      <span>{acc.displayName || acc.username}</span>
                      <span className="text-stone-400 font-mono">@{acc.username}</span>
                      <span className="text-stone-400">({acc.storyCount}篇)</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Login / Register Tabs */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-stone-100 dark:bg-stone-800 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setAuthTab('login');
                  setFeedback(null);
                }}
                className={`py-1.5 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-all ${
                  authTab === 'login'
                    ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs'
                    : 'text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
                }`}
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>登录本地账号</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab('register');
                  setFeedback(null);
                }}
                className={`py-1.5 text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-all ${
                  authTab === 'register'
                    ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs'
                    : 'text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>注册新本地账号</span>
              </button>
            </div>

            {authTab === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-3">
                <div>
                  <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                    本地账号名
                  </label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="例如：laochen"
                    className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                    密码
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="输入本地账号密码"
                    className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                </div>

                <label className="flex items-center gap-2 text-2xs text-stone-600 dark:text-stone-400 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={mergeGuestDrafts}
                    onChange={(e) => setMergeGuestDrafts(e.target.checked)}
                    className="accent-amber-600 rounded"
                  />
                  <span>登录时将当前浏览器未归档的 {projects.length} 份草稿一并合并进此账号</span>
                </label>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-2 shadow-xs transition-colors disabled:opacity-50"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{busy ? '正在校验...' : '登录本地账号并加载草稿'}</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                      账号名（登录用）
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={32}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="2-32位字母/数字/中文"
                      className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                      创作者昵称（可选）
                    </label>
                    <input
                      type="text"
                      maxLength={60}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="例如：老陈"
                      className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                      设置密码（至少 4 位）
                    </label>
                    <input
                      type="password"
                      required
                      minLength={4}
                      maxLength={128}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="仅本地加密存储"
                      className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                      确认密码
                    </label>
                    <input
                      type="password"
                      required
                      minLength={4}
                      maxLength={128}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="再次输入密码"
                      className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-2xs text-stone-600 dark:text-stone-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={migrateDrafts}
                    onChange={(e) => setMigrateDrafts(e.target.checked)}
                    className="accent-amber-600 rounded"
                  />
                  <span>将当前浏览器中的 {projects.length} 份草稿一并迁入此本地账号</span>
                </label>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 px-4 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-2 shadow-xs transition-colors disabled:opacity-50"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{busy ? '正在创建...' : '创建本地账号并启用硬盘保存'}</span>
                </button>
              </form>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Local Account Card */}
            <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 flex items-center justify-center font-bold text-sm shrink-0">
                  {(localAccount.displayName || localAccount.username).slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                    {localAccount.displayName || localAccount.username}
                  </div>
                  <div className="text-2xs text-stone-500 font-mono truncate">@{localAccount.username} · 纯本地空间</div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleSyncNow}
                  disabled={busy || saveStatus === 'saving'}
                  className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-2xs font-medium text-stone-700 dark:text-stone-300 hover:border-amber-500 flex items-center gap-1 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3 h-3 ${saveStatus === 'saving' ? 'animate-spin text-amber-600' : ''}`} />
                  <span>写入硬盘</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={busy}
                  className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-2xs font-medium text-stone-600 dark:text-stone-400 hover:text-rose-600 flex items-center gap-1 whitespace-nowrap"
                >
                  <LogOut className="w-3 h-3" />
                  <span>退出</span>
                </button>
              </div>
            </div>

            {/* Local Disk Persistence Summary */}
            <div className="flex items-center justify-between text-2xs text-stone-500 px-1">
              <span className="flex items-center gap-1.5">
                <HardDrive className="w-3.5 h-3.5 text-amber-600" />
                <span>
                  存储状态：
                  {saveStatus === 'saved'
                    ? '所有草稿与账号均已保存在本地硬盘 (.local-data)'
                    : saveStatus === 'saving'
                    ? '正在写入本地硬盘...'
                    : saveStatus === 'error'
                    ? `写入异常（${saveError}）`
                    : '仅浏览器缓存'}
                </span>
              </span>
              <span className="font-mono tabular-nums">{projects.length} 份工程</span>
            </div>

            {/* Profile Form */}
            <form onSubmit={handleSaveProfile} className="space-y-3 pt-2 border-t border-stone-100 dark:border-stone-800">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                    创作者昵称
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                    默认创作体裁
                  </label>
                  <select
                    value={preferredMode}
                    onChange={(e) => setPreferredMode(e.target.value as StoryStyleMode)}
                    className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                  >
                    {Object.values(STYLE_MODES).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                    默认公众号名称
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={defaultWeChatAccount}
                    onChange={(e) => setDefaultWeChatAccount(e.target.value)}
                    placeholder="市井小说家"
                    className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                    默认作者署名
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={defaultAuthorName}
                    onChange={(e) => setDefaultAuthorName(e.target.value)}
                    placeholder="老陈的生活切片"
                    className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowPasswordChange((prev) => !prev)}
                  className="text-2xs text-amber-700 dark:text-amber-400 hover:underline flex items-center gap-1"
                >
                  <KeyRound className="w-3 h-3" />
                  <span>{showPasswordChange ? '收起密码修改' : '修改本地登录密码'}</span>
                </button>
              </div>

              {showPasswordChange && (
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200 dark:border-stone-800 space-y-2.5">
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="输入当前密码"
                    className="w-full px-3 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="password"
                      minLength={4}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="新密码（至少4位）"
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />
                    <input
                      type="password"
                      minLength={4}
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="确认新密码"
                      className="w-full px-3 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors disabled:opacity-50"
                >
                  {busy ? '保存中...' : '保存账号设置'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Full Workspace Local JSON Backup / Restore (always available) */}
        <div className="pt-3 border-t border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2">
          <span className="text-2xs text-stone-500">整库迁移备份（纯本地 JSON 文件）：</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exportAllWorkspaceBackup}
              className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-2xs font-medium text-stone-700 dark:text-stone-300 hover:border-amber-500 flex items-center gap-1"
            >
              <Download className="w-3 h-3 text-amber-600" />
              <span>导出全部草稿</span>
            </button>
            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-2xs font-medium text-stone-700 dark:text-stone-300 hover:border-amber-500 flex items-center gap-1"
            >
              <Upload className="w-3 h-3 text-amber-600" />
              <span>导入全库备份</span>
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportBackup}
              className="hidden"
            />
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
      </div>
    </div>
  );
};
