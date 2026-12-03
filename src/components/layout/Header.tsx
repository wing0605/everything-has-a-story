import React from 'react';
import { useStory } from '../../context/StoryContext';
import {
  PlusCircle,
  FolderOpen,
  Moon,
  Sun,
  Sliders,
  GitBranch,
  User,
} from 'lucide-react';

export const Header: React.FC<{
  onToggleDrafts: () => void;
  onOpenApiConfig: () => void;
  onOpenGitHubSync: () => void;
  onOpenAccount: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
}> = ({
  onToggleDrafts,
  onOpenApiConfig,
  onOpenGitHubSync,
  onOpenAccount,
  isDark,
  onToggleTheme,
}) => {
  const {
    activeStep,
    setActiveStep,
    createNewProject,
    localAccount,
    saveStatus,
    githubAuthMode,
  } = useStory();

  const navSteps = [
    { step: 1, label: '01 热点改编' },
    { step: 2, label: '02 故事打磨' },
    { step: 3, label: '03 封面插图' },
    { step: 4, label: '04 微信排版' },
    { step: 5, label: '05 发布归档' },
  ];

  return (
    <header className="sticky top-0 z-40 bg-stone-50/95 dark:bg-stone-950/95 backdrop-blur-md border-b border-stone-200/80 dark:border-stone-800/80 px-4 lg:px-6 py-2.5 transition-colors shrink-0">
      <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-4">
        {/* Zone 1: Single wordmark */}
        <button
          onClick={() => setActiveStep(1)}
          className="text-base lg:text-lg font-bold tracking-tight text-stone-900 dark:text-stone-100 font-editorial-serif whitespace-nowrap shrink-0 hover:text-amber-700 transition-colors"
        >
          万物皆可故事
        </button>

        {/* Zone 2: 5 concise single-line pipeline links */}
        <nav className="hidden lg:flex items-center gap-1 text-xs font-medium text-stone-600 dark:text-stone-400 shrink-0">
          {navSteps.map((item) => {
            const isActive = activeStep === item.step;
            return (
              <button
                key={item.step}
                onClick={() => setActiveStep(item.step)}
                className={`px-2.5 py-1.5 rounded-lg whitespace-nowrap shrink-0 transition-all ${
                  isActive
                    ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900 font-semibold shadow-xs'
                    : 'hover:text-stone-900 dark:hover:text-stone-100 hover:bg-stone-100 dark:hover:bg-stone-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Compact utility triggers + 1 primary action */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={onOpenAccount}
            className="px-2.5 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-300 hover:text-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg hover:border-amber-500/60 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
            title="本地创作者账号与硬盘持久化"
          >
            <User className="w-3.5 h-3.5 text-amber-600" />
            <span className="hidden sm:inline max-w-[84px] truncate">
              {localAccount ? localAccount.displayName || localAccount.username : '本地账号'}
            </span>
            {localAccount && (
              <span className="hidden xl:inline text-2xs text-stone-400">
                {saveStatus === 'saving'
                  ? '· 保存中'
                  : saveStatus === 'saved'
                  ? '· 本地已存'
                  : saveStatus === 'error'
                  ? '· 保存异常'
                  : ''}
              </span>
            )}
          </button>

          <button
            onClick={onOpenGitHubSync}
            className="px-2.5 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-300 hover:text-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg hover:border-amber-500/60 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
            title="GitHub 私有仓库在线更新"
          >
            <GitBranch className={`w-3.5 h-3.5 ${githubAuthMode !== 'none' ? 'text-emerald-600' : 'text-amber-600'}`} />
            <span className="hidden xl:inline">GitHub 同步</span>
          </button>

          <button
            onClick={onOpenApiConfig}
            className="px-2.5 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-300 hover:text-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg hover:border-stone-300 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
            title="通用 API 接口配置"
          >
            <Sliders className="w-3.5 h-3.5 text-amber-600" />
            <span className="hidden md:inline">接口</span>
          </button>

          <button
            onClick={onToggleDrafts}
            className="px-2.5 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-300 hover:text-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg hover:border-stone-300 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
            title="查看所有历史草稿"
          >
            <FolderOpen className="w-3.5 h-3.5 text-amber-600" />
            <span className="hidden sm:inline">草稿箱</span>
          </button>

          <button
            onClick={onToggleTheme}
            className="p-1.5 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 rounded-lg border border-stone-200 dark:border-stone-800 transition-colors shrink-0"
            title={isDark ? '切换至亮色暖纸模式' : '切换至暗色夜读模式'}
          >
            {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
          </button>

          <button
            onClick={() => createNewProject()}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-500 rounded-lg shadow-xs transition-all whitespace-nowrap shrink-0"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>新建故事</span>
          </button>
        </div>
      </div>
    </header>
  );
};
