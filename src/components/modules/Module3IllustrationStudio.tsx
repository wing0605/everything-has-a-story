import React, { useState, useRef, useEffect } from 'react';
import { useStory } from '../../context/StoryContext';
import { STYLE_MODES } from '../../data/defaultData';
import { CoverFocusY, IllustrationItem } from '../../types/story';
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
  Plus,
  Trash2,
  Crop,
  Eye,
  EyeOff,
  Type,
  ExternalLink,
  Square,
  Loader2,
  Clock,
} from 'lucide-react';
import {
  TEXT_COVER_TEMPLATES,
  generateAndSaveTextCover,
} from '../../utils/textCoverGenerator';
import { withBasePath } from '../../utils/assetUrl';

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

function detectImageExtension(url: string): string {
  const dataMatch = /^data:image\/([a-zA-Z0-9.+-]+);/.exec(url);
  if (dataMatch) {
    return dataMatch[1] === 'jpeg' ? 'jpg' : dataMatch[1];
  }
  const pathMatch = /\.([a-zA-Z0-9]+)(?:\?.*)?$/.exec(url);
  if (pathMatch) {
    const ext = pathMatch[1].toLowerCase();
    if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) {
      return ext === 'jpeg' ? 'jpg' : ext;
    }
  }
  return 'png';
}

async function exportCroppedCover(
  url: string,
  targetW: number,
  targetH: number,
  filename: string,
  focusY: CoverFocusY = 'center'
) {
  return new Promise<void>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas unavailable'));
        return;
      }

      const srcRatio = img.width / img.height;
      const dstRatio = targetW / targetH;
      let sx = 0;
      let sy = 0;
      let sw = img.width;
      let sh = img.height;

      if (srcRatio > dstRatio) {
        sw = img.height * dstRatio;
        sx = (img.width - sw) / 2;
      } else {
        sh = img.width / dstRatio;
        const maxOffsetY = Math.max(0, img.height - sh);
        sy = focusY === 'top' ? 0 : focusY === 'bottom' ? maxOffsetY : maxOffsetY / 2;
      }

      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Failed to export cropped cover'));
            return;
          }
          const dlUrl = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = dlUrl;
          a.download = `${filename}_${targetW}x${targetH}.jpg`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(dlUrl);
          resolve();
        },
        'image/jpeg',
        0.92
      );
    };
    img.onerror = () => reject(new Error('图片加载失败，无法裁切导出'));
    img.src = url;
  });
}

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
  const [showSafeZone, setShowSafeZone] = useState<boolean>(true);
  const [isPlanning, setIsPlanning] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeGeneratingId, setActiveGeneratingId] = useState<string | null>(null);
  const [genElapsedSec, setGenElapsedSec] = useState<number>(0);
  const [genStatusText, setGenStatusText] = useState<string>('');
  const [genSteps, setGenSteps] = useState<{ time: string; text: string }[]>([]);
  const [genInfoNotice, setGenInfoNotice] = useState<string | null>(null);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [isMakingTextCover, setIsMakingTextCover] = useState(false);
  const [imgLoadError, setImgLoadError] = useState(false);
  const [imgReloadKey, setImgReloadKey] = useState(0);

  const imageAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!activeGeneratingId) {
      setGenElapsedSec(0);
      return;
    }
    const startedAt = Date.now();
    setGenElapsedSec(0);
    const timer = window.setInterval(() => {
      setGenElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeGeneratingId]);

  useEffect(() => {
    return () => {
      imageAbortRef.current?.abort();
      imageAbortRef.current = null;
    };
  }, []);

  const coverFocusY: CoverFocusY = currentProject.wechatDraft?.coverFocusY || 'center';
  const focusPosClass =
    coverFocusY === 'top'
      ? 'object-top'
      : coverFocusY === 'bottom'
      ? 'object-bottom'
      : 'object-center';

  const setCoverFocusY = (focus: CoverFocusY) => {
    updateProject((prev) => ({
      ...prev,
      wechatDraft: {
        ...(prev.wechatDraft || {}),
        coverFocusY: focus,
      },
    }));
  };

  const handleMakeFreeTextCover = async (templateId: string) => {
    setIsMakingTextCover(true);
    setGenerateError(null);
    try {
      const targetTitle = currentProject.storyDraft.title || currentProject.title;
      const url = await generateAndSaveTextCover({
        title: targetTitle,
        subtitle: activeItem?.sceneDescription || currentProject.publishAudit?.digest?.slice(0, 22) || '',
        tag: modeMeta.shortLabel,
        author: currentProject.layoutSettings.authorName,
        templateId,
      });
      if (!url) return;

      if (activeItem && activeItem.type === 'cover') {
        updateProject((prev) => ({
          ...prev,
          illustrations: prev.illustrations.map((ill) =>
            ill.id === activeItem.id ? { ...ill, generatedImageUrl: url } : ill
          ),
        }));
      } else {
        const newCover: IllustrationItem = {
          id: `cover-${Date.now()}`,
          type: 'cover',
          placement: '公众号顶部封面（2.35:1 极简文字封面）',
          sceneDescription: targetTitle,
          promptZh: targetTitle,
          promptEn: 'Minimalist editorial cover',
          stylePreset: selectedStyle,
          aspectRatio: '16:9',
          generatedImageUrl: url,
        };
        updateProject((prev) => ({
          ...prev,
          illustrations: [newCover, ...(prev.illustrations || []).filter((i) => i.type !== 'cover')],
        }));
        setSelectedSlotIdx(0);
      }
    } finally {
      setIsMakingTextCover(false);
    }
  };

  const illustrations = currentProject.illustrations || [];
  const activeItem = illustrations[selectedSlotIdx] || illustrations[0];

  useEffect(() => {
    setImgLoadError(false);
  }, [activeItem?.id, activeItem?.generatedImageUrl]);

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

  const pushGenStep = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setGenStatusText(clean);
    const timeStr = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    setGenSteps((prev) => {
      if (prev.length > 0 && prev[prev.length - 1].text === clean) return prev;
      return [...prev.slice(-4), { time: timeStr, text: clean }];
    });
  };

  const handleStopGenerate = () => {
    if (imageAbortRef.current) {
      imageAbortRef.current.abort();
      imageAbortRef.current = null;
    }
    setActiveGeneratingId(null);
    setGenStatusText('');
    setGenSteps([]);
    setGenerateError(null);
    setGenInfoNotice('已手动停止本次生图，可随时调整提示词或重新生成。');
  };

  const handleGenerateImage = async (item: IllustrationItem) => {
    // Cancel any previous in-flight image request cleanly
    if (imageAbortRef.current) {
      imageAbortRef.current.abort();
    }
    const controller = new AbortController();
    imageAbortRef.current = controller;

    setActiveGeneratingId(item.id);
    setGenerateError(null);
    setGenInfoNotice(null);
    setGenSteps([]);
    pushGenStep('正在连接后端生图服务…');

    const presetObj = STYLE_PRESETS.find((s) => s.name === selectedStyle);

    try {
      const res = await fetch('/api/generate-image-ai-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          promptEn: `${item.promptEn}, ${presetObj?.enTag || selectedStyle}`,
          promptZh: item.promptZh,
          aspectRatio: item.aspectRatio || (item.type === 'cover' ? '16:9' : '4:3'),
          apiConfig,
        }),
      });

      const contentType = (res.headers.get('content-type') || '').toLowerCase();

      // Fallback if proxy/server returned non-SSE JSON response
      if (!contentType.includes('text/event-stream') || !res.body) {
        const rawText = await res.text();
        let data: any = {};
        try {
          data = rawText ? JSON.parse(rawText) : {};
        } catch {
          data = { success: false, error: `生图接口返回异常 (${res.status})，请检查生图接口配置` };
        }
        if (data.success && data.imageUrl) {
          updateProject((prev) => ({
            ...prev,
            illustrations: prev.illustrations.map((ill) =>
              ill.id === item.id ? { ...ill, generatedImageUrl: data.imageUrl } : ill
            ),
          }));
          setImgLoadError(false);
          setGenInfoNotice('图片已生成并自动保存！');
        } else if (data.aborted) {
          setGenInfoNotice('已手动停止本次生图。');
        } else {
          setGenerateError(data.error || '图像生成未成功');
        }
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let gotTerminalEvent = false;

      const handleSsePayload = (payload: any) => {
        if (!payload || typeof payload !== 'object') return;
        if (payload.type === 'progress' && payload.message) {
          pushGenStep(String(payload.message));
        } else if (payload.type === 'done' && payload.imageUrl) {
          gotTerminalEvent = true;
          updateProject((prev) => ({
            ...prev,
            illustrations: prev.illustrations.map((ill) =>
              ill.id === item.id ? { ...ill, generatedImageUrl: payload.imageUrl } : ill
            ),
          }));
          setImgLoadError(false);
          setGenInfoNotice('图片已生成并自动保存！');
        } else if (payload.type === 'error') {
          gotTerminalEvent = true;
          if (payload.aborted) {
            setGenInfoNotice('已手动停止本次生图。');
          } else {
            setGenerateError(payload.error || '图像生成未成功');
          }
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          try {
            handleSsePayload(JSON.parse(jsonStr));
          } catch {
            // ignore incomplete SSE chunks
          }
        }
      }

      if (buffer.trim().startsWith('data:')) {
        try {
          handleSsePayload(JSON.parse(buffer.trim().slice(5).trim()));
        } catch {
          // ignore trailing partial chunk
        }
      }

      if (!gotTerminalEvent && !controller.signal.aborted) {
        setGenerateError('生图连接意外中断，未收到结果，请重试或检查生图接口。');
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || controller.signal.aborted) {
        setGenInfoNotice('已手动停止本次生图，可随时调整提示词或重新生成。');
      } else {
        setGenerateError(err?.message || '生成请求超时或网络异常');
      }
    } finally {
      if (imageAbortRef.current === controller) {
        imageAbortRef.current = null;
        setActiveGeneratingId(null);
      }
    }
  };

  const handleCopyPrompt = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Upload to server local disk (/local-images/...) to avoid bloating localStorage
  const handleUploadLocal = (e: React.ChangeEvent<HTMLInputElement>, itemId: string) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (event) => {
      const dataUrl = event.target?.result as string;
      if (!dataUrl) return;
      let finalUrl = dataUrl;
      try {
        const res = await fetch('/api/local/upload-image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dataUrl, prefix: itemId }),
        });
        const data = await res.json();
        if (data?.success && data.imageUrl) {
          finalUrl = data.imageUrl;
        }
      } catch {
        // Fallback to DataURL if server offload fails
      }
      updateProject((prev) => ({
        ...prev,
        illustrations: prev.illustrations.map((ill) =>
          ill.id === itemId ? { ...ill, generatedImageUrl: finalUrl } : ill
        ),
      }));
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleAddSlot = () => {
    const hasCover = illustrations.some((i) => i.type === 'cover');
    const nextIdx = illustrations.length + 1;
    const newItem: IllustrationItem = {
      id: `illus-${Date.now()}`,
      type: hasCover ? 'article' : 'cover',
      placement: hasCover ? `自定义内文插图 ${nextIdx - 1}` : '公众号顶部封面（2.35:1 主体居中）',
      sceneDescription: '在此填写中文画面说明',
      promptZh: '画面描述提示词',
      promptEn: 'Atmospheric editorial scene, natural lighting, detailed composition',
      stylePreset: selectedStyle,
      aspectRatio: hasCover ? '4:3' : '16:9',
    };
    updateProject((prev) => ({
      ...prev,
      illustrations: [...(prev.illustrations || []), newItem],
    }));
    setSelectedSlotIdx(illustrations.length);
  };

  const handleDeleteSlot = (itemId: string) => {
    const nextList = illustrations.filter((i) => i.id !== itemId);
    updateProject((prev) => ({
      ...prev,
      illustrations: nextList,
    }));
    setSelectedSlotIdx((prev) => Math.max(0, Math.min(prev, nextList.length - 1)));
  };

  const handleDownloadImage = (url: string, filename: string) => {
    const ext = detectImageExtension(url);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="flex flex-col gap-3 desk:h-full min-h-0">
      {/* Compact Top Bar */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 px-3 sm:px-4 py-2.5 rounded-xl shadow-2xs flex flex-wrap items-center justify-between gap-2.5 shrink-0">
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

        <div className="flex flex-wrap items-center gap-2 shrink-0">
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

      {genInfoNotice && !generateError && !activeGeneratingId && (
        <div className="p-2.5 bg-stone-100 dark:bg-stone-800/80 text-stone-700 dark:text-stone-300 text-xs rounded-xl border border-stone-200 dark:border-stone-700 flex items-center justify-between gap-3 shrink-0">
          <span className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-stone-500 shrink-0" />
            <span>{genInfoNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setGenInfoNotice(null)}
            className="text-2xs text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 shrink-0"
          >
            关闭
          </button>
        </div>
      )}

      {/* Main Split-Pane Illustration Studio */}
      {illustrations.length > 0 && activeItem ? (
        <div className="desk:flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* Left Pane (4 cols): Slot List */}
          <div className="xl:col-span-4 min-w-0 max-h-[340px] desk:max-h-none bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-3 shadow-2xs flex flex-col desk:min-h-0 overflow-y-auto space-y-2.5">
            <div className="px-1 flex items-center justify-between">
              <span className="text-2xs font-semibold text-stone-400 uppercase tracking-wider">
                画幅列表（共 {illustrations.length} 张）
              </span>
              <button
                type="button"
                onClick={handleAddSlot}
                className="text-2xs font-semibold text-amber-700 dark:text-amber-400 hover:underline flex items-center gap-0.5"
              >
                <Plus className="w-3 h-3" />
                <span>新增画幅</span>
              </button>
            </div>

            {illustrations.map((item, idx) => {
              const isCover = item.type === 'cover';
              const isSelected = idx === selectedSlotIdx;
              return (
                <div
                  key={item.id || idx}
                  onClick={() => setSelectedSlotIdx(idx)}
                  className={`w-full p-3 rounded-xl border text-left transition-all flex gap-3 items-center cursor-pointer group ${
                    isSelected
                      ? 'border-amber-600 bg-amber-50/50 dark:bg-amber-950/20 ring-1 ring-amber-600/20'
                      : 'border-stone-200 dark:border-stone-800 hover:border-stone-300 bg-stone-50/40 dark:bg-stone-800/30'
                  }`}
                >
                  <div className="w-20 aspect-video rounded-lg bg-stone-200 dark:bg-stone-800 overflow-hidden shrink-0 flex items-center justify-center border border-stone-200 dark:border-stone-700">
                    {item.generatedImageUrl ? (
                      <img
                        src={withBasePath(item.generatedImageUrl)}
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
                    <div className="text-2xs text-stone-400 truncate mt-0.5 flex items-center gap-1">
                      {activeGeneratingId === item.id ? (
                        <span className="text-amber-600 dark:text-amber-400 font-semibold flex items-center gap-1">
                          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                          <span>AI 生图中 ({genElapsedSec}s)…</span>
                        </span>
                      ) : item.generatedImageUrl ? (
                        '图像已就绪'
                      ) : (
                        '待生成或上传'
                      )}
                    </div>
                  </div>

                  {illustrations.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteSlot(item.id);
                      }}
                      title="删除此画幅"
                      className="opacity-0 group-hover:opacity-100 p-1 text-stone-400 hover:text-rose-600 transition-opacity"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Right Pane (8 cols): Active Slot Preview & Bilingual Prompt Editor */}
          <div className="xl:col-span-8 min-w-0 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 sm:p-5 shadow-2xs flex flex-col desk:min-h-0 desk:overflow-y-auto space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-stone-100 dark:border-stone-800 shrink-0">
              <div>
                <div className="text-2xs font-semibold text-amber-700 dark:text-amber-400">
                  {activeItem.type === 'cover' ? '微信首图封面 · 2.35:1 (900×383)' : '内文氛围插图'} ·{' '}
                  {activeItem.aspectRatio || '16:9'}
                </div>
                <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 font-editorial-serif mt-0.5">
                  {activeItem.placement}
                </h3>
              </div>

              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                {activeItem.type === 'cover' && (
                  <button
                    type="button"
                    onClick={() => setShowSafeZone((v) => !v)}
                    className="px-2.5 py-1.5 text-2xs font-medium border border-stone-200 dark:border-stone-700 rounded-lg text-stone-600 dark:text-stone-300 hover:border-amber-500 flex items-center gap-1"
                  >
                    {showSafeZone ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{showSafeZone ? '隐藏2.35:1安全线' : '显示2.35:1安全线'}</span>
                  </button>
                )}

                <label className="cursor-pointer px-3 py-1.5 text-xs font-medium border border-stone-200 dark:border-stone-700 rounded-lg hover:border-stone-400 text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" />
                  <span>本地上传</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleUploadLocal(e, activeItem.id)}
                  />
                </label>

                {activeGeneratingId === activeItem.id ? (
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-1.5 text-2xs font-medium rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span>生图中 {genElapsedSec}s</span>
                    </span>
                    <button
                      type="button"
                      onClick={handleStopGenerate}
                      className="px-3.5 py-1.5 text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white rounded-lg flex items-center gap-1.5 shadow-2xs transition-colors"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      <span>停止生成</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    {activeGeneratingId && (
                      <button
                        type="button"
                        onClick={handleStopGenerate}
                        className="px-2.5 py-1.5 text-2xs font-semibold bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 rounded-lg flex items-center gap-1"
                      >
                        <Square className="w-2.5 h-2.5 fill-current" />
                        <span>停止当前任务 ({genElapsedSec}s)</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleGenerateImage(activeItem)}
                      className="px-4 py-1.5 text-xs font-semibold bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900 rounded-lg hover:opacity-90 flex items-center gap-1.5"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>{activeItem.generatedImageUrl ? '重新生成' : 'AI 一键生成'}</span>
                    </button>
                  </div>
                )}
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
                    <>
                      <img
                        key={`${activeItem.generatedImageUrl}-${imgReloadKey}`}
                        src={withBasePath(activeItem.generatedImageUrl)}
                        alt={activeItem.sceneDescription}
                        referrerPolicy="no-referrer"
                        onLoad={() => setImgLoadError(false)}
                        onError={() => setImgLoadError(true)}
                        className={`w-full h-full object-cover ${imgLoadError ? 'opacity-0' : 'opacity-100'}`}
                      />
                      {imgLoadError && activeGeneratingId !== activeItem.id && (
                        <div className="absolute inset-0 z-10 bg-stone-100 dark:bg-stone-900/95 p-4 flex flex-col items-center justify-center text-center gap-2">
                          <AlertCircle className="w-6 h-6 text-amber-600" />
                          <p className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                            接口已返回图片，但预览加载失败
                          </p>
                          <p className="text-[11px] text-stone-500 max-w-[90%] truncate">
                            {activeItem.generatedImageUrl}
                          </p>
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setImgLoadError(false);
                                setImgReloadKey((k) => k + 1);
                              }}
                              className="px-2.5 py-1 text-2xs font-semibold bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 rounded-lg"
                            >
                              重试加载
                            </button>
                            {/^https?:\/\//i.test(activeItem.generatedImageUrl) && (
                              <a
                                href={activeItem.generatedImageUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="px-2.5 py-1 text-2xs font-semibold border border-stone-300 dark:border-stone-700 text-amber-700 dark:text-amber-400 rounded-lg inline-flex items-center gap-1"
                              >
                                <span>新窗口打开原图</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="p-6 text-center text-stone-400 space-y-2">
                      <ImageIcon className="w-9 h-9 mx-auto stroke-1" />
                      <p className="text-xs">点击右上角生成图像，或本地上传替换</p>
                    </div>
                  )}

                  {/* Real-time Generation Progress & Stop Overlay */}
                  {activeGeneratingId === activeItem.id && (
                    <div className="absolute inset-0 z-20 bg-stone-950/80 backdrop-blur-xs text-white p-4 flex flex-col items-center justify-center text-center gap-2.5">
                      <div className="flex items-center gap-2 text-amber-400">
                        <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                        <span className="text-xs font-bold tracking-wide">
                          AI 正在绘制 · 已耗时 {genElapsedSec} 秒
                        </span>
                      </div>

                      <div className="text-xs text-stone-100 font-medium leading-relaxed max-w-[92%] break-all">
                        {genStatusText || '正在请求生图接口…'}
                      </div>

                      {genSteps.length > 1 && (
                        <div className="w-full max-w-[92%] bg-black/40 border border-white/10 rounded-lg px-2.5 py-1.5 text-left space-y-0.5 max-h-20 overflow-y-auto">
                          {genSteps.slice(-3).map((st, i) => (
                            <div key={i} className="text-[10px] font-mono text-stone-300 truncate">
                              [{st.time}] {st.text}
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={handleStopGenerate}
                          className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors"
                        >
                          <Square className="w-3 h-3 fill-current" />
                          <span>停止生成</span>
                        </button>
                      </div>

                      {genElapsedSec >= 20 && (
                        <p className="text-[10px] text-stone-400 max-w-[90%]">
                          生图模型通常需 15–45 秒；若长时间无响应，可点击“停止生成”并检查接口配置或换用免费文字封面。
                        </p>
                      )}
                    </div>
                  )}

                  {/* Real 2.35:1 Safe Zone & Title Mask Overlay */}
                  {activeItem.type === 'cover' && showSafeZone && activeGeneratingId !== activeItem.id && (
                    <div className="pointer-events-none absolute inset-0 flex flex-col justify-center">
                      <div className="w-full aspect-[2.35/1] border-y-2 border-dashed border-amber-400/90 relative flex flex-col justify-end">
                        <div className="px-2 py-0.5 bg-amber-500/80 text-white text-[10px] font-semibold self-start">
                          2.35:1 头条展示区 (900×383)
                        </div>
                        <div className="h-1/3 bg-gradient-to-t from-black/65 to-transparent flex items-end px-2.5 pb-1.5">
                          <span className="text-[11px] text-white/90 font-medium truncate">
                            {currentProject.storyDraft.title || currentProject.title}（底部标题遮挡模拟）
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Download & Crop Actions */}
                {activeItem.generatedImageUrl && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-2xs">
                    <button
                      onClick={() =>
                        handleDownloadImage(activeItem.generatedImageUrl!, `${currentProject.title}_${activeItem.id}`)
                      }
                      className="text-amber-700 dark:text-amber-400 hover:underline flex items-center gap-1 font-medium"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>下载原图</span>
                    </button>

                    {activeItem.type === 'cover' && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            exportCroppedCover(
                              activeItem.generatedImageUrl!,
                              900,
                              383,
                              `${currentProject.title}_头条封面`,
                              coverFocusY
                            ).catch((e) => setGenerateError(e.message))
                          }
                          className="px-2 py-1 rounded bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-100 flex items-center gap-1 font-semibold"
                        >
                          <Crop className="w-3 h-3" />
                          <span>裁切 2.35:1 头条图</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            exportCroppedCover(
                              activeItem.generatedImageUrl!,
                              500,
                              500,
                              `${currentProject.title}_次条方图`,
                              coverFocusY
                            ).catch((e) => setGenerateError(e.message))
                          }
                          className="px-2 py-1 rounded bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:border-amber-500 flex items-center gap-1 font-medium"
                        >
                          <Crop className="w-3 h-3" />
                          <span>裁切 1:1 次条图</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Dual-Ratio Live Crop Preview & Focus Selector (Synced to WeChat Draft Box API) */}
                {activeItem.type === 'cover' && activeItem.generatedImageUrl && (
                  <div className="p-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/40 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-2xs font-semibold text-stone-700 dark:text-stone-300">
                        微信双比例实景裁切（推送草稿箱同步生效）
                      </span>
                      <div className="flex items-center gap-1">
                        {(['top', 'center', 'bottom'] as CoverFocusY[]).map((pos) => (
                          <button
                            key={pos}
                            type="button"
                            onClick={() => setCoverFocusY(pos)}
                            className={`px-2 py-0.5 text-[11px] rounded border transition-colors ${
                              coverFocusY === pos
                                ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 border-stone-900 dark:border-stone-100'
                                : 'bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-400 border-stone-200 dark:border-stone-700'
                            }`}
                          >
                            {pos === 'top' ? '偏上' : pos === 'center' ? '居中' : '偏下'}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-12 gap-2.5 items-end">
                      <div className="col-span-8 space-y-1">
                        <div className="w-full aspect-[2.35/1] rounded-lg overflow-hidden border border-stone-200 dark:border-stone-700 bg-stone-200 dark:bg-stone-800">
                          <img
                            src={withBasePath(activeItem.generatedImageUrl)}
                            alt="2.35:1 预览"
                            className={`w-full h-full object-cover ${focusPosClass}`}
                          />
                        </div>
                        <div className="text-[10px] text-stone-500">订阅号头条 2.35:1</div>
                      </div>
                      <div className="col-span-4 space-y-1">
                        <div className="w-full aspect-square max-w-[78px] rounded-lg overflow-hidden border border-stone-200 dark:border-stone-700 bg-stone-200 dark:bg-stone-800">
                          <img
                            src={withBasePath(activeItem.generatedImageUrl)}
                            alt="1:1 转发预览"
                            className={`w-full h-full object-cover ${focusPosClass}`}
                          />
                        </div>
                        <div className="text-[10px] text-stone-500">转发卡片 1:1</div>
                      </div>
                    </div>
                  </div>
                )}

                <input
                  type="text"
                  value={activeItem.sceneDescription}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateProject((prev) => ({
                      ...prev,
                      illustrations: prev.illustrations.map((ill) =>
                        ill.id === activeItem.id ? { ...ill, sceneDescription: val } : ill
                      ),
                    }));
                  }}
                  placeholder="配图底部说明文字..."
                  className="w-full px-2.5 py-1.5 text-2xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                />

                {/* Zero-cost Local Text Cover Maker (works with text-only API keys!) */}
                {activeItem.type === 'cover' && (
                  <div className="p-3 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-900/50 space-y-2">
                    <div className="flex items-center justify-between text-2xs font-bold text-amber-900 dark:text-amber-200">
                      <span className="flex items-center gap-1">
                        <Type className="w-3.5 h-3.5 text-amber-600" />
                        <span>没配生图 API？免费一键生成 900×383 文字封面</span>
                      </span>
                      {isMakingTextCover && <span className="text-amber-600">生成中...</span>}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {TEXT_COVER_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.id}
                          type="button"
                          disabled={isMakingTextCover}
                          onClick={() => handleMakeFreeTextCover(tpl.id)}
                          className="px-2.5 py-1 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 hover:border-amber-500 text-2xs font-medium text-stone-700 dark:text-stone-200 flex items-center gap-1.5"
                        >
                          <span
                            className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                            style={{ backgroundColor: tpl.bgStart }}
                          />
                          <span>{tpl.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Free Stock Photo Search Shortcuts */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-2xs text-stone-500 pt-1">
                  <span>免费无版权找图（下载后点上方“本地上传”）：</span>
                  <div className="flex items-center gap-2.5">
                    <a
                      href={`https://unsplash.com/s/photos/${encodeURIComponent(
                        (activeItem.promptEn || currentProject.storyDraft.title || 'minimal').split(',')[0].slice(0, 40)
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-0.5 font-medium"
                    >
                      Unsplash <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href={`https://www.pexels.com/zh-cn/search/${encodeURIComponent(
                        (activeItem.sceneDescription || currentProject.storyDraft.title || '生活').slice(0, 20)
                      )}/`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-0.5 font-medium"
                    >
                      Pexels 中文 <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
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
                        <span className="text-emerald-600 flex items-center gap-1">
                          <Check className="w-3 h-3" />
                          已复制
                        </span>
                      ) : (
                        <span className="flex items-center gap-1">
                          <Copy className="w-3 h-3" />
                          复制
                        </span>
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
                        <span className="text-emerald-600 flex items-center gap-1">
                          <Check className="w-3 h-3" />
                          已复制
                        </span>
                      ) : (
                        <span className="flex items-center gap-1">
                          <Copy className="w-3 h-3" />
                          复制
                        </span>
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
          <p className="text-xs max-w-sm">点击上方「根据正文规划配图」或手动添加画幅。</p>
          <button
            type="button"
            onClick={handleAddSlot}
            className="px-3.5 py-1.5 text-xs font-semibold bg-amber-600 text-white rounded-lg inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>手动添加首图画幅</span>
          </button>
        </div>
      )}
    </div>
  );
};
