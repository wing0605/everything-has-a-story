import React from 'react';
import { useStory } from '../../context/StoryContext';
import {
  PlusCircle,
  FolderOpen,
  Moon,
  Sun,
  KeyRound,
  GitBranch,
  Zap,
  HelpCircle,
  BarChart3,
  FileUp,
  Download,
  PanelLeft,
} from 'lucide-react';

export const Header: React.FC<{
  onToggleSidebar: () => void;
  isSidebarCollapsed?: boolean;
  onToggleDrafts: () => void;
  onOpenApiConfig: () => void;
  onOpenUsage: () => void;
  onOpenGitHubSync: () => void;
  onOpenQuickDraft: () => void;
  onOpenImportDoc: () => void;
  onOpenUpdate: () => void;
  availableUpdateVersion?: string | null;
  onOpenOnboarding: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
}> = ({
  onToggleSidebar,
  isSidebarCollapsed,
  onToggleDrafts,
  onOpenApiConfig,
  onOpenUsage,
  onOpenGitHubSync,
  onOpenQuickDraft,
  onOpenImportDoc,
  onOpenUpdate,
  availableUpdateVersion,
  onOpenOnboarding,
  isDark,
  onToggleTheme,
}) => {
  const {
    activeStep,
    setActiveStep,
    createNewProject,
    gitStatus,
    apiConfig,
    isProMode,
    setIsProMode,
  } = useStory();

  const navSteps = [
    { step: 1, label: '01 选题' },
    { step: 2, label: '02 成稿' },
    { step: 3, label: '03 配图' },
    { step: 4, label: '04 排版' },
    { step: 5, label: '05 发布' },
  ];

  return (
    <header className="sticky top-0 z-40 bg-stone-50/95 dark:bg-stone-950/95 backdrop-blur-md border-b border-stone-200/80 dark:border-stone-800/80 px-3 sm:px-4 lg:px-5 py-2 transition-colors shrink-0">
      <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2">
        {/* Zone 1: Sidebar toggle + Brand icon + wordmark */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink-0">
          <button
            type="button"
            onClick={onToggleSidebar}
            className="p-1.5 text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 rounded-lg border border-stone-200 dark:border-stone-800 hover:border-amber-500/60 transition-colors shrink-0"
            title={isSidebarCollapsed ? '展开左侧工具栏' : '收起/展开左侧工具栏'}
            aria-label="切换左侧工具栏"
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          <button
            onClick={() => setActiveStep(1)}
            className="flex items-center gap-2 text-sm sm:text-base lg:text-lg font-bold tracking-tight text-stone-900 dark:text-stone-100 font-editorial-serif whitespace-nowrap shrink-0 hover:text-amber-700 transition-colors"
          >
            <img
              src="/app-icon.png"
              alt="万物皆可故事图标"
              className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg shadow-2xs shrink-0"
              referrerPolicy="no-referrer"
            />
            <span>万物皆可故事</span>
          </button>
        </div>

        {/* Zone 2: 5 concise single-line pipeline links (only on wide >= 1280px; narrower windows use the dedicated step strip below) */}
        <nav className="hidden xl:flex items-center gap-0.5 text-xs font-medium text-stone-600 dark:text-stone-400 shrink-0">
          {navSteps.map((item) => {
            const isActive = activeStep === item.step;
            return (
              <button
                key={item.step}
                onClick={() => setActiveStep(item.step)}
                className={`px-2 py-1.5 rounded-lg whitespace-nowrap shrink-0 transition-all ${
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

        {/* Zone 3: Responsive utility triggers + primary CTA (never clips horizontally) */}
        <div className="flex flex-wrap items-center justify-end gap-1.5 min-w-0">
          {/* Beginner / Pro Mode Toggle */}
          <button
            type="button"
            onClick={() => setIsProMode(!isProMode)}
            title={isProMode ? '当前为专业模式，点击切回极简新手模式' : '当前为新手模式，点击展开 Git/细纲等专业功能'}
            className={`px-2 py-1.5 text-2xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              isProMode
                ? 'border-stone-700 bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                : 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
            }`}
          >
            {isProMode ? '专业版' : '新手版'}
          </button>

          <button
            onClick={onOpenApiConfig}
            className="px-2 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-300 hover:text-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg hover:border-amber-500/60 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
            title="填写或切换 AI 接口密钥"
          >
            <KeyRound className={`w-3.5 h-3.5 ${apiConfig.apiKey ? 'text-emerald-600' : 'text-amber-600'}`} />
            <span className="hidden md:inline">{apiConfig.apiKey ? 'AI 已就绪' : 'AI 密钥'}</span>
          </button>

          <button
            onClick={onOpenUsage}
            className="p-1.5 text-stone-600 hover:text-amber-700 dark:text-stone-400 dark:hover:text-amber-400 rounded-lg border border-stone-200 dark:border-stone-800 hover:border-amber-500/60 transition-colors shrink-0"
            title="查看 AI Token 用量、生图费用与账号余额"
          >
            <BarChart3 className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={onOpenImportDoc}
            className="px-2 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-300 hover:text-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg hover:border-amber-500/60 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
            title="导入已写好的 Word / Markdown / TXT / HTML 文档或粘贴文章"
          >
            <FileUp className="w-3.5 h-3.5 text-amber-600" />
            <span className="hidden lg:inline">导入文档</span>
          </button>

          <button
            onClick={onToggleDrafts}
            className="px-2 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-300 hover:text-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg hover:border-stone-300 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
            title="查看所有历史草稿"
          >
            <FolderOpen className="w-3.5 h-3.5 text-amber-600" />
            <span className="hidden md:inline">草稿箱</span>
          </button>

          {isProMode && (
            <button
              onClick={onOpenGitHubSync}
              className="px-2 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-300 hover:text-stone-900 border border-stone-200 dark:border-stone-800 rounded-lg hover:border-amber-500/60 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              title="本地 Git 仓库命令同步"
            >
              <GitBranch className={`w-3.5 h-3.5 ${gitStatus?.remoteUrl ? 'text-emerald-600' : 'text-amber-600'}`} />
              <span className="hidden 2xl:inline">Git 同步</span>
            </button>
          )}

          <button
            onClick={onOpenUpdate}
            className={`px-2 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              availableUpdateVersion
                ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 font-semibold'
                : 'text-stone-700 dark:text-stone-300 hover:text-amber-700 dark:hover:text-amber-400 border-stone-200 dark:border-stone-800 hover:border-amber-500/60'
            }`}
            title={availableUpdateVersion ? `发现新版本 v${availableUpdateVersion}，点击在线更新` : '检查软件在线更新'}
          >
            <Download className="w-3.5 h-3.5 text-amber-600" />
            <span className="hidden sm:inline">
              {availableUpdateVersion ? `新版 v${availableUpdateVersion}` : '更新'}
            </span>
          </button>

          <button
            onClick={onOpenOnboarding}
            className="p-1.5 text-stone-500 hover:text-amber-700 dark:text-stone-400 dark:hover:text-amber-400 rounded-lg border border-stone-200 dark:border-stone-800 transition-colors shrink-0"
            title="新手 3 步使用指南"
          >
            <HelpCircle className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={onToggleTheme}
            className="p-1.5 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 rounded-lg border border-stone-200 dark:border-stone-800 transition-colors shrink-0"
            title={isDark ? '切换至亮色暖纸模式' : '切换至暗色夜读模式'}
          >
            {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
          </button>

          <button
            onClick={onOpenQuickDraft}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-500 rounded-lg shadow-xs transition-all whitespace-nowrap shrink-0"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>一句话出稿</span>
          </button>

          <button
            onClick={() => createNewProject()}
            className="hidden sm:flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 rounded-lg transition-all whitespace-nowrap shrink-0"
            title="新建空白文章草稿"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span className="hidden 2xl:inline">新建</span>
          </button>
        </div>
      </div>
    </header>
  );
};
