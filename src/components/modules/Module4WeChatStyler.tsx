import React, { useState, useMemo, useRef } from 'react';
import { useStory } from '../../context/StoryContext';
import {
  generateWeChatInlineHtml,
  parseMarkdownBlocks,
  WECHAT_THEMES,
  WECHAT_THEME_LIST,
  WECHAT_LAYOUT_FORMATS,
  WECHAT_IMAGE_FRAMES,
  WECHAT_STYLE_PRESETS,
  DOOCS_COLOR_SWATCHES,
  WECHAT_FONT_OVERRIDES,
  WeChatThemeCategory,
  WeChatStylePreset,
  recommendThemeForStyleMode,
} from '../../utils/wechatHtmlGenerator';
import { WeChatLayoutFormat, WeChatLayoutSettings } from '../../types/story';
import { withBasePath } from '../../utils/assetUrl';
import {
  uploadImageFileToLocal,
  splitLongParagraphsText,
} from '../../utils/localImageUpload';
import { buildAutoDigest } from '../../utils/documentParser';
import {
  RichMarkdownToolbar,
  handleEditorImageFiles,
} from '../common/RichMarkdownToolbar';
import { CoverCropStudio, CroppedCoverPreview } from '../common/CoverCropStudio';
import { resolveActiveCoverCrops } from '../../utils/coverCrop';
import {
  getFreshPublishAudit,
  syncPublishAuditAfterDraftChange,
} from '../../utils/publishAuditSync';
import {
  Copy,
  Check,
  ArrowRight,
  ThumbsUp,
  Heart,
  Share2,
  MoreHorizontal,
  ChevronLeft,
  Type,
  Image as ImageIcon,
  Info,
  Send,
  Smartphone,
  LayoutList,
  MessageSquareShare,
  Sparkles,
  LayoutTemplate,
  Palette,
  Frame,
  FileEdit,
  Undo2,
  Redo2,
  Upload,
  Trash2,
  RotateCcw,
  Loader2,
} from 'lucide-react';

const THEME_CATEGORY_TABS: { id: 'all' | WeChatThemeCategory; label: string }[] = [
  { id: 'all', label: '全部 12 款' },
  { id: 'doocs', label: 'Doocs 风格' },
  { id: 'story', label: '故事随笔' },
  { id: 'guide', label: '干货专栏' },
  { id: 'tech_finance', label: '科技财经' },
  { id: 'classic_emotion', label: '国风情感' },
];

/** Crisp miniature visual skeleton showing structural layout differences (not just color) */
const FormatWireframe: React.FC<{ format: WeChatLayoutFormat; accent: string; quoteBg: string }> = ({
  format,
  accent,
  quoteBg,
}) => {
  switch (format) {
    case 'doocs-classic':
      return (
        <div className="w-full h-[54px] rounded-md bg-white dark:bg-stone-950 border border-stone-200/80 dark:border-stone-800 p-1.5 flex flex-col justify-between overflow-hidden">
          <div className="flex justify-center">
            <span
              className="text-[8px] font-bold px-2.5 py-0.5 rounded-sm text-white leading-tight"
              style={{ backgroundColor: accent }}
            >
              Doocs 经典
            </span>
          </div>
          <div className="rounded-xs bg-stone-100 dark:bg-stone-800/80 border-l-2 px-1.5 py-1 flex items-center justify-between" style={{ borderLeftColor: accent }}>
            <div className="h-1 w-14 bg-stone-400/70 rounded-xs" />
            <div className="flex items-center gap-0.5">
              <span className="w-1 h-1 rounded-full bg-rose-400" />
              <span className="w-1 h-1 rounded-full bg-amber-400" />
              <span className="w-1 h-1 rounded-full bg-emerald-400" />
            </div>
          </div>
        </div>
      );
    case 'doocs-grace':
      return (
        <div className="w-full h-[54px] rounded-md bg-white dark:bg-stone-950 border border-stone-200/80 dark:border-stone-800 p-1.5 flex flex-col justify-between overflow-hidden">
          <div className="flex justify-center">
            <span
              className="text-[8px] font-bold px-2.5 py-0.5 rounded-full leading-tight border"
              style={{ backgroundColor: quoteBg, color: accent, borderColor: `${accent}35` }}
            >
              优雅胶囊标题
            </span>
          </div>
          <div
            className="rounded-md px-1.5 py-1 border-l-2 space-y-1"
            style={{ backgroundColor: quoteBg, borderLeftColor: accent }}
          >
            <div className="h-1 w-4/5 bg-stone-400/60 rounded-xs" />
            <div className="h-1 w-3/5 bg-stone-300/80 rounded-xs" />
          </div>
        </div>
      );
    case 'doocs-simple':
      return (
        <div className="w-full h-[54px] rounded-md bg-white dark:bg-stone-950 border border-stone-200/80 dark:border-stone-800 p-2 flex flex-col justify-between overflow-hidden">
          <div className="border-b pb-1 flex items-center gap-1" style={{ borderBottomColor: accent }}>
            <div className="h-1.5 w-16 rounded-xs bg-stone-700 dark:bg-stone-300" />
          </div>
          <div className="border-l-2 pl-1.5 space-y-1" style={{ borderLeftColor: accent }}>
            <div className="h-1 w-full bg-stone-200 dark:bg-stone-700 rounded-xs" />
            <div className="h-1 w-2/3 bg-stone-200 dark:bg-stone-700 rounded-xs" />
          </div>
        </div>
      );
    case 'numbered-magazine':
      return (
        <div className="w-full h-[54px] rounded-md bg-white dark:bg-stone-950 border border-stone-200/80 dark:border-stone-800 p-2 flex flex-col justify-between overflow-hidden">
          <div className="flex items-end gap-1.5 border-b border-stone-200 dark:border-stone-700 pb-1">
            <span className="text-[13px] font-black leading-none opacity-30 font-serif" style={{ color: accent }}>
              01
            </span>
            <div className="h-1.5 w-14 rounded-xs" style={{ backgroundColor: accent }} />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-serif font-bold leading-none" style={{ color: accent }}>
              “
            </span>
            <div className="flex-1 space-y-1">
              <div className="h-1 w-full bg-stone-200 dark:bg-stone-700 rounded-xs" />
              <div className="h-1 w-3/4 bg-stone-200 dark:bg-stone-700 rounded-xs" />
            </div>
          </div>
        </div>
      );
    case 'card-digest':
      return (
        <div className="w-full h-[54px] rounded-md bg-white dark:bg-stone-950 border border-stone-200/80 dark:border-stone-800 p-1.5 flex flex-col justify-between overflow-hidden">
          <div
            className="flex items-center gap-1 px-1.5 py-0.5 rounded-xs border-l-2"
            style={{ backgroundColor: quoteBg, borderLeftColor: accent }}
          >
            <span
              className="text-[8px] font-bold px-1 rounded-xs text-white leading-tight"
              style={{ backgroundColor: accent }}
            >
              01
            </span>
            <div className="h-1.5 w-12 rounded-xs bg-stone-500/50" />
          </div>
          <div
            className="rounded-xs px-1.5 py-1 border flex items-center gap-1"
            style={{ backgroundColor: quoteBg, borderColor: `${accent}40` }}
          >
            <span className="text-[8px] font-bold leading-none" style={{ color: accent }}>
              ✓
            </span>
            <div className="h-1 flex-1 bg-stone-400/50 rounded-xs" />
          </div>
        </div>
      );
    case 'newspaper-column':
      return (
        <div className="w-full h-[54px] rounded-md bg-white dark:bg-stone-950 border border-stone-200/80 dark:border-stone-800 p-2 flex flex-col justify-between overflow-hidden">
          <div className="space-y-0.5">
            <div className="h-[2px] w-full" style={{ backgroundColor: accent }} />
            <div className="h-[1px] w-full bg-stone-300 dark:bg-stone-700" />
          </div>
          <div className="flex items-center gap-1.5 border-b-2 pb-0.5" style={{ borderBottomColor: accent }}>
            <span
              className="text-[8px] font-bold px-1.5 py-0.5 text-white leading-none"
              style={{ backgroundColor: accent }}
            >
              栏目 01
            </span>
            <div className="h-1 w-10 bg-stone-300 dark:bg-stone-700" />
          </div>
          <div className="border-y border-stone-300 dark:border-stone-700 py-0.5 flex justify-center">
            <div className="h-1 w-16 bg-stone-400/70" />
          </div>
        </div>
      );
    case 'minimal-journal':
      return (
        <div className="w-full h-[54px] rounded-md bg-white dark:bg-stone-950 border border-stone-200/80 dark:border-stone-800 p-1.5 flex flex-col justify-between items-center overflow-hidden">
          <div className="flex items-center gap-1 text-[9px] font-serif" style={{ color: accent }}>
            <span>✦</span>
            <div className="h-1.5 w-10 rounded-xs" style={{ backgroundColor: accent }} />
            <span>✦</span>
          </div>
          <div
            className="w-full rounded-xs border border-dashed px-2 py-1 flex flex-col items-center gap-1"
            style={{ borderColor: accent, backgroundColor: quoteBg }}
          >
            <div className="h-1 w-14 bg-stone-400/60 rounded-xs" />
            <div className="h-1 w-10 bg-stone-300/80 rounded-xs" />
          </div>
        </div>
      );
    case 'tech-doc':
      return (
        <div className="w-full h-[54px] rounded-md bg-white dark:bg-stone-950 border border-stone-200/80 dark:border-stone-800 p-1.5 flex flex-col justify-between overflow-hidden">
          <div className="flex items-center gap-1 font-mono text-[8px] font-bold" style={{ color: accent }}>
            <span>## 01</span>
            <div className="h-1.5 w-12 rounded-xs bg-stone-400/60" />
          </div>
          <div className="rounded-xs bg-slate-900 px-1.5 py-1 flex items-center justify-between">
            <div className="flex items-center gap-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            </div>
            <div className="h-1 w-14 bg-slate-500 rounded-xs" />
          </div>
        </div>
      );
    case 'classic-book':
    default:
      return (
        <div className="w-full h-[54px] rounded-md bg-white dark:bg-stone-950 border border-stone-200/80 dark:border-stone-800 p-2 flex flex-col justify-between overflow-hidden">
          <div className="flex flex-col gap-0.5">
            <div className="h-1.5 w-14 rounded-xs" style={{ backgroundColor: accent }} />
            <div className="h-[2px] w-6 rounded-xs opacity-60" style={{ backgroundColor: accent }} />
          </div>
          <div className="space-y-1">
            <div className="h-1 w-full pl-3">
              <div className="h-full w-full bg-stone-300 dark:bg-stone-700 rounded-xs" />
            </div>
            <div className="h-1 w-full bg-stone-200 dark:bg-stone-800 rounded-xs" />
            <div className="h-1 w-4/5 bg-stone-200 dark:bg-stone-800 rounded-xs" />
          </div>
        </div>
      );
  }
};

export const Module4WeChatStyler: React.FC<{ onOpenWeChatPush?: () => void }> = ({
  onOpenWeChatPush,
}) => {
  const { currentProject, updateProject, setActiveStep } = useStory();
  const settings = currentProject.layoutSettings;
  const draft = currentProject.storyDraft;
  const illustrations = currentProject.illustrations || [];

  const [leftTab, setLeftTab] = useState<'edit' | 'format' | 'theme' | 'params' | 'images'>('edit');
  const [themeCategory, setThemeCategory] = useState<'all' | WeChatThemeCategory>('all');
  const [previewScene, setPreviewScene] = useState<'article' | 'feed' | 'share'>('article');
  const [copySuccess, setCopySuccess] = useState(false);
  const [copyHtmlCode, setCopyHtmlCode] = useState(false);

  // Live content editor history & image upload states
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const coverUploadRef = useRef<HTMLInputElement>(null);
  const articleImgUploadRef = useRef<HTMLInputElement>(null);
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [isUploadingArticleImg, setIsUploadingArticleImg] = useState(false);
  const [imgTabNotice, setImgTabNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const activeFormat: WeChatLayoutFormat = settings.layoutFormat || 'classic-book';
  const activeFrame = settings.imageFrame || 'clean';
  const activeThemeMeta = WECHAT_THEMES[settings.theme] || WECHAT_THEMES['warm-paper'];
  const effectiveAccent =
    settings.customPrimaryColor && /^#[0-9a-fA-F]{6}$/.test(settings.customPrimaryColor)
      ? settings.customPrimaryColor
      : activeThemeMeta.primaryAccent;

  const coverImgUrl = illustrations.find((i) => i.type === 'cover' && i.generatedImageUrl)?.generatedImageUrl;
  const coverFocusY = currentProject.wechatDraft?.coverFocusY || 'center';
  const activeCoverCrops = useMemo(
    () => resolveActiveCoverCrops(currentProject.wechatDraft, coverImgUrl),
    [currentProject.wechatDraft, coverImgUrl]
  );
  const freshAudit = useMemo(() => getFreshPublishAudit(currentProject), [currentProject]);
  const previewDigest =
    (freshAudit?.digest || '').trim() || buildAutoDigest(draft.content || '', 68);

  const recommendedTheme = recommendThemeForStyleMode(currentProject.styleMode);
  const visibleThemes = useMemo(
    () =>
      themeCategory === 'all'
        ? WECHAT_THEME_LIST
        : WECHAT_THEME_LIST.filter((t) => t.category === themeCategory),
    [themeCategory]
  );

  // Single source of truth: phone preview renders the exact same inline HTML exported to WeChat
  const generatedHtml = useMemo(
    () => generateWeChatInlineHtml(currentProject),
    [currentProject]
  );

  const blocks = useMemo(() => parseMarkdownBlocks(draft.content || ''), [draft.content]);
  const articleIllustrations = illustrations.filter((ill) => ill.type === 'article');
  const hasBase64Image =
    illustrations.some((ill) => ill.generatedImageUrl?.startsWith('data:image/')) ||
    (draft.content || '').includes('data:image/');

  const draftTitle = draft.title !== undefined ? draft.title : currentProject.title || '';
  const draftContent = draft.content || '';
  const titleLen = draftTitle.trim().length;
  const contentLen = draftContent.length;

  const updateDraftTitle = (nextTitle: string) => {
    updateProject((prev) => ({
      ...prev,
      title: nextTitle.trim() ? nextTitle : prev.title,
      storyDraft: {
        ...prev.storyDraft,
        title: nextTitle,
      },
      publishAudit: syncPublishAuditAfterDraftChange(prev, nextTitle, prev.storyDraft.content || ''),
    }));
  };

  const updateDraftContent = (nextContent: string, pushHistory = false) => {
    if (pushHistory && nextContent !== draftContent) {
      setUndoStack((prev) => [...prev.slice(-24), draftContent]);
      setRedoStack([]);
    }
    const wordCount = nextContent.replace(/\s+/g, '').length;
    updateProject((prev) => ({
      ...prev,
      storyDraft: {
        ...prev.storyDraft,
        content: nextContent,
        wordCount,
        readingTimeMinutes: Math.max(1, Math.round(wordCount / 400)),
      },
      publishAudit: syncPublishAuditAfterDraftChange(
        prev,
        prev.storyDraft.title || prev.title || '',
        nextContent
      ),
    }));
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, draftContent]);
    updateDraftContent(prev, false);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((s) => [...s, draftContent]);
    updateDraftContent(next, false);
  };

  const handleSplitParagraphs = () => {
    const split = splitLongParagraphsText(draftContent);
    if (split !== draftContent) {
      updateDraftContent(split, true);
    }
  };

  const handleEditorPaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const f = items[i].getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length === 0) return;
    e.preventDefault();
    await handleEditorImageFiles(
      files,
      editorRef,
      draftContent,
      (nextVal) => updateDraftContent(nextVal, true),
      'styler'
    );
  };

  const handleEditorDrop = async (e: React.DragEvent<HTMLTextAreaElement>) => {
    const files = e.dataTransfer?.files;
    if (!files || files.length === 0) return;
    const hasImg = Array.from(files).some((f) => f.type.startsWith('image/'));
    if (!hasImg) return;
    e.preventDefault();
    await handleEditorImageFiles(
      files,
      editorRef,
      draftContent,
      (nextVal) => updateDraftContent(nextVal, true),
      'styler'
    );
  };

  const handleUploadLocalCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingCover(true);
    setImgTabNotice(null);
    try {
      const uploaded = await uploadImageFileToLocal(file, 'cover');
      updateProject((prev) => {
        const existingCover = prev.illustrations.find((i) => i.type === 'cover');
        if (existingCover) {
          return {
            ...prev,
            illustrations: prev.illustrations.map((i) =>
              i.id === existingCover.id
                ? {
                    ...i,
                    generatedImageUrl: uploaded.url,
                    sceneDescription: uploaded.alt || i.sceneDescription,
                  }
                : i
            ),
          };
        }
        return {
          ...prev,
          illustrations: [
            {
              id: `cover-local-${Date.now()}`,
              type: 'cover',
              placement: '公众号头条封面',
              sceneDescription: uploaded.alt || '本地上传封面图',
              promptZh: '',
              promptEn: '',
              stylePreset: 'local-upload',
              aspectRatio: '16:9',
              generatedImageUrl: uploaded.url,
            },
            ...prev.illustrations,
          ],
        };
      });
      setImgTabNotice({ type: 'ok', text: '已上传并更新本地封面图，右侧信息流/转发卡片已实时刷新。' });
    } catch (err: any) {
      setImgTabNotice({ type: 'err', text: err?.message || '上传封面图失败' });
    } finally {
      setIsUploadingCover(false);
      e.target.value = '';
    }
  };

  const handleUploadLocalArticleImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setIsUploadingArticleImg(true);
    setImgTabNotice(null);
    try {
      const addedItems: { url: string; alt: string }[] = [];
      for (const file of Array.from(files)) {
        const uploaded = await uploadImageFileToLocal(file, 'article');
        addedItems.push({ url: uploaded.url, alt: uploaded.alt });
      }
      if (addedItems.length > 0) {
        updateProject((prev) => {
          const existingCount = prev.illustrations.filter((i) => i.type === 'article').length;
          const newIlls = addedItems.map((item, idx) => ({
            id: `article-local-${Date.now()}-${idx}`,
            type: 'article' as const,
            placement: `本地插图 ${existingCount + idx + 1}`,
            sceneDescription: item.alt,
            promptZh: '',
            promptEn: '',
            stylePreset: 'local-upload',
            aspectRatio: '16:9',
            generatedImageUrl: item.url,
          }));
          return {
            ...prev,
            illustrations: [...prev.illustrations, ...newIlls],
          };
        });
        setImgTabNotice({
          type: 'ok',
          text: `已添加 ${addedItems.length} 张本地插图，可在下方调整插入段落位置，或在「内容编辑」直接传图到光标处。`,
        });
      }
    } catch (err: any) {
      setImgTabNotice({ type: 'err', text: err?.message || '上传本地插图失败' });
    } finally {
      setIsUploadingArticleImg(false);
      e.target.value = '';
    }
  };

  const handleRemoveIllustration = (illId: string) => {
    updateProject((prev) => ({
      ...prev,
      illustrations: prev.illustrations.filter((i) => i.id !== illId),
    }));
  };

  const handleCopyRichText = async () => {
    const plainText = `${draftTitle}\n\n${draftContent}`;

    try {
      if (navigator.clipboard && window.ClipboardItem) {
        const item = new ClipboardItem({
          'text/html': new Blob([generatedHtml], { type: 'text/html' }),
          'text/plain': new Blob([plainText], { type: 'text/plain' }),
        });
        await navigator.clipboard.write([item]);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = generatedHtml;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 3000);
    } catch {
      navigator.clipboard.writeText(generatedHtml);
      setCopyHtmlCode(true);
      setTimeout(() => setCopyHtmlCode(false), 3000);
    }
  };

  const updateSetting = <K extends keyof WeChatLayoutSettings>(
    key: K,
    value: WeChatLayoutSettings[K]
  ) => {
    updateProject((prev) => ({
      ...prev,
      layoutSettings: {
        ...prev.layoutSettings,
        [key]: value,
      },
    }));
  };

  const updateSettingsBatch = (patch: Partial<WeChatLayoutSettings>) => {
    updateProject((prev) => ({
      ...prev,
      layoutSettings: {
        ...prev.layoutSettings,
        ...patch,
      },
    }));
  };

  const applyPreset = (preset: WeChatStylePreset) => {
    updateSettingsBatch({
      theme: preset.theme,
      layoutFormat: preset.layoutFormat,
      imageFrame: preset.imageFrame,
      dividerStyle: preset.dividerStyle,
      autoNumberHeadings: preset.autoNumberHeadings,
      showHeaderMeta: preset.showHeaderMeta,
      indent: preset.indent,
      macCodeBlock: preset.macCodeBlock,
      customPrimaryColor: undefined,
    });
  };

  const updateIllustrationPosition = (illId: string, blockIdx: number | undefined) => {
    updateProject((prev) => ({
      ...prev,
      illustrations: prev.illustrations.map((ill) =>
        ill.id === illId ? { ...ill, insertAfterBlock: blockIdx } : ill
      ),
    }));
  };

  return (
    <div className="flex flex-col gap-3 desk:h-full min-h-0">
      {/* Compact Top Bar */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 px-3 sm:px-4 py-2.5 rounded-xl shadow-2xs flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100 font-editorial-serif truncate">
            微信公众号所见即所得编辑、Doocs 排版与手机预览
          </h2>
          <p className="text-2xs text-stone-500 truncate">
            左侧自由改稿/传本地图，右侧实时预览 · 9 种版式 × 12 款配色 × 自定义主题色 × Mac 代码块
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {onOpenWeChatPush && (
            <button
              onClick={onOpenWeChatPush}
              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{currentProject.wechatDraft?.mediaId ? '更新微信草稿' : '推送微信草稿箱'}</span>
            </button>
          )}

          <button
            onClick={handleCopyRichText}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors whitespace-nowrap"
          >
            {copySuccess ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>已复制微信富文本！</span>
              </>
            ) : copyHtmlCode ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>已复制 HTML 源码</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>复制富文本</span>
              </>
            )}
          </button>

          <button
            onClick={() => setActiveStep(5)}
            className="px-3.5 py-1.5 bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <span>推草稿与发布</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Split-Pane */}
      <div className="desk:flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left Pane (6 cols when editing for spacious editor, 5 cols for styling tabs) */}
        <div
          className={`${
            leftTab === 'edit' ? 'xl:col-span-6' : 'xl:col-span-5'
          } min-w-0 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl shadow-2xs flex flex-col desk:min-h-0 desk:overflow-hidden`}
        >
          <div className="flex items-center border-b border-stone-100 dark:border-stone-800 px-2 pt-2 gap-0.5 shrink-0 overflow-x-auto">
            <button
              onClick={() => setLeftTab('edit')}
              className={`px-2.5 py-2 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                leftTab === 'edit'
                  ? 'border-amber-600 text-amber-800 dark:text-amber-300'
                  : 'border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
              }`}
            >
              <FileEdit className="w-3.5 h-3.5" />
              <span>内容编辑</span>
            </button>

            <button
              onClick={() => setLeftTab('format')}
              className={`px-2.5 py-2 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                leftTab === 'format'
                  ? 'border-amber-600 text-amber-800 dark:text-amber-300'
                  : 'border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
              }`}
            >
              <LayoutTemplate className="w-3.5 h-3.5" />
              <span>版式格式</span>
            </button>

            <button
              onClick={() => setLeftTab('theme')}
              className={`px-2.5 py-2 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                leftTab === 'theme'
                  ? 'border-amber-600 text-amber-800 dark:text-amber-300'
                  : 'border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
              <span>配色字号</span>
            </button>

            <button
              onClick={() => setLeftTab('params')}
              className={`px-2.5 py-2 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                leftTab === 'params'
                  ? 'border-amber-600 text-amber-800 dark:text-amber-300'
                  : 'border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
              }`}
            >
              <Type className="w-3.5 h-3.5" />
              <span>段落细节</span>
            </button>

            <button
              onClick={() => setLeftTab('images')}
              className={`px-2.5 py-2 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                leftTab === 'images'
                  ? 'border-amber-600 text-amber-800 dark:text-amber-300'
                  : 'border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-200'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>封面插图</span>
            </button>
          </div>

          {leftTab === 'edit' ? (
            /* Live WYSIWYG-paired Markdown & Local Image Editor */
            <div className="flex-1 min-h-0 flex flex-col">
              {/* Editable Title Row with Official 64-char Limit */}
              <div className="px-3 py-2 border-b border-stone-100 dark:border-stone-800 flex items-center gap-2 shrink-0">
                <div className="relative flex-1 min-w-0">
                  <input
                    type="text"
                    value={draftTitle}
                    onChange={(e) => updateDraftTitle(e.target.value)}
                    placeholder="输入公众号文章标题（官方上限 64 字，32 字内手机不折叠）"
                    className="w-full pl-2.5 pr-12 py-1.5 text-xs font-bold font-editorial-serif bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                  <span
                    title="微信公众号官方标题上限 64 字；推荐 32 字以内避免信息流折叠"
                    className={`absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-mono tabular-nums ${
                      titleLen > 64
                        ? 'text-rose-600 font-bold'
                        : titleLen > 32
                        ? 'text-amber-600 font-semibold'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {titleLen}/64
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={undoStack.length === 0}
                    title="撤销"
                    className="p-1.5 rounded border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:border-amber-500 disabled:opacity-35"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleRedo}
                    disabled={redoStack.length === 0}
                    title="重做"
                    className="p-1.5 rounded border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:border-amber-500 disabled:opacity-35"
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Rich Formatting & Local Image Upload Toolbar */}
              <RichMarkdownToolbar
                textareaRef={editorRef}
                value={draftContent}
                onChange={(nextVal) => updateDraftContent(nextVal, true)}
                onSplitParagraphs={handleSplitParagraphs}
                compact
                uploadPrefix="styler"
              />

              {/* Live Markdown Textarea */}
              <textarea
                ref={editorRef}
                value={draftContent}
                onChange={(e) => updateDraftContent(e.target.value, false)}
                onPaste={(e) => void handleEditorPaste(e)}
                onDrop={(e) => void handleEditorDrop(e)}
                onDragOver={(e) => {
                  if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
                }}
                placeholder={'在此自由编辑文章内容与格式，右侧手机实时预览：\n\n• 支持 ## 章节 / ### 小节 / **加粗** / ==高亮== / > [!TIP] 提示框 / Mac 代码块\n• 点击上方「上传本地图片」，或直接 Ctrl+V 粘贴截图 / 拖拽本地图片到此处'}
                className="flex-1 w-full p-3.5 text-sm font-mono text-stone-900 dark:text-stone-100 bg-transparent border-none focus:outline-none leading-relaxed resize-none min-h-[380px] desk:min-h-0"
              />

              {/* Footer Status Strip */}
              <div className="px-3 py-1.5 border-t border-stone-100 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500 shrink-0">
                <span className="truncate">
                  支持 Ctrl+V 粘贴截图、拖拽上传本地图片（推送草稿箱自动转存微信素材）
                </span>
                <span
                  className={`font-mono tabular-nums shrink-0 ${
                    contentLen > 20000 ? 'text-rose-600 font-bold' : 'text-stone-500'
                  }`}
                >
                  正文 {contentLen.toLocaleString()} / 20,000 字
                </span>
              </div>
            </div>
          ) : (
            <div className="max-h-[480px] desk:max-h-none desk:flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
              {leftTab === 'format' && (
                <>
                  {/* 1. One-Click Master Presets */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                        <span>一键大师套装（含 Doocs 热门风格）</span>
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {WECHAT_STYLE_PRESETS.map((preset) => {
                        const presetTheme = WECHAT_THEMES[preset.theme];
                        const isActive =
                          activeFormat === preset.layoutFormat &&
                          settings.theme === preset.theme &&
                          activeFrame === preset.imageFrame &&
                          !settings.customPrimaryColor;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => applyPreset(preset)}
                            className={`px-2.5 py-2 rounded-lg border text-left transition-all flex items-center gap-2 ${
                              isActive
                                ? 'border-amber-600 bg-amber-50/50 dark:bg-amber-950/25 ring-1 ring-amber-600/20'
                                : 'border-stone-200 dark:border-stone-800 hover:border-stone-300 bg-stone-50/40 dark:bg-stone-800/30'
                            }`}
                          >
                            <span
                              className="w-2.5 h-7 rounded-xs shrink-0"
                              style={{ backgroundColor: presetTheme?.primaryAccent || '#0F4C81' }}
                            />
                            <div className="min-w-0">
                              <div className="text-[11px] font-bold text-stone-900 dark:text-stone-100 truncate">
                                {preset.name}
                              </div>
                              <div className="text-[10px] text-stone-500 dark:text-stone-400 truncate">
                                {preset.subtitle}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 2. 9 Structural Layout Formats */}
                  <div className="space-y-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                        9 种文章结构版式（含 Doocs 经典 / 优雅 / 简洁）
                      </span>
                      <span className="text-[10px] text-stone-400">自由搭配任意主题色</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {WECHAT_LAYOUT_FORMATS.map((fmt) => {
                        const isSelected = activeFormat === fmt.id;
                        return (
                          <button
                            key={fmt.id}
                            type="button"
                            onClick={() =>
                              updateSettingsBatch({
                                layoutFormat: fmt.id,
                                imageFrame: fmt.recommendedFrame,
                                autoNumberHeadings: fmt.defaultAutoNumber,
                                showHeaderMeta: fmt.id !== 'classic-book' && fmt.id !== 'doocs-simple',
                                macCodeBlock: Boolean(fmt.defaultMacCode || fmt.id === 'tech-doc'),
                              })
                            }
                            className={`p-2.5 rounded-xl border text-left transition-all flex flex-col gap-2 ${
                              isSelected
                                ? 'border-amber-600 bg-amber-50/40 dark:bg-amber-950/20 ring-1 ring-amber-600/25'
                                : 'border-stone-200 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700 bg-white dark:bg-stone-900'
                            }`}
                          >
                            <FormatWireframe
                              format={fmt.id}
                              accent={effectiveAccent}
                              quoteBg={activeThemeMeta.quoteBg}
                            />
                            <div className="space-y-0.5">
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                                  {fmt.name}
                                </span>
                                <span className="text-[10px] text-amber-700 dark:text-amber-400 font-medium shrink-0">
                                  {fmt.tagline.split(' · ')[0]}
                                </span>
                              </div>
                              <p className="text-[11px] text-stone-500 dark:text-stone-400 line-clamp-2 leading-snug">
                                {fmt.desc}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 3. Image Frame Picker */}
                  <div className="space-y-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-700 dark:text-stone-300">
                      <Frame className="w-3.5 h-3.5 text-stone-500" />
                      <span>内文配图相框样式</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {WECHAT_IMAGE_FRAMES.map((fr) => (
                        <button
                          key={fr.id}
                          type="button"
                          onClick={() => updateSetting('imageFrame', fr.id)}
                          className={`px-2.5 py-2 rounded-lg border text-left transition-colors ${
                            activeFrame === fr.id
                              ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                              : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400 hover:border-stone-300'
                          }`}
                        >
                          <div className="text-xs font-semibold">{fr.name}</div>
                          <div className="text-[10px] opacity-75">{fr.hint}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 4. Structural Toggles */}
                  <div className="space-y-2.5 pt-2 border-t border-stone-100 dark:border-stone-800 text-xs">
                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="text-stone-700 dark:text-stone-300">Mac 风格三点代码块窗口（显示代码语言）</span>
                      <input
                        type="checkbox"
                        checked={
                          settings.macCodeBlock ??
                          Boolean(
                            WECHAT_LAYOUT_FORMATS.find((f) => f.id === activeFormat)?.defaultMacCode ||
                              activeFormat === 'tech-doc'
                          )
                        }
                        onChange={(e) => updateSetting('macCodeBlock', e.target.checked)}
                        className="rounded text-amber-600 focus:ring-amber-500 w-4 h-4"
                      />
                    </label>
                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="text-stone-700 dark:text-stone-300">章节小标题自动编号（01 / 02 / 03）</span>
                      <input
                        type="checkbox"
                        checked={
                          settings.autoNumberHeadings ??
                          Boolean(WECHAT_LAYOUT_FORMATS.find((f) => f.id === activeFormat)?.defaultAutoNumber)
                        }
                        onChange={(e) => updateSetting('autoNumberHeadings', e.target.checked)}
                        className="rounded text-amber-600 focus:ring-amber-500 w-4 h-4"
                      />
                    </label>
                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="text-stone-700 dark:text-stone-300">显示顶部刊头 / 预计阅读时长导读条</span>
                      <input
                        type="checkbox"
                        checked={
                          settings.showHeaderMeta ??
                          (activeFormat !== 'classic-book' && activeFormat !== 'doocs-simple')
                        }
                        onChange={(e) => updateSetting('showHeaderMeta', e.target.checked)}
                        className="rounded text-amber-600 focus:ring-amber-500 w-4 h-4"
                      />
                    </label>
                  </div>
                </>
              )}

              {leftTab === 'theme' && (
                <>
                  {/* Custom Primary Accent Color Swatches (md.doocs.org style) */}
                  <div className="space-y-2 pb-3 border-b border-stone-100 dark:border-stone-800">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                        自定义主题强调色（实时联动标题/加粗/引用）
                      </span>
                      {settings.customPrimaryColor && (
                        <button
                          type="button"
                          onClick={() => updateSetting('customPrimaryColor', undefined)}
                          className="inline-flex items-center gap-1 text-2xs text-stone-500 hover:text-amber-700 dark:hover:text-amber-400"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>恢复默认</span>
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {DOOCS_COLOR_SWATCHES.map((sw) => {
                        const isPicked =
                          settings.customPrimaryColor?.toLowerCase() === sw.color.toLowerCase();
                        return (
                          <button
                            key={sw.color}
                            type="button"
                            title={`${sw.name} (${sw.color})`}
                            onClick={() => updateSetting('customPrimaryColor', sw.color)}
                            className={`w-6 h-6 rounded-full border-2 transition-transform ${
                              isPicked
                                ? 'border-stone-900 dark:border-white scale-110'
                                : 'border-white dark:border-stone-800 hover:scale-105'
                            }`}
                            style={{ backgroundColor: sw.color }}
                          />
                        );
                      })}
                      <label
                        title="自定义任意 Hex 颜色"
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-2xs text-stone-600 dark:text-stone-300 cursor-pointer hover:border-amber-500"
                      >
                        <input
                          type="color"
                          value={effectiveAccent}
                          onChange={(e) => updateSetting('customPrimaryColor', e.target.value)}
                          className="w-4 h-4 rounded border-0 p-0 bg-transparent cursor-pointer"
                        />
                        <span className="font-mono uppercase">{effectiveAccent}</span>
                      </label>
                    </div>
                  </div>

                  {/* Theme Palette Gallery */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                        色彩与字体主题（12 款配色 · 与 9 种版式自由混搭）
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setThemeCategory('all');
                          updateSettingsBatch({
                            theme: recommendedTheme,
                            customPrimaryColor: undefined,
                          });
                        }}
                        className="inline-flex items-center gap-1 text-2xs font-medium text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap shrink-0"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>按当前文体推荐</span>
                      </button>
                    </div>

                    {/* Category Filter Strip */}
                    <div className="flex flex-wrap items-center gap-1">
                      {THEME_CATEGORY_TABS.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setThemeCategory(cat.id)}
                          className={`px-2.5 py-1 text-2xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                            themeCategory === cat.id
                              ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 border-stone-900 dark:border-stone-100'
                              : 'bg-stone-50 dark:bg-stone-800/60 text-stone-600 dark:text-stone-400 border-stone-200 dark:border-stone-700 hover:border-stone-300'
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>

                    {/* 2-Column Visual Swatch Gallery */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {visibleThemes.map((th) => {
                        const isSelected = settings.theme === th.id;
                        const isRecommended = recommendedTheme === th.id;
                        return (
                          <button
                            key={th.id}
                            type="button"
                            onClick={() =>
                              updateSettingsBatch({ theme: th.id, customPrimaryColor: undefined })
                            }
                            className={`p-2.5 rounded-xl border text-left transition-all flex flex-col gap-2 ${
                              isSelected
                                ? 'border-amber-600 bg-amber-50/40 dark:bg-amber-950/20 ring-1 ring-amber-600/25'
                                : 'border-stone-200 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700 bg-white dark:bg-stone-900'
                            }`}
                          >
                            <div
                              className="w-full rounded-lg border border-black/5 px-2.5 py-2 flex items-center justify-between gap-2"
                              style={{ backgroundColor: th.containerBg }}
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className="w-1 h-4 rounded-xs shrink-0"
                                  style={{ backgroundColor: th.primaryAccent }}
                                />
                                <span
                                  className="text-xs font-bold truncate"
                                  style={{
                                    color: th.primaryAccent,
                                    fontFamily: th.fontFamily,
                                  }}
                                >
                                  {th.name}
                                </span>
                              </div>
                              <span
                                className="text-2xs font-semibold shrink-0 px-1.5 py-0.5 rounded"
                                style={{
                                  backgroundColor: th.quoteBg,
                                  color: th.primaryAccent,
                                  fontFamily: th.fontFamily,
                                }}
                              >
                                {th.isSerif ? '衬线 Aa' : '黑体 Aa'}
                              </span>
                            </div>

                            <div className="space-y-0.5">
                              <div className="flex items-center justify-between gap-1 text-[11px] text-stone-500 dark:text-stone-400">
                                <span className="truncate">{th.styleHint}</span>
                                {isRecommended && (
                                  <span className="text-amber-700 dark:text-amber-400 font-medium shrink-0">
                                    推荐
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-stone-600 dark:text-stone-400 line-clamp-2 leading-snug">
                                {th.desc}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Font Family Override */}
                  <div className="space-y-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                    <div className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                      正文字体风格
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {WECHAT_FONT_OVERRIDES.map((fontOpt) => {
                        const isSelected = (settings.fontFamilyOverride || 'theme') === fontOpt.id;
                        return (
                          <button
                            key={fontOpt.id}
                            type="button"
                            onClick={() => updateSetting('fontFamilyOverride', fontOpt.id)}
                            className={`py-1.5 px-2.5 text-xs font-medium rounded-lg border transition-colors ${
                              isSelected
                                ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 font-bold'
                                : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400'
                            }`}
                          >
                            {fontOpt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Font Size (14px - 17px) */}
                  <div className="space-y-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-stone-600 dark:text-stone-400">正文字号</span>
                      <span className="font-mono font-bold">{settings.fontSize}</span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(['14px', '15px', '16px', '17px'] as const).map((sz) => (
                        <button
                          key={sz}
                          onClick={() => updateSetting('fontSize', sz)}
                          className={`py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                            settings.fontSize === sz
                              ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 font-bold'
                              : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Line Height */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-stone-600 dark:text-stone-400">正文行间距</span>
                      <span className="font-mono font-bold">{settings.lineHeight}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(['1.75', '1.9', '2.1'] as const).map((lh) => (
                        <button
                          key={lh}
                          onClick={() => updateSetting('lineHeight', lh)}
                          className={`py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                            settings.lineHeight === lh
                              ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 font-bold'
                              : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400'
                          }`}
                        >
                          {lh === '1.75' ? '1.75 紧凑' : lh === '1.9' ? '1.9 推荐' : '2.1 疏朗'}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {leftTab === 'params' && (
                <>
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-stone-700 dark:text-stone-300 block">
                      章节分割线样式
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {([
                        { id: 'hairline', label: '极细实线' },
                        { id: 'asterisk', label: '星号 * * *' },
                        { id: 'diamond', label: '菱形 ◆ ◆ ◆' },
                        { id: 'dots', label: '三点 · · ·' },
                        { id: 'wave', label: '波浪 〰' },
                        { id: 'none', label: '不加分割' },
                      ] as const).map((div) => (
                        <button
                          key={div.id}
                          onClick={() => updateSetting('dividerStyle', div.id)}
                          className={`py-2 text-xs font-medium rounded-lg border transition-colors ${
                            settings.dividerStyle === div.id
                              ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 font-bold'
                              : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400'
                          }`}
                        >
                          {div.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3 pt-2 border-t border-stone-100 dark:border-stone-800 text-xs">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="text-stone-700 dark:text-stone-300 flex items-center gap-1.5">
                        <span>段落首行缩进两字符 (2em)</span>
                        <span
                          className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
                            settings.indent
                              ? 'bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                              : 'bg-stone-100 dark:bg-stone-800 text-stone-500'
                          }`}
                        >
                          {settings.indent ? '已开启' : '未开启'}
                        </span>
                      </span>
                      <input
                        type="checkbox"
                        checked={Boolean(settings.indent)}
                        onChange={(e) => {
                          updateSetting('indent', e.target.checked);
                          if (previewScene !== 'article') setPreviewScene('article');
                        }}
                        className="rounded text-amber-600 focus:ring-amber-500 w-4 h-4 shrink-0"
                      />
                    </label>

                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="text-stone-700 dark:text-stone-300">正文两端对齐（关闭则为左对齐）</span>
                      <input
                        type="checkbox"
                        checked={settings.justify !== false}
                        onChange={(e) => {
                          updateSetting('justify', e.target.checked);
                          if (previewScene !== 'article') setPreviewScene('article');
                        }}
                        className="rounded text-amber-600 focus:ring-amber-500 w-4 h-4"
                      />
                    </label>

                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="text-stone-700 dark:text-stone-300">外链自动转为文末微信参考脚注</span>
                      <input
                        type="checkbox"
                        checked={settings.citeLinks !== false}
                        onChange={(e) => updateSetting('citeLinks', e.target.checked)}
                        className="rounded text-amber-600 focus:ring-amber-500 w-4 h-4"
                      />
                    </label>

                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="text-stone-700 dark:text-stone-300">在配图下方显示说明图注</span>
                      <input
                        type="checkbox"
                        checked={settings.showImageCaption !== false}
                        onChange={(e) => updateSetting('showImageCaption', e.target.checked)}
                        className="rounded text-amber-600 focus:ring-amber-500 w-4 h-4"
                      />
                    </label>

                    <label className="flex items-center justify-between cursor-pointer">
                      <span className="text-stone-700 dark:text-stone-300">在正文最前插入封面首图</span>
                      <input
                        type="checkbox"
                        checked={settings.showCoverInBody}
                        onChange={(e) => updateSetting('showCoverInBody', e.target.checked)}
                        className="rounded text-amber-600 focus:ring-amber-500 w-4 h-4"
                      />
                    </label>
                  </div>

                  <div className="space-y-3 pt-2 border-t border-stone-100 dark:border-stone-800">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                          署名作者（微信上限 16 字符 / 8 汉字）
                        </label>
                        <span
                          className={`text-2xs font-mono tabular-nums ${
                            (settings.authorName || '').trim().length > 16
                              ? 'text-rose-600 font-bold'
                              : 'text-stone-400'
                          }`}
                        >
                          {(settings.authorName || '').trim().length}/16
                        </span>
                      </div>
                      <input
                        type="text"
                        value={settings.authorName}
                        onChange={(e) => updateSetting('authorName', e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                        公众号账号名
                      </label>
                      <input
                        type="text"
                        value={settings.accountName}
                        onChange={(e) => updateSetting('accountName', e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                      />
                    </div>
                  </div>
                </>
              )}

              {leftTab === 'images' && (
                <div className="space-y-4">
                  {imgTabNotice && (
                    <div
                      className={`p-2.5 rounded-lg border text-xs ${
                        imgTabNotice.type === 'ok'
                          ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                          : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300'
                      }`}
                    >
                      {imgTabNotice.text}
                    </div>
                  )}

                  {/* Cover Upload Card */}
                  <div className="p-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-800/30 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-stone-900 dark:text-stone-100">
                        公众号封面图（推送草稿箱必填）
                      </span>
                      <input
                        ref={coverUploadRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) => void handleUploadLocalCover(e)}
                      />
                      <button
                        type="button"
                        disabled={isUploadingCover}
                        onClick={() => coverUploadRef.current?.click()}
                        className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-2xs font-semibold flex items-center gap-1 disabled:opacity-50"
                      >
                        {isUploadingCover ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Upload className="w-3 h-3" />
                        )}
                        <span>{coverImgUrl ? '更换本地封面' : '上传本地封面'}</span>
                      </button>
                    </div>
                    {coverImgUrl ? (
                      <CoverCropStudio
                        imageUrl={coverImgUrl}
                        title={draftTitle}
                        picCrop235_1={activeCoverCrops.picCrop235_1}
                        picCrop1_1={activeCoverCrops.picCrop1_1}
                        focusY={coverFocusY}
                        compact
                        onChange={(next) => {
                          updateProject((prev) => ({
                            ...prev,
                            wechatDraft: {
                              ...(prev.wechatDraft || {}),
                              coverFocusY: next.coverFocusY,
                              picCrop235_1: next.picCrop235_1,
                              picCrop1_1: next.picCrop1_1,
                              coverCropSourceUrl: next.coverCropSourceUrl,
                            },
                          }));
                        }}
                      />
                    ) : (
                      <p className="text-2xs text-stone-500">
                        尚未设置封面图：可直接点击右上角从本地上传，或前往模块 03 用 AI 生成。
                      </p>
                    )}
                  </div>

                  {/* Article Illustrations Upload & Placement */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-stone-900 dark:text-stone-100">
                        内文插图列表（{articleIllustrations.length} 张）
                      </span>
                      <input
                        ref={articleImgUploadRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        multiple
                        className="hidden"
                        onChange={(e) => void handleUploadLocalArticleImage(e)}
                      />
                      <button
                        type="button"
                        disabled={isUploadingArticleImg}
                        onClick={() => articleImgUploadRef.current?.click()}
                        className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 text-white text-2xs font-semibold flex items-center gap-1 disabled:opacity-50"
                      >
                        {isUploadingArticleImg ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Upload className="w-3 h-3" />
                        )}
                        <span>上传本地插图</span>
                      </button>
                    </div>

                    <div className="p-2.5 rounded-lg bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-800 text-2xs text-stone-500 leading-relaxed flex items-start gap-2">
                      <Info className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <span>
                        除了在下方按段落排布插图，你也可以切换到「内容编辑」标签，直接上传、粘贴或拖拽图片到任意文字位置（标准 Markdown <code className="font-mono text-amber-700">![图注](地址)</code> 同样完全支持相框与推送转存）。
                      </span>
                    </div>

                    {articleIllustrations.length === 0 ? (
                      <p className="text-xs text-stone-400 py-4 text-center">
                        暂无内文插图，可点击右上角「上传本地插图」或前往模块 03 生成。
                      </p>
                    ) : (
                      articleIllustrations.map((ill, idx) => (
                        <div
                          key={ill.id}
                          className="p-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/40 dark:bg-stone-800/30 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              {ill.generatedImageUrl && (
                                <img
                                  src={withBasePath(ill.generatedImageUrl)}
                                  alt={ill.sceneDescription}
                                  className="w-10 h-7 rounded object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                                />
                              )}
                              <span className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                                插图 {idx + 1} · {ill.placement}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveIllustration(ill.id)}
                              title="移除此插图"
                              className="p-1 rounded text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <select
                            value={ill.insertAfterBlock === undefined ? 'auto' : String(ill.insertAfterBlock)}
                            onChange={(e) => {
                              const v = e.target.value;
                              updateIllustrationPosition(ill.id, v === 'auto' ? undefined : Number(v));
                            }}
                            className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                          >
                            <option value="auto">智能均匀分配位置（默认）</option>
                            {blocks.map((b, bIdx) => (
                              <option key={bIdx} value={bIdx}>
                                第 {bIdx + 1} 段后：{b.text.slice(0, 18) || `[${b.type}]`}...
                              </option>
                            ))}
                          </select>
                        </div>
                      ))
                    )}

                    {hasBase64Image && (
                      <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 text-2xs text-amber-800 dark:text-amber-300 leading-relaxed">
                        提示：检测到部分图片为 Base64 格式，直接复制粘贴到微信后台可能被过滤。建议点击右上角「推送微信草稿箱」自动转存微信素材库，或重新上传为本地图片文件。
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Preview (6 cols when editing, 7 cols when styling): Multi-Scene Real WeChat Preview */}
        <div
          className={`${
            leftTab === 'edit' ? 'xl:col-span-6' : 'xl:col-span-7'
          } min-w-0 flex flex-col items-center justify-start gap-2.5 desk:min-h-0 desk:h-full desk:overflow-hidden`}
        >
          {/* 3-Scene Switcher */}
          <div className="flex flex-wrap items-center justify-center gap-1 p-1 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl shadow-2xs shrink-0 max-w-full">
            <button
              type="button"
              onClick={() => setPreviewScene('article')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                previewScene === 'article'
                  ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>文章正文页</span>
            </button>
            <button
              type="button"
              onClick={() => setPreviewScene('feed')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                previewScene === 'feed'
                  ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5" />
              <span>订阅号信息流 (2.35:1)</span>
            </button>
            <button
              type="button"
              onClick={() => setPreviewScene('share')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                previewScene === 'share'
                  ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100'
              }`}
            >
              <MessageSquareShare className="w-3.5 h-3.5" />
              <span>好友转发卡片 (1:1)</span>
            </button>
          </div>

          <div className="w-full max-w-[388px] h-[600px] desk:h-auto desk:flex-1 desk:min-h-0 desk:max-h-[640px] bg-stone-900 p-2.5 rounded-[40px] shadow-xl border-4 border-stone-800 flex flex-col">
            <div className="w-full flex-1 min-h-0 rounded-[32px] overflow-hidden bg-white text-stone-900 border border-stone-200 flex flex-col">
              <div className="bg-white/95 px-5 pt-2.5 pb-1 flex items-center justify-between text-2xs font-semibold text-stone-800 shrink-0">
                <span>09:41</span>
                <div className="w-16 h-3.5 bg-black rounded-full" />
                <span>5G</span>
              </div>

              <div className="bg-stone-50/95 px-4 py-1.5 border-b border-stone-200 flex items-center justify-between text-xs text-stone-800 shrink-0">
                <div className="flex items-center gap-1">
                  <ChevronLeft className="w-4 h-4" />
                  <span className="font-medium text-2xs">
                    {previewScene === 'feed' ? '订阅号消息' : previewScene === 'share' ? '微信聊天' : '微信'}
                  </span>
                </div>
                <div className="font-medium truncate max-w-[150px] text-xs">
                  {previewScene === 'feed'
                    ? '订阅号'
                    : previewScene === 'share'
                    ? '核心读者群'
                    : settings.accountName || '市井小说家'}
                </div>
                <MoreHorizontal className="w-4 h-4 text-stone-600" />
              </div>

              {previewScene === 'article' && (
                <div className="flex-1 min-h-0 overflow-y-auto bg-white">
                  <div dangerouslySetInnerHTML={{ __html: generatedHtml }} />

                  <div className="px-5 pt-3 pb-4 flex items-center justify-between text-2xs text-stone-400 border-t border-stone-100">
                    <span>阅读 10万+</span>
                    <div className="flex items-center gap-3">
                      <span className="flex items-center gap-1">
                        <ThumbsUp className="w-3 h-3" />
                        2384
                      </span>
                      <span className="flex items-center gap-1">
                        <Heart className="w-3 h-3" />
                        920
                      </span>
                      <Share2 className="w-3 h-3" />
                    </div>
                  </div>
                </div>
              )}

              {previewScene === 'feed' && (
                <div className="flex-1 min-h-0 overflow-y-auto bg-[#EDEDED] p-3 space-y-3">
                  <div className="text-center text-[10px] text-stone-400">晚上 20:30</div>
                  <div className="bg-white rounded-xl overflow-hidden shadow-xs border border-stone-200/80">
                    <div className="px-3 py-2 flex items-center justify-between border-b border-stone-100">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-6 h-6 rounded-full bg-amber-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                          {(settings.accountName || '公').slice(0, 1)}
                        </div>
                        <span className="text-xs font-semibold text-stone-800 truncate">
                          {settings.accountName || '市井小说家'}
                        </span>
                      </div>
                      <span className="text-[10px] text-stone-400">刚刚</span>
                    </div>
                    <div className="relative w-full aspect-[2.35/1] bg-stone-200 overflow-hidden">
                      {coverImgUrl ? (
                        <CroppedCoverPreview
                          imageUrl={coverImgUrl}
                          alt="2.35:1 头条封面"
                          cropStr={activeCoverCrops.picCrop235_1}
                          focusY={coverFocusY}
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs text-stone-400">
                          尚未设置封面图（可在左侧「封面插图」上传）
                        </div>
                      )}
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent px-3 pt-6 pb-2.5">
                        <h4 className="text-white text-sm font-semibold leading-snug line-clamp-2">
                          {draftTitle}
                        </h4>
                      </div>
                    </div>
                    <div className="px-3 py-2 text-[11px] text-stone-500 flex items-center justify-between">
                      <span>检验重点：标题是否两行内完整、主体未被遮挡</span>
                      <span className="font-mono text-stone-400">2.35:1</span>
                    </div>
                  </div>
                </div>
              )}

              {previewScene === 'share' && (
                <div className="flex-1 min-h-0 overflow-y-auto bg-[#EDEDED] p-3.5 space-y-4">
                  <div className="text-center text-[10px] text-stone-400">20:32</div>
                  <div className="flex items-start justify-end gap-2">
                    <div className="w-[248px] bg-white rounded-lg p-3 shadow-xs border border-stone-200/70 space-y-2">
                      <div className="text-[13px] font-semibold text-stone-900 leading-snug line-clamp-2">
                        {draftTitle}
                      </div>
                      <div className="flex items-start gap-2.5">
                        <p className="flex-1 text-[11px] text-stone-500 leading-relaxed line-clamp-3">
                          {previewDigest || '在发布体检或推送弹窗中填写 120 字摘要，提升好友点击欲望。'}
                        </p>
                        <div className="relative w-12 h-12 rounded bg-stone-200 overflow-hidden shrink-0">
                          {coverImgUrl ? (
                            <CroppedCoverPreview
                              imageUrl={coverImgUrl}
                              alt="1:1 转发缩略图"
                              cropStr={activeCoverCrops.picCrop1_1}
                              focusY={coverFocusY}
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[9px] text-stone-400">
                              1:1
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="pt-1.5 border-t border-stone-100 flex items-center gap-1.5 text-[10px] text-stone-400">
                        <span className="w-3.5 h-3.5 rounded-full bg-amber-600/90 text-white flex items-center justify-center text-[8px] font-bold">
                          {(settings.accountName || '公').slice(0, 1)}
                        </span>
                        <span className="truncate">{settings.accountName || '市井小说家'}</span>
                      </div>
                    </div>
                    <div className="w-8 h-8 rounded-md bg-emerald-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                      我
                    </div>
                  </div>
                  <p className="text-center text-[11px] text-stone-500 px-3">
                    转发卡片决定朋友圈与社群二次传播打开率：检查标题前 16 字与摘要钩子是否清晰。
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
