import React, { useState } from 'react';
import { useStory } from '../../context/StoryContext';
import { STYLE_MODES } from '../../data/defaultData';
import { StoryStyleMode } from '../../types/story';
import { generateAndSaveTextCover } from '../../utils/textCoverGenerator';
import { X, Sparkles, RotateCw, AlertCircle, Zap } from 'lucide-react';

const IDEA_EXAMPLES = [
  '写一篇30岁后戒掉无效社交、找回生活松弛感的真实感悟',
  '整理一份零基础普通人写公众号最容易踩的 5 个新手坑避坑清单',
  '昨晚加班到十点在楼下吃了碗热汤面，写给同样努力的打工人',
  '月薪八千如何用三张银行卡存下第一笔十万元的实操方法',
];

export const QuickDraftModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onOpenApiConfig: () => void;
}> = ({ isOpen, onClose, onOpenApiConfig }) => {
  const { currentProject, updateProject, setActiveStep, apiConfig, persona } = useStory();
  const [idea, setIdea] = useState('');
  const [styleMode, setStyleMode] = useState<StoryStyleMode>('life_essay');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const beginnerModes: StoryStyleMode[] = [
    'life_essay',
    'practical_guide',
    'urban_realism',
    'finance',
    'ai_tutorial',
  ];

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!idea.trim()) {
      setError('请先输入一句话，告诉我你想写什么主题');
      return;
    }

    setIsGenerating(true);
    setError(null);

    try {
      const res = await fetch('/api/quick-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idea: idea.trim(),
          styleMode,
          persona,
          apiConfig,
        }),
      });
      const data = await res.json();
      if (!data.success || !data.result) {
        setError(data.error || '生成失败，请检查右上角 AI 接口密钥是否已填写');
        return;
      }

      const r = data.result;
      const modeMeta = STYLE_MODES[styleMode];
      const coverUrl = await generateAndSaveTextCover({
        title: r.title,
        subtitle: r.coverSubtitle || r.digest?.slice(0, 22),
        tag: modeMeta.shortLabel,
        author: currentProject.layoutSettings.authorName,
        templateId: styleMode === 'practical_guide' ? 'deep_ocean' : 'warm_paper',
      });

      const content = String(r.content || '').trim();
      const wordCount = content.length;

      updateProject((prev) => ({
        ...prev,
        title: r.title,
        styleMode,
        currentStep: 4,
        trendSource: {
          ...prev.trendSource,
          mode: 'manual',
          manualText: idea.trim(),
        },
        storyDraft: {
          ...prev.storyDraft,
          title: r.title,
          content,
          wordCount,
          readingTimeMinutes: Math.max(1, Math.ceil(wordCount / 400)),
        },
        illustrations: [
          {
            id: `cover-${Date.now()}`,
            type: 'cover',
            placement: '公众号顶部封面（2.35:1 极简杂志文字封面）',
            sceneDescription: r.coverSubtitle || r.title,
            promptZh: r.title,
            promptEn: 'Minimalist editorial magazine cover',
            stylePreset: modeMeta.defaultStylePreset,
            aspectRatio: '16:9',
            generatedImageUrl: coverUrl,
          },
        ],
        publishAudit: {
          titles: {
            narrative: r.title,
            emotional: r.title,
            suspense: r.title,
          },
          digest: r.digest || content.slice(0, 100),
          interactiveQuestion: r.interactiveQuestion || '你也有类似的经历吗？欢迎在评论区聊聊。',
          complianceTips: [
            '已由一键极速模式生成初稿，建议通读一遍并补充 1-2 句你自己的真实小经历，更有个人温度。',
            '已为你自动生成 900×383 极简文字封面，如需更换图片可前往模块 03。',
          ],
          topicTags: Array.isArray(r.topicTags) ? r.topicTags : [],
        },
      }));

      setActiveStep(4);
      setIdea('');
      onClose();
    } catch (err: any) {
      setError(err?.message || '网络请求失败，请检查服务是否正常运行');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
          <div>
            <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100 font-editorial-serif flex items-center gap-2">
              <Zap className="w-5 h-5 text-amber-500" />
              <span>一句话极速出稿（新手推荐）</span>
            </h3>
            <p className="text-xs text-stone-500 mt-1">
              输入一句话想法，30 秒自动完成：起标题 → 写正文 → 做 900×383 文字封面 → 排好微信版式，直接可发！
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleGenerate} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block">
              1. 选择文章风格
            </label>
            <div className="flex flex-wrap gap-1.5">
              {beginnerModes.map((m) => {
                const meta = STYLE_MODES[m];
                const active = styleMode === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setStyleMode(m)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      active
                        ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 font-semibold'
                        : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400'
                    }`}
                  >
                    {meta.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block">
              2. 说一句你想写什么
            </label>
            <textarea
              rows={4}
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              placeholder="例如：今天下班下雨没带伞，在便利店喝了杯热豆浆，想写一篇安慰普通打工人的温暖文章..."
              className="w-full p-3.5 text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl focus:outline-none focus:ring-1 focus:ring-amber-500 leading-relaxed"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              <span className="text-2xs text-stone-400 self-center">试试灵感：</span>
              {IDEA_EXAMPLES.map((ex, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setIdea(ex)}
                  className="px-2 py-0.5 text-2xs bg-stone-100 dark:bg-stone-800 hover:bg-amber-50 dark:hover:bg-amber-950/30 text-stone-600 dark:text-stone-300 rounded border border-stone-200 dark:border-stone-700 truncate max-w-[240px]"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-300 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenApiConfig();
                }}
                className="px-2.5 py-1 bg-rose-600 text-white rounded text-2xs font-semibold shrink-0"
              >
                去填 API Key
              </button>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs text-stone-500"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={isGenerating || !idea.trim()}
              className="px-5 py-2.5 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm disabled:opacity-50"
            >
              {isGenerating ? (
                <>
                  <RotateCw className="w-4 h-4 animate-spin" />
                  <span>正在为你撰写正文并制作封面...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>一键生成完整公众号文章</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
