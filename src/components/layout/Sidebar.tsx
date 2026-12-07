import React from 'react';
import { useStory } from '../../context/StoryContext';
import { STYLE_MODES } from '../../data/defaultData';
import {
  Globe,
  Feather,
  Image as ImageIcon,
  Layout,
  PackageCheck,
  CheckCircle2,
  RotateCcw,
  Bookmark,
  Server,
  GitBranch,
  Sparkles,
} from 'lucide-react';

export const Sidebar: React.FC<{
  onOpenApiConfig?: () => void;
  onOpenGitHubSync?: () => void;
  onOpenPersona?: () => void;
}> = ({ onOpenApiConfig, onOpenGitHubSync, onOpenPersona }) => {
  const {
    currentProject,
    activeStep,
    setActiveStep,
    resetToDemo,
    apiConfig,
    selectedGitHubRepo,
    isProMode,
    persona,
  } = useStory();

  const draft = currentProject.storyDraft;
  const illustrations = currentProject.illustrations || [];
  const generatedCount = illustrations.filter((i) => i.generatedImageUrl).length;
  const modeMeta = STYLE_MODES[currentProject.styleMode || 'urban_realism'];

  const steps = [
    {
      num: 1,
      title: '热点捕手与风格改编',
      subtitle: `${modeMeta.shortLabel} · 3视角`,
      icon: Globe,
      isDone: !!currentProject.adaptation.selectedAngle,
    },
    {
      num: 2,
      title: '成稿与公众号习作',
      subtitle: `${draft.wordCount || 0}字 · 钩子呼吸感`,
      icon: Feather,
      isDone: (draft.wordCount || 0) >= 300,
    },
    {
      num: 3,
      title: '封面与内文插图',
      subtitle: `${generatedCount}/${illustrations.length} 张 · 2.35:1`,
      icon: ImageIcon,
      isDone: generatedCount > 0,
    },
    {
      num: 4,
      title: '微信公众号排版',
      subtitle: '3主题 · 手机拟真预览',
      icon: Layout,
      isDone: true,
    },
    {
      num: 5,
      title: '发布体检与归档',
      subtitle: '标题公式 · 打包导出',
      icon: PackageCheck,
      isDone: !!currentProject.publishAudit,
    },
  ];

  return (
    <aside className="w-full lg:w-64 shrink-0 flex flex-col gap-3 lg:h-full lg:overflow-y-auto pr-0.5">
      {/* Current Story Compact Summary */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-3.5 shadow-2xs space-y-2">
        <div className="flex items-center justify-between text-2xs text-stone-400 font-mono">
          <span>{modeMeta.shortLabel}</span>
          <span className="truncate max-w-[110px]">{currentProject.updatedAt}</span>
        </div>

        <h3 className="text-sm font-bold text-stone-900 dark:text-stone-100 font-editorial-serif line-clamp-2 leading-snug">
          {draft.title || currentProject.title}
        </h3>

        {currentProject.adaptation.selectedAngle && (
          <div className="text-2xs text-amber-800 dark:text-amber-400 font-medium flex items-center gap-1.5">
            <Bookmark className="w-3 h-3 shrink-0" />
            <span className="truncate">{currentProject.adaptation.selectedAngle.angleType}</span>
          </div>
        )}

        <div className="pt-2 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between text-2xs text-stone-500">
          <span className="font-mono tabular-nums">{draft.wordCount || 0} 字</span>
          <span>·</span>
          <span>约 {draft.readingTimeMinutes || 1} 分钟</span>
        </div>
      </div>

      {/* 5-Step Compact Pipeline Navigation */}
      <nav className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-2 shadow-2xs space-y-0.5">
        <div className="px-2.5 py-1.5 text-2xs font-semibold uppercase tracking-wider text-stone-400">
          5 步创作流水线
        </div>

        {steps.map((s) => {
          const isActive = activeStep === s.num;

          return (
            <button
              key={s.num}
              onClick={() => setActiveStep(s.num)}
              className={`w-full px-2.5 py-2 rounded-lg text-left transition-all flex items-center gap-2.5 relative ${
                isActive
                  ? 'bg-amber-50/80 dark:bg-amber-950/30 text-amber-950 dark:text-amber-200 font-medium'
                  : 'hover:bg-stone-50 dark:hover:bg-stone-800/60 text-stone-600 dark:text-stone-400'
              }`}
            >
              <div
                className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 text-2xs font-bold transition-colors ${
                  isActive
                    ? 'bg-amber-600 text-white'
                    : s.isDone
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800'
                    : 'bg-stone-100 dark:bg-stone-800 text-stone-500'
                }`}
              >
                {s.isDone && !isActive ? <CheckCircle2 className="w-3.5 h-3.5" /> : s.num}
              </div>

              <div className="flex-1 min-w-0">
                <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                  {s.title}
                </div>
                <div className="text-2xs text-stone-500 dark:text-stone-400 truncate">
                  {s.subtitle}
                </div>
              </div>
            </button>
          );
        })}
      </nav>

      {/* Persona, Engine & (Pro) Git Quick Triggers */}
      <div className="space-y-2">
        {onOpenPersona && (
          <button
            onClick={onOpenPersona}
            className="w-full px-3.5 py-2.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 hover:border-amber-500/60 rounded-xl text-left transition-colors space-y-1 shadow-2xs"
          >
            <div className="flex items-center justify-between text-2xs font-semibold text-stone-800 dark:text-stone-200">
              <span className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                <span>我的写作人设</span>
              </span>
              <span className="text-amber-600">{persona.enabled ? '已开启' : '未开启'}</span>
            </div>
            <div className="text-2xs text-stone-500 truncate">
              {persona.identity || '点击设置你的口吻与读者'}
            </div>
          </button>
        )}

        {onOpenApiConfig && (
          <button
            onClick={onOpenApiConfig}
            className="w-full px-3.5 py-2.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 hover:border-amber-500/60 rounded-xl text-left transition-colors space-y-1 shadow-2xs"
          >
            <div className="flex items-center justify-between text-2xs font-semibold text-stone-800 dark:text-stone-200">
              <span className="flex items-center gap-1.5">
                <Server className="w-3.5 h-3.5 text-amber-600" />
                <span>AI 写作引擎</span>
              </span>
              <span className="text-amber-600">{apiConfig.apiKey ? '已配置' : '去填 Key'}</span>
            </div>
            <div className="text-2xs text-stone-500 font-mono truncate">
              {apiConfig.provider === 'universal' ? `${apiConfig.textModel}` : `Gemini · ${apiConfig.textModel}`}
            </div>
          </button>
        )}

        {isProMode && onOpenGitHubSync && (
          <button
            onClick={onOpenGitHubSync}
            className="w-full px-3.5 py-2.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 hover:border-amber-500/60 rounded-xl text-left transition-colors space-y-1 shadow-2xs"
          >
            <div className="flex items-center justify-between text-2xs font-semibold text-stone-800 dark:text-stone-200">
              <span className="flex items-center gap-1.5">
                <GitBranch className="w-3.5 h-3.5 text-amber-600" />
                <span>Git 仓库同步</span>
              </span>
              <span className="text-amber-600">推送/拉取</span>
            </div>
            <div className="text-2xs text-stone-500 font-mono truncate">
              {selectedGitHubRepo || '未绑定远端 · 点击配置'}
            </div>
          </button>
        )}
      </div>

      {/* Reset Demo */}
      <button
        onClick={resetToDemo}
        className="px-3 py-2 bg-stone-100/70 dark:bg-stone-900/60 hover:bg-stone-200/70 dark:hover:bg-stone-800 rounded-xl border border-stone-200/60 dark:border-stone-800 text-2xs text-stone-500 hover:text-amber-700 dark:hover:text-amber-400 flex items-center justify-center gap-1.5 transition-colors"
      >
        <RotateCcw className="w-3 h-3" />
        <span>还原《夜间洗车行》完整范例</span>
      </button>
    </aside>
  );
};
