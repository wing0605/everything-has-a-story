import React, { useState } from 'react';
import { useStory } from '../../context/StoryContext';
import { STYLE_MODES } from '../../data/defaultData';
import { IllustrationItem } from '../../types/story';
import {
  Sparkles,
  Image as ImageIcon,
  Download,
  Copy,
  Check,
  RotateCw,
  ArrowRight,
  Upload,
  Palette,
  AlertCircle,
} from 'lucide-react';

const STYLE_PRESETS = [
  {
    id: 'film',
    name: '纪实电影感胶片',
    enTag: 'Documentary 35mm film still, Leica lens, soft grain, natural moody lighting',
    description: '沉稳纪实镜头，微弱暖色钨丝灯与都市街景质感',
  },
  {
    id: 'xianxia_ink',
    name: '东方水墨仙侠意境',
    enTag: 'Traditional Chinese ink wash and atmospheric celadon painting, misty mountain temple, poetic negative space',
    description: '青绿山水与古典留白，适合修仙问道与东方奇谭',
  },
  {
    id: 'anime_urban',
    name: '新海诚/都市光影感',
    enTag: 'Makoto Shinkai style urban sky and evening reflections, atmospheric glowing lighting',
    description: '傍晚积水反光、城市天际线微光，适合微奇幻故事',
  },
  {
    id: 'minimal_desk',
    name: '现代极简桌面实拍',
    enTag: 'Clean minimalist editorial desk photography, soft natural window light, notebook, laptop, matte neutral tones',
    description: '高质感现代桌面实拍与商业杂志美学，适合理财与AI教程',
  },
  {
    id: 'storybook',
    name: '温暖治愈绘本风',
    enTag: 'Warm editorial storybook illustration, gouache texture, soft gentle tones',
    description: '手工水彩纸张质感，柔和温存的市井暖意',
  },
  {
    id: 'minimal_ink',
    name: '极简黑白线条版画',
    enTag: 'Minimalist editorial black ink linework, lithograph style, generous negative space',
    description: '纯粹利落的版画线条，适合深度随笔与技术拆解',
  },
];

export const Module3IllustrationStudio: React.FC<{ onOpenApiConfig?: () => void }> = ({
  onOpenApiConfig,
}) => {
  const { currentProject, updateProject, setActiveStep, apiConfig } = useStory();
  const currentMode = currentProject.styleMode || 'urban_realism';
  const modeMeta = STYLE_MODES[currentMode];

  const [selectedStyle, setSelectedStyle] = useState<string>(
    modeMeta.defaultStylePreset || STYLE_PRESETS[0].name
  );
  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number>(0);
  const [isPlanning, setIsPlanning] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeGeneratingId, setActiveGeneratingId] = useState<string | null>(null);
  const [generateError, setGenerateError] = useState<string | null>(null);

  const illustrations = currentProject.illustrations || [];
  const activeItem = illustrations[selectedSlotIdx] || illustrations[0];

  const handlePlanIllustrations = async () => {
    if (!currentProject.storyDraft.content) {
      setPlanError('请先在模块二中完成或生成正文');
      return;
    }

    setIsPlanning(true);
    setPlanError(null);

    try {
      const res = await fetch('/api/plan-illustrations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storyTitle: currentProject.storyDraft.title,
          storyContent: currentProject.storyDraft.content,
          stylePreference: selectedStyle,
          styleMode: currentMode,
          apiConfig,
        }),
      });

      const data = await res.json();
      if (data.success && Array.isArray(data.illustrations) && data.illustrations.length > 0) {
        updateProject((prev) => ({
          ...prev,
          illustrations: data.illustrations,
        }));
        setSelectedSlotIdx(0);
      } else {
        setPlanError(data.error || '配图规划失败，请稍后重试');
      }
    } catch {
      setPlanError('网络异常，请重试');
    } finally {
      setIsPlanning(false);
    }
  };

  const handleGenerateImage = async (item: IllustrationItem) => {
    setActiveGeneratingId(item.id);
    setGenerateError(null);
    const presetObj = STYLE_PRESETS.find((s) => s.name === selectedStyle);

    try {
      const res = await fetch('/api/generate-image-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          promptEn: `${item.promptEn}, ${presetObj?.enTag || selectedStyle}`,
          promptZh: item.promptZh,
          aspectRatio: item.aspectRatio || (item.type === 'cover' ? '16:9' : '4:3'),
          apiConfig,
        }),
      });

      const data = await res.json();
      if (data.success && data.imageUrl) {
        updateProject((prev) => ({
          ...prev,
          illustrations: prev.illustrations.map((ill) =>
            ill.id === item.id ? { ...ill, generatedImageUrl: data.imageUrl } : ill
          ),
        }));
      } else {
        setGenerateError(data.error || '图像生成未成功');
      }
    } catch {
      setGenerateError('生成请求超时或网络异常');
    } finally {
      setActiveGeneratingId(null);
    }
  };

  const handleCopyPrompt = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleUploadLocal = (e: React.ChangeEvent<HTMLInputElement>, itemId: string) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      if (dataUrl) {
        updateProject((prev) => ({
          ...prev,
          illustrations: prev.illustrations.map((ill) =>
            ill.id === itemId ? { ...ill, generatedImageUrl: dataUrl } : ill
          ),
        }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDownloadImage = (url: string, filename: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}.jpg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="flex flex-col gap-3 lg:h-full min-h-0">
      {/* Compact Top Bar */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 px-4 py-2.5 rounded-xl shadow-2xs flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-800 dark:text-stone-200">
            <Palette className="w-4 h-4 text-amber-600" />
            <span>视觉画风：</span>
          </div>
          <select
            value={selectedStyle}
            onChange={(e) => setSelectedStyle(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
          >
            {STYLE_PRESETS.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
          <span className="hidden md:inline text-2xs text-stone-400">
            推荐：{modeMeta.defaultStylePreset}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handlePlanIllustrations}
            disabled={isPlanning}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 text-white rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <Sparkles className={`w-3.5 h-3.5 text-amber-400 ${isPlanning ? 'animate-spin' : ''}`} />
            <span>{isPlanning ? '提炼画面中...' : '根据正文规划配图'}</span>
          </button>

          <button
            onClick={() => setActiveStep(4)}
            className="px-4 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-2xs transition-colors whitespace-nowrap"
          >
            <span>进入微信排版</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {(planError || generateError) && (
        <div className="p-2.5 bg-amber-50 dark:bg-amber-950/20 text-amber-900 dark:text-amber-300 text-xs rounded-xl border border-amber-200 dark:border-amber-900 flex items-center justify-between gap-3 shrink-0">
          <span className="flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{planError || generateError}</span>
          </span>
          {onOpenApiConfig && (
            <button
              onClick={onOpenApiConfig}
              className="px-2.5 py-1 bg-amber-600 text-white rounded text-2xs font-semibold shrink-0"
            >
              检查生图接口
            </button>
          )}
        </div>
      )}

      {/* Main Split-Pane Illustration Studio */}
      {illustrations.length > 0 && activeItem ? (
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Pane (4 cols): Slot List */}
          <div className="lg:col-span-4 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-3 shadow-2xs flex flex-col min-h-0 overflow-y-auto space-y-2.5">
            <div className="px-1 text-2xs font-semibold text-stone-400 uppercase tracking-wider">
              画幅列表（共 {illustrations.length} 张）
            </div>

            {illustrations.map((item, idx) => {
              const isCover = item.type === 'cover';
              const isSelected = idx === selectedSlotIdx;
              return (
                <button
                  key={item.id || idx}
                  onClick={() => setSelectedSlotIdx(idx)}
                  className={`w-full p-3 rounded-xl border text-left transition-all flex gap-3 items-center ${
                    isSelected
                      ? 'border-amber-600 bg-amber-50/50 dark:bg-amber-950/20 ring-1 ring-amber-600/20'
                      : 'border-stone-200 dark:border-stone-800 hover:border-stone-300 bg-stone-50/40 dark:bg-stone-800/30'
                  }`}
                >
                  <div className="w-20 aspect-video rounded-lg bg-stone-200 dark:bg-stone-800 overflow-hidden shrink-0 flex items-center justify-center border border-stone-200 dark:border-stone-700">
                    {item.generatedImageUrl ? (
                      <img
                        src={item.generatedImageUrl}
                        alt={item.placement}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-4 h-4 text-stone-400" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="text-2xs font-bold text-amber-700 dark:text-amber-400">
                      {isCover ? '封面首图 (2.35:1)' : `内文插图 0${idx}`}
                    </div>
                    <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate mt-0.5">
                      {item.placement}
                    </div>
                    <div className="text-2xs text-stone-400 truncate mt-0.5">
                      {item.generatedImageUrl ? '图像已就绪' : '待生成或上传'}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Pane (8 cols): Active Slot Preview & Bilingual Prompt Editor */}
          <div className="lg:col-span-8 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-5 shadow-2xs flex flex-col min-h-0 overflow-y-auto space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-stone-100 dark:border-stone-800 shrink-0">
              <div>
                <div className="text-2xs font-semibold text-amber-700 dark:text-amber-400">
                  {activeItem.type === 'cover' ? '微信首图封面 · 2.35:1 居中防裁切' : '内文氛围插图'} · {activeItem.aspectRatio || '16:9'}
                </div>
                <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 font-editorial-serif mt-0.5">
                  {activeItem.placement}
                </h3>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <label className="cursor-pointer px-3 py-1.5 text-xs font-medium border border-stone-200 dark:border-stone-700 rounded-lg hover:border-stone-400 text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" />
                  <span>本地上传替换</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleUploadLocal(e, activeItem.id)}
                  />
                </label>

                <button
                  onClick={() => handleGenerateImage(activeItem)}
                  disabled={activeGeneratingId === activeItem.id}
                  className="px-4 py-1.5 text-xs font-semibold bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900 rounded-lg hover:opacity-90 flex items-center gap-1.5 disabled:opacity-50"
                >
                  <RotateCw className={`w-3.5 h-3.5 ${activeGeneratingId === activeItem.id ? 'animate-spin' : ''}`} />
                  <span>{activeGeneratingId === activeItem.id ? 'AI 生成中...' : 'AI 一键生成图像'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
              {/* Image Preview */}
              <div className="md:col-span-6 space-y-2.5">
                <div
                  className={`relative rounded-xl overflow-hidden bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center ${
                    activeItem.type === 'cover' ? 'aspect-video' : 'aspect-[4/3]'
                  }`}
                >
                  {activeItem.generatedImageUrl ? (
                    <img
                      src={activeItem.generatedImageUrl}
                      alt={activeItem.sceneDescription}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="p-6 text-center text-stone-400 space-y-2">
                      <ImageIcon className="w-9 h-9 mx-auto stroke-1" />
                      <p className="text-xs">点击右上角生成图像，或本地上传替换</p>
                    </div>
                  )}
                  {activeItem.type === 'cover' && (
                    <div className="absolute bottom-2 left-2 px-2 py-0.5 bg-black/60 text-white text-2xs rounded">
                      公众号主图安全区 (2.35:1)
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between text-2xs text-stone-500">
                  <span className="truncate max-w-[220px]">{activeItem.sceneDescription}</span>
                  {activeItem.generatedImageUrl && (
                    <button
                      onClick={() =>
                        handleDownloadImage(activeItem.generatedImageUrl!, `${currentProject.title}_${activeItem.id}`)
                      }
                      className="text-amber-700 dark:text-amber-400 hover:underline flex items-center gap-1 font-medium shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>下载原图</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Dual Prompts */}
              <div className="md:col-span-6 space-y-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">中文画面描述提示词</span>
                    <button
                      onClick={() => handleCopyPrompt(activeItem.promptZh, `${activeItem.id}-zh`)}
                      className="text-2xs text-stone-500 hover:text-amber-600 flex items-center gap-1"
                    >
                      {copiedId === `${activeItem.id}-zh` ? (
                        <span className="text-emerald-600 flex items-center gap-1"><Check className="w-3 h-3" />已复制</span>
                      ) : (
                        <span className="flex items-center gap-1"><Copy className="w-3 h-3" />复制</span>
                      )}
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={activeItem.promptZh}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateProject((prev) => ({
                        ...prev,
                        illustrations: prev.illustrations.map((ill) =>
                          ill.id === activeItem.id ? { ...ill, promptZh: val } : ill
                        ),
                      }));
                    }}
                    className="w-full p-2.5 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 leading-relaxed"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">英文专业生图 Prompt</span>
                    <button
                      onClick={() => handleCopyPrompt(activeItem.promptEn, `${activeItem.id}-en`)}
                      className="text-2xs text-stone-500 hover:text-amber-600 flex items-center gap-1"
                    >
                      {copiedId === `${activeItem.id}-en` ? (
                        <span className="text-emerald-600 flex items-center gap-1"><Check className="w-3 h-3" />已复制</span>
                      ) : (
                        <span className="flex items-center gap-1"><Copy className="w-3 h-3" />复制</span>
                      )}
                    </button>
                  </div>
                  <textarea
                    rows={4}
                    value={activeItem.promptEn}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateProject((prev) => ({
                        ...prev,
                        illustrations: prev.illustrations.map((ill) =>
                          ill.id === activeItem.id ? { ...ill, promptEn: val } : ill
                        ),
                      }));
                    }}
                    className="w-full p-2.5 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 leading-relaxed"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl flex flex-col items-center justify-center p-8 text-center space-y-3 text-stone-400">
          <ImageIcon className="w-10 h-10 stroke-1 text-amber-500" />
          <div className="text-sm font-semibold text-stone-700 dark:text-stone-300">暂无配图规划</div>
          <p className="text-xs max-w-sm">点击上方「根据正文规划配图」，AI 将为文章策划 1 张 2.35:1 封面首图和 2 张氛围插图。</p>
        </div>
      )}
    </div>
  );
};
