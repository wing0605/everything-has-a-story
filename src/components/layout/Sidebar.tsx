import React, { useEffect, useState } from 'react';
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
  Send,
  BarChart3,
  FileUp,
  Download,
} from 'lucide-react';

export const Sidebar: React.FC<{
  onOpenApiConfig?: () => void;
  onOpenUsage?: () => void;
  onOpenGitHubSync?: () => void;
  onOpenPersona?: () => void;
  onOpenWeChatPush?: () => void;
  onOpenImportDoc?: () => void;
  onOpenUpdate?: () => void;
  availableUpdateVersion?: string | null;
}> = ({
  onOpenApiConfig,
  onOpenUsage,
  onOpenGitHubSync,
  onOpenPersona,
  onOpenWeChatPush,
  onOpenImportDoc,
  onOpenUpdate,
  availableUpdateVersion,
}) => {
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

  const [pendingScheduleCount, setPendingScheduleCount] = useState(0);
  const [appVersion, setAppVersion] = useState('1.0.0');

  useEffect(() => {
    let active = true;
    const loadSchedules = async () => {
      try {
        const res = await fetch('/api/wechat/schedules');
        const text = await res.text();
        const data = JSON.parse(text);
        if (active && res.ok && data?.success) {
          setPendingScheduleCount(Number(data.pendingCount) || 0);
        }
      } catch {
        // silent fallback
      }
    };
    const loadVersion = async () => {
      try {
        const res = await fetch('/api/updater/info');
        const text = await res.text();
        const data = JSON.parse(text);
        if (active && res.ok && data?.success && data.currentVersion) {
          setAppVersion(String(data.currentVersion));
        }
      } catch {
        // silent fallback
      }
    };
    void loadSchedules();
    void loadVersion();
    const timer = window.setInterval(loadSchedules, 20000);
    const onRefresh = () => void loadSchedules();
    window.addEventListener('wechat-schedules-changed', onRefresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('wechat-schedules-changed', onRefresh);
    };
  }, []);

  const draft = currentProject.storyDraft;
  const illustrations = currentProject.illustrations || [];
  const generatedCount = illustrations.filter((i) => i.generatedImageUrl).length;
  const modeMeta = STYLE_MODES[currentProject.styleMode || 'urban_realism'];

  const steps = [
    {
      num: 1,
      title: '选题定调与三问',
      subtitle: `${modeMeta.shortLabel} · 热榜/3视角`,
      icon: Globe,
      isDone: !!currentProject.adaptation.selectedAngle,
    },
    {
      num: 2,
      title: '标题与黄金成稿',
      subtitle: `${draft.wordCount || 0}字 · 前三行/节奏`,
      icon: Feather,
      isDone: (draft.wordCount || 0) >= 300,
    },
    {
      num: 3,
      title: '封面与双比例配图',
      subtitle: `${generatedCount}/${illustrations.length} 张 · 2.35:1 + 1:1`,
      icon: ImageIcon,
      isDone: generatedCount > 0,
    },
    {
      num: 4,
      title: '排版与多场景预览',
      subtitle: '正文 / 信息流 / 转发卡',
      icon: Layout,
      isDone: true,
    },
    {
      num: 5,
      title: '推草稿箱与发布复盘',
      subtitle: currentProject.wechatDraft?.mediaId ? '已同步微信草稿箱' : '直推草稿 · 48h复盘',
      icon: PackageCheck,
      isDone: !!currentProject.wechatDraft?.mediaId || !!currentProject.publishAudit,
    },
  ];

  return (
    <aside className="w-full xl:w-60 shrink-0 flex flex-col gap-3 desk:h-full desk:overflow-y-auto pr-0.5">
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
          <div className="flex items-center gap-1.5">
            <span className="font-mono tabular-nums">{draft.wordCount || 0} 字</span>
            <span>·</span>
            <span>约 {draft.readingTimeMinutes || 1} 分钟</span>
          </div>
          {onOpenUpdate && (
            <button
              type="button"
              onClick={onOpenUpdate}
              className={`font-mono tabular-nums transition-colors ${
                availableUpdateVersion
                  ? 'text-amber-700 dark:text-amber-400 font-semibold hover:underline'
                  : 'text-stone-400 hover:text-amber-700 dark:hover:text-amber-400'
              }`}
              title="点击检查软件在线更新"
            >
              {availableUpdateVersion ? `新版 v${availableUpdateVersion}` : `v${appVersion}`}
            </button>
          )}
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

      {/* WeChat Draft Box Direct Push, Persona, Engine & (Pro) Git Quick Triggers */}
      <div className="space-y-2">
        {onOpenWeChatPush && (
          <button
            onClick={onOpenWeChatPush}
            className="w-full px-3.5 py-2.5 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/70 hover:border-emerald-500 rounded-xl text-left transition-colors space-y-1 shadow-2xs"
          >
            <div className="flex items-center justify-between text-2xs font-semibold text-emerald-900 dark:text-emerald-200">
              <span className="flex items-center gap-1.5">
                <Send className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>微信草稿箱直推</span>
              </span>
              <span className="text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                {pendingScheduleCount > 0
                  ? `待定时 ${pendingScheduleCount} 篇`
                  : currentProject.wechatDraft?.mediaId
                  ? '覆盖更新'
                  : '直推/定时'}
              </span>
            </div>
            <div className="text-2xs text-emerald-800/75 dark:text-emerald-300/75 font-mono truncate">
              {currentProject.wechatDraft?.lastPushedAt
                ? `已同步 · ${currentProject.wechatDraft.lastPushedAt}`
                : '支持立即推送与预约定时推送'}
            </div>
          </button>
        )}

        {onOpenImportDoc && (
          <button
            onClick={onOpenImportDoc}
            className="w-full px-3.5 py-2.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 hover:border-amber-500/60 rounded-xl text-left transition-colors space-y-1 shadow-2xs"
          >
            <div className="flex items-center justify-between text-2xs font-semibold text-stone-800 dark:text-stone-200">
              <span className="flex items-center gap-1.5">
                <FileUp className="w-3.5 h-3.5 text-amber-600" />
                <span>导入已有文档</span>
              </span>
              <span className="text-amber-600">Word / MD</span>
            </div>
            <div className="text-2xs text-stone-500 truncate">
              支持 .docx / .md / .txt / 富文本粘贴
            </div>
          </button>
        )}

        {onOpenPersona && (
          <button
            onClick={onOpenPersona}
            className="w-full px-3.5 py-2.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 hover:border-amber-500/60 rounded-xl text-left transition-colors space-y-1 shadow-2xs"
          >
            <div className="flex items-center justify-between text-2xs font-semibold text-stone-800 dark:text-stone-200">
              <span className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                <span>写作人设 · 范文 DNA</span>
              </span>
              <span className="text-amber-600">
                {persona.enabled
                  ? (persona.styleSamples?.filter((s) => s.excerpt.trim().length >= 20).length || 0) > 0
                    ? `已挂载 ${persona.styleSamples?.filter((s) => s.excerpt.trim().length >= 20).length} 段`
                    : '已开启'
                  : '未开启'}
              </span>
            </div>
            <div className="text-2xs text-stone-500 truncate">
              {persona.identity || '可投喂 1-3 段范文锚定你的真实语感'}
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

        {onOpenUsage && (
          <button
            onClick={onOpenUsage}
            className="w-full px-3.5 py-2.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 hover:border-amber-500/60 rounded-xl text-left transition-colors space-y-1 shadow-2xs"
          >
            <div className="flex items-center justify-between text-2xs font-semibold text-stone-800 dark:text-stone-200">
              <span className="flex items-center gap-1.5">
                <BarChart3 className="w-3.5 h-3.5 text-amber-600" />
                <span>AI 用量与费用</span>
              </span>
              <span className="text-amber-600">余额/明细</span>
            </div>
            <div className="text-2xs text-stone-500 truncate">
              实时统计 Token、生图张数与单价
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

        {onOpenUpdate && (
          <button
            onClick={onOpenUpdate}
            className="w-full px-3.5 py-2.5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 hover:border-amber-500/60 rounded-xl text-left transition-colors space-y-1 shadow-2xs"
          >
            <div className="flex items-center justify-between text-2xs font-semibold text-stone-800 dark:text-stone-200">
              <span className="flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5 text-amber-600" />
                <span>软件在线更新</span>
              </span>
              <span className="text-amber-600 font-mono tabular-nums">
                {availableUpdateVersion ? `新版 v${availableUpdateVersion}` : `v${appVersion}`}
              </span>
            </div>
            <div className="text-2xs text-stone-500 truncate">
              免卸载热更新 · 自动保留配置与草稿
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
