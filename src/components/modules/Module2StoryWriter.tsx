import React, { useState, useRef, useMemo, useEffect } from 'react';
import { useStory } from '../../context/StoryContext';
import { STYLE_MODES } from '../../data/defaultData';
import { StoryOutlineBeat } from '../../types/story';
import {
  Sparkles,
  Feather,
  Flame,
  Scissors,
  Coffee,
  ArrowRight,
  RotateCw,
  Upload,
  Check,
  Clock,
  FileText,
  ListOrdered,
  RefreshCw,
  Zap,
  AlertCircle,
  BookOpen,
  SplitSquareVertical,
  Wand2,
  Undo2,
  Redo2,
  ShieldAlert,
} from 'lucide-react';
import { scanWeChatSensitiveWords } from '../../utils/sensitiveWordScanner';
import {
  RichMarkdownToolbar,
  handleEditorImageFiles,
} from '../common/RichMarkdownToolbar';
import { syncPublishAuditAfterDraftChange } from '../../utils/publishAuditSync';
import { detectAiSmell } from '../../utils/aiSmellDetector';

type VoiceRegisterId = 'casual_chat' | 'plain_reportage' | 'sharp_honest' | 'calm_review';

const VOICE_REGISTER_OPTIONS: { id: VoiceRegisterId; label: string; tip: string }[] = [
  { id: 'casual_chat', label: '熟人聊天', tip: '大白话短句，像发微信长消息' },
  { id: 'plain_reportage', label: '克制白描', tip: '只写事实动作原话，零抒情' },
  { id: 'sharp_honest', label: '犀利直爽', tip: '一针见血带脾气，不打太极' },
  { id: 'calm_review', label: '冷静复盘', tip: '一线同行口吻，摆账讲实操' },
];

function getDefaultVoiceRegisterForMode(mode: string): VoiceRegisterId {
  if (mode === 'life_essay') return 'casual_chat';
  if (mode === 'practical_guide' || mode === 'finance' || mode === 'ai_tutorial') return 'calm_review';
  return 'plain_reportage';
}

interface GoldenOpeningOption {
  styleId: string;
  styleName: string;
  tip: string;
  text: string;
}

interface RhythmHookOption {
  positionHint: string;
  anchorSnippet: string;
  hookType: string;
  insertText: string;
}

interface HeadlineFormulaOption {
  formula: string;
  title: string;
  reason: string;
}

interface BoldHighlightOption {
  exactSentence: string;
  reason: string;
}

export const Module2StoryWriter: React.FC = () => {
  const { currentProject, updateProject, setActiveStep, apiConfig, persona } = useStory();

  const currentMode = currentProject.styleMode || 'urban_realism';
  const modeMeta = STYLE_MODES[currentMode];
  const selectedAngle = currentProject.adaptation.selectedAngle;
  const draft = currentProject.storyDraft;

  const [title, setTitle] = useState(draft.title || selectedAngle?.title || '未命名稿件');
  const [protagonist, setProtagonist] = useState(
    draft.protagonist || selectedAngle?.protagonist || ''
  );
  const [content, setContent] = useState(draft.content || '');
  const [customNotes, setCustomNotes] = useState('');

  const [leftTab, setLeftTab] = useState<'outline' | 'craft' | 'polish'>('outline');
  const [outline, setOutline] = useState<StoryOutlineBeat[]>(draft.outline || []);
  const [isGeneratingOutline, setIsGeneratingOutline] = useState(false);

  const [isWritingStory, setIsWritingStory] = useState(false);
  const [isDeAiRewriting, setIsDeAiRewriting] = useState(false);
  const [writeError, setWriteError] = useState<string | null>(null);
  const [deAiFeedback, setDeAiFeedback] = useState<string | null>(null);
  const [voiceRegister, setVoiceRegister] = useState<VoiceRegisterId>(() =>
    getDefaultVoiceRegisterForMode(currentMode)
  );

  useEffect(() => {
    setVoiceRegister(getDefaultVoiceRegisterForMode(currentMode));
  }, [currentMode]);

  const aiSmellReport = useMemo(() => detectAiSmell(content), [content]);

  // Sync local editor buffers whenever draft is replaced externally (e.g. DocumentImportModal, Module 4, or disk hydration)
  useEffect(() => {
    const nextTitle = draft.title || selectedAngle?.title || '未命名稿件';
    const nextProt = draft.protagonist || selectedAngle?.protagonist || '';
    const nextContent = draft.content || '';
    const nextOutline = draft.outline || [];
    setTitle((prev) => (prev !== nextTitle ? nextTitle : prev));
    setProtagonist((prev) => (prev !== nextProt ? nextProt : prev));
    setContent((prev) => (prev !== nextContent ? nextContent : prev));
    setOutline((prev) => (prev !== nextOutline ? nextOutline : prev));
  }, [currentProject.id, draft.title, draft.protagonist, draft.content, draft.outline, selectedAngle?.title, selectedAngle?.protagonist]);

  const originalUserMaterial = (currentProject.trendSource?.manualText || '').trim();
  const originalTrendSummary = (currentProject.trendSource?.selectedTrend?.summary || '').trim();

  const [selectedText, setSelectedText] = useState('');
  const [selectionRange, setSelectionRange] = useState<{ start: number; end: number } | null>(null);
  const [isPolishing, setIsPolishing] = useState(false);
  const [polishedResult, setPolishedResult] = useState<string | null>(null);
  const [polishMessage, setPolishMessage] = useState<string | null>(null);

  // Undo / Redo history stack for safe AI edits
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);

  const applyContentWithHistory = (nextContent: string, options?: { resetAudit?: boolean }) => {
    setUndoStack((prev) => [...prev.slice(-29), content]);
    setRedoStack([]);
    setContent(nextContent);
    syncDraft({ content: nextContent, resetAudit: options?.resetAudit });
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prevContent = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev.slice(-29), content]);
    setContent(prevContent);
    syncDraft({ content: prevContent });
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const nextContent = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev.slice(-29), content]);
    setContent(nextContent);
    syncDraft({ content: nextContent });
  };

  const sensitiveHits = useMemo(
    () => scanWeChatSensitiveWords(`${title}\n${content}`),
    [title, content]
  );

  // Researched WeChat Writing Craft Coach States
  const [coachLoading, setCoachLoading] = useState<string | null>(null);
  const [coachError, setCoachError] = useState<string | null>(null);
  const [openings, setOpenings] = useState<GoldenOpeningOption[]>([]);
  const [rhythmHooks, setRhythmHooks] = useState<RhythmHookOption[]>([]);
  const [formulaTitles, setFormulaTitles] = useState<HeadlineFormulaOption[]>([]);
  const [boldHighlights, setBoldHighlights] = useState<BoldHighlightOption[]>([]);

  const [showImportModal, setShowImportModal] = useState(false);
  const [importText, setImportText] = useState('');

  const editorRef = useRef<HTMLTextAreaElement>(null);

  const syncDraft = (next: {
    title?: string;
    protagonist?: string;
    outline?: StoryOutlineBeat[];
    content?: string;
    resetAudit?: boolean;
  }) => {
    updateProject((prev) => {
      const nextContent = next.content !== undefined ? next.content : prev.storyDraft.content || '';
      const nextTitle = next.title !== undefined ? next.title : prev.storyDraft.title || '';
      const nextProt = next.protagonist !== undefined ? next.protagonist : prev.storyDraft.protagonist || '';
      const nextOutline = next.outline !== undefined ? next.outline : prev.storyDraft.outline || [];
      const wordCount = nextContent.replace(/\s+/g, '').length;
      const readingTime = Math.max(1, Math.ceil(wordCount / 400));
      const nextPublishAudit = syncPublishAuditAfterDraftChange(prev, nextTitle, nextContent, {
        resetAudit: next.resetAudit,
      });

      return {
        ...prev,
        title: next.title !== undefined && nextTitle.trim() ? nextTitle : prev.title,
        storyDraft: {
          ...prev.storyDraft,
          title: nextTitle,
          protagonist: nextProt,
          outline: nextOutline,
          content: nextContent,
          wordCount,
          readingTimeMinutes: readingTime,
        },
        publishAudit: nextPublishAudit,
      };
    });
  };

  // Real-time mobile breathability metrics (Researched WeChat writing method)
  const breathabilityStats = useMemo(() => {
    const paragraphs = content
      .split(/\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
    const nonCodeParagraphs = paragraphs.filter((p) => !p.startsWith('```') && !p.startsWith('#'));
    const longParagraphs = nonCodeParagraphs.filter((p) => p.length > 95);
    const firstParaLen = nonCodeParagraphs[0]?.length || 0;
    const subheadingCount = paragraphs.filter((p) => /^#{1,3}\s+/.test(p)).length;
    const boldCount = (content.match(/\*\*[^*]+\*\*/g) || []).length;

    return {
      totalParagraphs: nonCodeParagraphs.length,
      longParagraphCount: longParagraphs.length,
      firstParaLen,
      subheadingCount,
      boldCount,
    };
  }, [content]);

  // One-click local mobile short-paragraph splitter ("单段不过三行")
  const handleAutoSplitLongParagraphs = () => {
    if (!content.trim()) return;
    const lines = content.split('\n');
    let inCode = false;
    const rebuilt: string[] = [];

    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('```')) {
        inCode = !inCode;
        rebuilt.push(line);
        continue;
      }
      if (inCode || !trimmed || trimmed.startsWith('#') || trimmed.startsWith('>') || trimmed.length <= 95) {
        rebuilt.push(line);
        continue;
      }

      // Split into crisp 2-3 line mobile chunks at Chinese sentence boundaries
      const sentences = trimmed.match(/[^。！？!?]+[。！？!?]?["”]?/g) || [trimmed];
      let chunk = '';
      for (const sent of sentences) {
        if (chunk.length + sent.length > 88 && chunk.length > 0) {
          rebuilt.push(chunk.trim());
          rebuilt.push('');
          chunk = sent;
        } else {
          chunk += sent;
        }
      }
      if (chunk.trim()) {
        rebuilt.push(chunk.trim());
      }
    }

    const formatted = rebuilt.join('\n').replace(/\n{3,}/g, '\n\n');
    applyContentWithHistory(formatted);
    setPolishMessage('已自动按手机端「单段不超过3行」标准完成智能分段！');
    setTimeout(() => setPolishMessage(null), 3000);
  };

  const handleSelectText = () => {
    if (editorRef.current) {
      const start = editorRef.current.selectionStart;
      const end = editorRef.current.selectionEnd;
      if (start !== end) {
        const text = editorRef.current.value.substring(start, end);
        if (text.trim().length > 5) {
          setSelectedText(text);
          setSelectionRange({ start, end });
          setPolishedResult(null);
          setLeftTab('polish');
        }
      }
    }
  };

  const handleGenerateOutline = async () => {
    const anglePayload = selectedAngle || {
      title,
      protagonist,
      angleType: modeMeta.shortLabel,
      threeActBeats: {
        setup: '开篇切入',
        confrontation: '核心展开',
        resolution: '收尾余韵',
      },
    };
    setIsGeneratingOutline(true);
    setWriteError(null);
    try {
      const res = await fetch('/api/generate-outline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          selectedAngle: anglePayload,
          userMaterial: originalUserMaterial || undefined,
          trendSummary: originalTrendSummary || undefined,
          styleMode: currentMode,
          persona,
          apiConfig,
        }),
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.outline)) {
        setOutline(data.outline);
        syncDraft({ outline: data.outline });
      } else {
        setWriteError(data.error || '细纲生成失败');
      }
    } catch {
      setWriteError('请求异常，请检查接口配置');
    } finally {
      setIsGeneratingOutline(false);
    }
  };

  const handleWriteStory = async () => {
    setIsWritingStory(true);
    setWriteError(null);
    const previousContent = content;
    const payload = {
      title,
      protagonist,
      angleType: selectedAngle?.angleType,
      prototypeConnection: selectedAngle?.prototypeConnection,
      coreAtmosphere: selectedAngle?.coreAtmosphere,
      beats: selectedAngle?.threeActBeats,
      outline,
      userMaterial: originalUserMaterial || undefined,
      trendSummary: originalTrendSummary || undefined,
      customNotes,
      styleMode: currentMode,
      voiceRegister,
      persona,
      apiConfig,
    };

    try {
      const res = await fetch('/api/write-story-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.ok && res.body && res.headers.get('content-type')?.includes('text/event-stream')) {
        setUndoStack((prev) => [...prev.slice(-29), previousContent]);
        setRedoStack([]);
        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let accumulated = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split('\n\n');
          buffer = parts.pop() || '';
          for (const part of parts) {
            const line = part.trim();
            if (!line.startsWith('data:')) continue;
            try {
              const evt = JSON.parse(line.slice(5).trim());
              if (evt.error) {
                throw new Error(evt.error);
              }
              if (evt.delta) {
                accumulated += evt.delta;
                setContent(accumulated);
              }
            } catch (e: any) {
              if (e?.message && !e.message.includes('JSON')) {
                throw e;
              }
            }
          }
        }

        if (accumulated.trim()) {
          syncDraft({ content: accumulated, resetAudit: true });
        } else {
          setContent(previousContent);
          setWriteError('流式成稿未返回内容，请重试');
        }
        return;
      }

      // Fallback to standard JSON endpoint
      const fallbackRes = await fetch('/api/write-story', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await fallbackRes.json();
      if (data.success && data.content) {
        applyContentWithHistory(data.content, { resetAudit: true });
      } else {
        setWriteError(data.error || '成稿生成失败，请稍后重试');
      }
    } catch (err: any) {
      setWriteError(err?.message || '网络连接异常');
    } finally {
      setIsWritingStory(false);
    }
  };

  const handleDeAiRewrite = async () => {
    if (!content.trim()) {
      setWriteError('当前正文为空，请先输入或生成文章内容');
      return;
    }
    setIsDeAiRewriting(true);
    setWriteError(null);
    setDeAiFeedback(null);
    try {
      const res = await fetch('/api/deai-rewrite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          content,
          userMaterial: originalUserMaterial || undefined,
          styleMode: currentMode,
          voiceRegister,
          persona,
          apiConfig,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success && data.content) {
        applyContentWithHistory(data.content);
        const beforeScore = typeof data.aiSmellBefore === 'number' ? data.aiSmellBefore : null;
        const afterScore = typeof data.aiSmellAfter === 'number' ? data.aiSmellAfter : null;
        const msg =
          beforeScore !== null && afterScore !== null
            ? `已完成人话改写（AI味指数 ${beforeScore} → ${afterScore}），不满意可点右上角「撤销」恢复原稿。`
            : '已完成全文去AI味改写，不满意可点右上角「撤销」一键恢复原稿。';
        setDeAiFeedback(msg);
        setPolishMessage(msg);
        setTimeout(() => setPolishMessage(null), 5000);
      } else {
        setWriteError(data.error || '全文去AI味失败，请稍后重试');
      }
    } catch (err: any) {
      setWriteError(err?.message || '网络连接异常，请稍后重试');
    } finally {
      setIsDeAiRewriting(false);
    }
  };

  const handlePolishAction = async (action: string) => {
    if (!selectedText) {
      setPolishMessage('请先在右侧正文框中用鼠标划选一段文字');
      return;
    }
    setIsPolishing(true);
    setPolishMessage(null);
    try {
      const res = await fetch('/api/polish-paragraph', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          selectedText,
          action,
          storyContext: content.slice(0, 500),
          styleMode: currentMode,
          voiceRegister,
          persona,
          apiConfig,
        }),
      });
      const data = await res.json();
      if (data.success && data.polishedText) {
        setPolishedResult(data.polishedText);
      } else {
        setPolishMessage(data.error || '打磨失败，请重试');
      }
    } catch {
      setPolishMessage('请求超时');
    } finally {
      setIsPolishing(false);
    }
  };

  const handleApplyPolishedText = () => {
    if (!polishedResult || !selectedText) return;
    let newContent: string;
    if (
      selectionRange &&
      content.slice(selectionRange.start, selectionRange.end) === selectedText
    ) {
      newContent =
        content.slice(0, selectionRange.start) +
        polishedResult +
        content.slice(selectionRange.end);
    } else {
      newContent = content.replace(selectedText, polishedResult);
    }
    applyContentWithHistory(newContent);
    setSelectedText('');
    setSelectionRange(null);
    setPolishedResult(null);
    setPolishMessage('已精准替换进正文！（支持顶部一键撤销）');
    setTimeout(() => setPolishMessage(null), 3000);
  };

  const handleRunCoach = async (
    action: 'golden_opening' | 'rhythm_hooks' | 'headline_formulas' | 'bold_highlights'
  ) => {
    setCoachLoading(action);
    setCoachError(null);
    try {
      const res = await fetch('/api/writing-coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          title,
          content,
          styleMode: currentMode,
          apiConfig,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        setCoachError(data.error || '分析生成失败，请重试');
        return;
      }
      if (action === 'golden_opening') setOpenings(data.result || []);
      if (action === 'rhythm_hooks') setRhythmHooks(data.result || []);
      if (action === 'headline_formulas') setFormulaTitles(data.result || []);
      if (action === 'bold_highlights') setBoldHighlights(data.result || []);
    } catch {
      setCoachError('请求失败，请检查模型引擎连接');
    } finally {
      setCoachLoading(null);
    }
  };

  const handleReplaceOpening = (openingText: string) => {
    const blocks = content.split(/\n\n+/);
    if (blocks.length > 1) {
      blocks[0] = openingText.trim();
      const updated = blocks.join('\n\n');
      applyContentWithHistory(updated);
    } else {
      const updated = `${openingText.trim()}\n\n${content}`;
      applyContentWithHistory(updated);
    }
  };

  const handleInsertHook = (hook: RhythmHookOption) => {
    if (!hook.anchorSnippet || !content.includes(hook.anchorSnippet)) {
      const updated = `${content}\n\n${hook.insertText}`;
      applyContentWithHistory(updated);
      return;
    }
    const idx = content.indexOf(hook.anchorSnippet) + hook.anchorSnippet.length;
    const before = content.slice(0, idx);
    const after = content.slice(idx);
    const updated = `${before}\n\n${hook.insertText}\n\n${after.replace(/^\s+/, '')}`;
    applyContentWithHistory(updated);
  };

  const handleApplyBoldSentence = (sentence: string) => {
    const clean = sentence.replace(/\*\*/g, '').trim();
    if (!clean || !content.includes(clean) || content.includes(`**${clean}**`)) return;
    const updated = content.replace(clean, `**${clean}**`);
    applyContentWithHistory(updated);
  };

  const handleConfirmImport = () => {
    if (!importText.trim()) return;
    const trimmed = importText.trim();
    applyContentWithHistory(trimmed, { resetAudit: true });
    setShowImportModal(false);
    setImportText('');
  };

  const handleUpdateOutlineBeat = (idx: number, field: keyof StoryOutlineBeat, value: string) => {
    const updated = outline.map((b, i) => (i === idx ? { ...b, [field]: value } : b));
    setOutline(updated);
    syncDraft({ outline: updated });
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
    await handleEditorImageFiles(files, editorRef, content, applyContentWithHistory, 'story');
  };

  const handleEditorDrop = async (e: React.DragEvent<HTMLTextAreaElement>) => {
    const files = e.dataTransfer?.files;
    if (!files || files.length === 0) return;
    const hasImg = Array.from(files).some((f) => f.type.startsWith('image/'));
    if (!hasImg) return;
    e.preventDefault();
    await handleEditorImageFiles(files, editorRef, content, applyContentWithHistory, 'story');
  };

  const actionIcons = [Coffee, Flame, Scissors, Feather];

  return (
    <div className="flex flex-col gap-3 desk:h-full min-h-0">
      {/* Compact Top Editing Header */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 px-3 sm:px-4 py-2.5 rounded-xl shadow-2xs flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-2.5 flex-1 min-w-0 w-full sm:w-auto">
          <div className="relative flex-1 min-w-0">
            <input
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                syncDraft({ title: e.target.value });
              }}
              placeholder="输入文章标题（微信官方上限 64 字，32 字内手机不折叠）..."
              className="w-full pl-3 pr-14 py-1.5 text-sm font-editorial-serif font-bold bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
            <span
              title="微信公众号官方标题上限 64 字，推荐控制在 32 字以内避免信息流折叠"
              className={`absolute right-2.5 top-1/2 -translate-y-1/2 text-2xs font-mono tabular-nums ${
                title.trim().length > 64
                  ? 'text-rose-600 font-bold'
                  : title.trim().length > 32
                  ? 'text-amber-600 font-semibold'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {title.trim().length}/64
            </span>
          </div>
          <input
            type="text"
            value={protagonist}
            onChange={(e) => {
              setProtagonist(e.target.value);
              syncDraft({ protagonist: e.target.value });
            }}
            placeholder={currentMode === 'ai_tutorial' ? '目标读者与场景' : '主角人设与处境'}
            className="hidden md:block w-56 px-2.5 py-1.5 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setShowImportModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-stone-200 dark:border-stone-700 hover:border-stone-400 bg-white dark:bg-stone-800 text-stone-700 dark:text-stone-300 rounded-lg transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>导入草稿</span>
          </button>

          <button
            onClick={() => setActiveStep(3)}
            disabled={content.trim().length < 50}
            className="px-4 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-2xs transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <span>进入封面插图</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Split-Pane Workspace */}
      <div className="desk:flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left Pane (5 cols): Tabbed Outline / WeChat Craft Coach / Selection Polisher */}
        <div className="xl:col-span-5 min-w-0 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl shadow-2xs flex flex-col desk:min-h-0 desk:overflow-hidden">
          {/* Sub-tabs */}
          <div className="flex items-center border-b border-stone-100 dark:border-stone-800 px-3 pt-2.5 gap-1 shrink-0 overflow-x-auto">
            <button
              onClick={() => setLeftTab('outline')}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                leftTab === 'outline'
                  ? 'border-amber-600 text-amber-800 dark:text-amber-300'
                  : 'border-transparent text-stone-500 hover:text-stone-800'
              }`}
            >
              <ListOrdered className="w-3.5 h-3.5" />
              <span>细纲与起稿</span>
            </button>

            <button
              onClick={() => setLeftTab('craft')}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                leftTab === 'craft'
                  ? 'border-amber-600 text-amber-800 dark:text-amber-300'
                  : 'border-transparent text-stone-500 hover:text-stone-800'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>公众号习作技法</span>
            </button>

            <button
              onClick={() => setLeftTab('polish')}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                leftTab === 'polish'
                  ? 'border-amber-600 text-amber-800 dark:text-amber-300'
                  : 'border-transparent text-stone-500 hover:text-stone-800'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              <span>划词精修</span>
              {selectedText && <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />}
            </button>
          </div>

          {/* Tab Content */}
          <div className="max-h-[460px] desk:max-h-none desk:flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
            {leftTab === 'outline' && (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                    {currentMode === 'ai_tutorial' ? '四段式实操细纲' : '四幕结构细纲'}
                  </span>
                  <button
                    onClick={handleGenerateOutline}
                    disabled={isGeneratingOutline}
                    className="text-2xs font-semibold text-amber-700 dark:text-amber-400 hover:underline flex items-center gap-1 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${isGeneratingOutline ? 'animate-spin' : ''}`} />
                    <span>{outline.length > 0 ? '重新规划' : '生成细纲'}</span>
                  </button>
                </div>

                {outline.length > 0 ? (
                  <div className="space-y-2">
                    {outline.map((beat, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-lg border border-stone-100 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-800/40 text-xs space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <input
                            type="text"
                            value={beat.title}
                            onChange={(e) => handleUpdateOutlineBeat(idx, 'title', e.target.value)}
                            className="flex-1 bg-transparent font-bold text-stone-900 dark:text-stone-100 font-editorial-serif focus:outline-none focus:bg-white dark:focus:bg-stone-900 rounded px-1"
                          />
                          <input
                            type="text"
                            value={beat.targetWordCount}
                            onChange={(e) => handleUpdateOutlineBeat(idx, 'targetWordCount', e.target.value)}
                            className="w-16 text-right bg-transparent text-2xs text-stone-400 font-mono shrink-0 focus:outline-none focus:bg-white dark:focus:bg-stone-900 rounded px-1"
                          />
                        </div>
                        <textarea
                          rows={2}
                          value={beat.action}
                          onChange={(e) => handleUpdateOutlineBeat(idx, 'action', e.target.value)}
                          className="w-full bg-transparent text-stone-600 dark:text-stone-400 leading-relaxed text-2xs resize-none focus:outline-none focus:bg-white dark:focus:bg-stone-900 rounded px-1"
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-6 px-4 bg-stone-50 dark:bg-stone-800/30 rounded-lg border border-dashed border-stone-200 dark:border-stone-700 space-y-2">
                    <p className="text-xs text-stone-500">先梳理四幕细纲再起稿，人物动作与节奏更稳。</p>
                    <button
                      onClick={handleGenerateOutline}
                      disabled={isGeneratingOutline}
                      className="px-3 py-1.5 text-xs font-medium bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                      <span>{isGeneratingOutline ? '梳理中...' : '一键生成四步细纲'}</span>
                    </button>
                  </div>
                )}

                <div className="p-3.5 bg-stone-900 dark:bg-stone-800 text-white rounded-xl space-y-2.5 mt-2">
                  <div className="flex items-center justify-between text-xs font-bold text-amber-400">
                    <span className="flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5" />
                      <span>【{modeMeta.shortLabel}】全篇起稿</span>
                    </span>
                    <span className="text-2xs text-stone-400 font-normal">原声保真 · 去AI味</span>
                  </div>
                  {originalUserMaterial.length >= 20 && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-emerald-950/60 border border-emerald-700/50 text-[11px] text-emerald-200 leading-snug">
                      已锚定你的 {originalUserMaterial.length} 字原稿素材：将直接沿用你的人称、原句细节与口吻往下写，不再另起炉灶瞎编。
                    </div>
                  )}
                  {persona.enabled && (persona.styleSamples?.filter((s) => s.excerpt.trim().length >= 20).length || 0) > 0 && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-amber-950/50 border border-amber-700/50 text-[11px] text-amber-200 leading-snug">
                      已挂载 {persona.styleSamples?.filter((s) => s.excerpt.trim().length >= 20).length} 段个人范文 DNA：起稿、洗稿与划词精修将自动贴合你的真实语感。
                    </div>
                  )}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-stone-400">
                      <span>行文口吻（决定像谁在说话）</span>
                      <span className="text-stone-300">
                        {VOICE_REGISTER_OPTIONS.find((v) => v.id === voiceRegister)?.tip}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {VOICE_REGISTER_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setVoiceRegister(opt.id)}
                          title={opt.tip}
                          className={`py-1 px-1.5 rounded-md text-[11px] font-medium transition-colors ${
                            voiceRegister === opt.id
                              ? 'bg-amber-600 text-white'
                              : 'bg-stone-800 hover:bg-stone-700 text-stone-300 border border-stone-700'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="text"
                    placeholder="特别要求（如：用第一人称大白话 / 少用小标题 / 保留具体对话）"
                    value={customNotes}
                    onChange={(e) => setCustomNotes(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs bg-stone-800 dark:bg-stone-900 border border-stone-700 rounded-lg text-white placeholder:text-stone-500 focus:outline-none"
                  />
                  {content.trim().length >= 50 && (
                    <div
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                        aiSmellReport.grade === 'heavy'
                          ? 'bg-rose-950/60 border-rose-700/60 text-rose-200'
                          : aiSmellReport.grade === 'mild'
                          ? 'bg-amber-950/50 border-amber-700/50 text-amber-200'
                          : 'bg-emerald-950/40 border-emerald-800/50 text-emerald-200'
                      }`}
                    >
                      <span>
                        AI味体检：<strong className="font-mono">{aiSmellReport.score}</strong>/100
                        {aiSmellReport.issues.length > 0
                          ? `（扫出 ${aiSmellReport.issues.length} 处AI腔，洗稿将定点清除）`
                          : '（读感较自然）'}
                      </span>
                      {aiSmellReport.issues.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setLeftTab('craft')}
                          className="underline shrink-0 text-amber-300 hover:text-amber-200"
                        >
                          查看病句
                        </button>
                      )}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      onClick={handleWriteStory}
                      disabled={isWritingStory || isDeAiRewriting}
                      className="w-full py-2 px-3 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                    >
                      <RotateCw className={`w-3.5 h-3.5 ${isWritingStory ? 'animate-spin' : ''}`} />
                      <span>{isWritingStory ? '正在创作正文...' : '生成完整正文初稿'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDeAiRewrite}
                      disabled={isDeAiRewriting || isWritingStory || content.trim().length < 50}
                      title="按AI味体检清单逐句拆掉翻译腔、不是…而是…、伪文艺词与说教结尾（可随时撤销）"
                      className="w-full py-2 px-3 bg-stone-700 hover:bg-stone-600 text-stone-100 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40"
                    >
                      <Wand2 className={`w-3.5 h-3.5 text-amber-300 ${isDeAiRewriting ? 'animate-spin' : ''}`} />
                      <span>{isDeAiRewriting ? '正在定点洗稿...' : '一键洗成人话'}</span>
                    </button>
                  </div>
                  {deAiFeedback && (
                    <p className="text-2xs text-emerald-300 flex items-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{deAiFeedback}</span>
                    </p>
                  )}
                  {writeError && (
                    <p className="text-2xs text-rose-300 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{writeError}</span>
                    </p>
                  )}
                </div>
              </>
            )}

            {leftTab === 'craft' && (
              <div className="space-y-3">
                {/* Local Instant Breathability & Hook Check */}
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-stone-900 dark:text-stone-100">
                      手机端阅读呼吸感诊断
                    </span>
                    <button
                      onClick={handleAutoSplitLongParagraphs}
                      disabled={breathabilityStats.longParagraphCount === 0}
                      className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-500 text-white text-2xs font-semibold flex items-center gap-1 disabled:opacity-40"
                    >
                      <SplitSquareVertical className="w-3 h-3" />
                      <span>一键拆分长段</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-2xs text-stone-600 dark:text-stone-400">
                    <div>
                      开篇首段：<span className="font-mono font-bold text-stone-900 dark:text-stone-100">{breathabilityStats.firstParaLen}</span> 字
                      {breathabilityStats.firstParaLen > 90 ? '（建议精简至3行内）' : '（节奏合适）'}
                    </div>
                    <div>
                      超3行长段：<span className={`font-mono font-bold ${breathabilityStats.longParagraphCount > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-600'}`}>{breathabilityStats.longParagraphCount}</span> 处
                    </div>
                    <div>
                      小标题路标：<span className="font-mono font-bold">{breathabilityStats.subheadingCount}</span> 个
                    </div>
                    <div>
                      扫读加粗金句：<span className="font-mono font-bold">{breathabilityStats.boldCount}</span> 处
                    </div>
                  </div>
                </div>

                {/* Live AI-Smell Diagnostic Card */}
                <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                      <span>AI 味实时体检</span>
                      <span
                        className={`font-mono text-2xs px-1.5 py-0.5 rounded ${
                          aiSmellReport.grade === 'heavy'
                            ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            : aiSmellReport.grade === 'mild'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        }`}
                      >
                        {aiSmellReport.score}/100
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleDeAiRewrite}
                      disabled={isDeAiRewriting || isWritingStory || content.trim().length < 50}
                      className="px-2.5 py-1 rounded-md bg-stone-900 dark:bg-amber-600 hover:bg-stone-800 dark:hover:bg-amber-500 text-white text-2xs font-semibold flex items-center gap-1 disabled:opacity-40"
                    >
                      <Wand2 className={`w-3 h-3 ${isDeAiRewriting ? 'animate-spin' : ''}`} />
                      <span>{isDeAiRewriting ? '洗稿中...' : '定点洗成人话'}</span>
                    </button>
                  </div>
                  <p className="text-2xs text-stone-600 dark:text-stone-400">{aiSmellReport.summary}</p>
                  {aiSmellReport.issues.length > 0 && (
                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                      {aiSmellReport.issues.slice(0, 8).map((iss, i) => (
                        <div
                          key={`${iss.category}-${i}`}
                          className="p-2 rounded-lg bg-white dark:bg-stone-900 border border-stone-200/80 dark:border-stone-700/80 text-2xs space-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-rose-700 dark:text-rose-400">
                              {iss.categoryLabel}
                            </span>
                            <span className="font-mono text-stone-500 truncate max-w-[140px]">
                              {iss.matched}
                            </span>
                          </div>
                          <p className="text-stone-700 dark:text-stone-300 line-clamp-1">{iss.snippet}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 4 Researched AI Writing Method Triggers */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => handleRunCoach('golden_opening')}
                    disabled={!!coachLoading}
                    className="p-2.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:border-amber-500 text-left transition-colors bg-white dark:bg-stone-900 disabled:opacity-50"
                  >
                    <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1">
                      <Wand2 className="w-3.5 h-3.5 text-amber-600" />
                      <span>黄金前三行 (4流派)</span>
                    </div>
                    <p className="text-2xs text-stone-400 mt-0.5">倒叙 / 对话 / 反认知 / 困境</p>
                  </button>

                  <button
                    onClick={() => handleRunCoach('rhythm_hooks')}
                    disabled={!!coachLoading}
                    className="p-2.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:border-amber-500 text-left transition-colors bg-white dark:bg-stone-900 disabled:opacity-50"
                  >
                    <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                      <span>情绪过山车路标</span>
                    </div>
                    <p className="text-2xs text-stone-400 mt-0.5">每400字埋入悬念钩子</p>
                  </button>

                  <button
                    onClick={() => handleRunCoach('headline_formulas')}
                    disabled={!!coachLoading}
                    className="p-2.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:border-amber-500 text-left transition-colors bg-white dark:bg-stone-900 disabled:opacity-50"
                  >
                    <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1">
                      <BookOpen className="w-3.5 h-3.5 text-amber-600" />
                      <span>5大爆款公式标题</span>
                    </div>
                    <p className="text-2xs text-stone-400 mt-0.5">克制高点击公式拆解</p>
                  </button>

                  <button
                    onClick={() => handleRunCoach('bold_highlights')}
                    disabled={!!coachLoading}
                    className="p-2.5 rounded-lg border border-stone-200 dark:border-stone-700 hover:border-amber-500 text-left transition-colors bg-white dark:bg-stone-900 disabled:opacity-50"
                  >
                    <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1">
                      <Zap className="w-3.5 h-3.5 text-amber-600" />
                      <span>提炼扫读高光金句</span>
                    </div>
                    <p className="text-2xs text-stone-400 mt-0.5">一键 **加粗** 核心句子</p>
                  </button>
                </div>

                {coachLoading && (
                  <div className="text-xs text-amber-700 dark:text-amber-400 flex items-center gap-2 py-2">
                    <RotateCw className="w-3.5 h-3.5 animate-spin" />
                    <span>正在分析正文结构并生成公众号习作建议...</span>
                  </div>
                )}

                {coachError && (
                  <p className="text-xs text-rose-600 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{coachError}</span>
                  </p>
                )}

                {/* Results: Golden Openings */}
                {openings.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="text-2xs font-bold text-stone-500 uppercase">黄金前三行备选开头</div>
                    {openings.map((op, i) => (
                      <div key={i} className="p-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-800/40 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-amber-800 dark:text-amber-300">{op.styleName}</span>
                          <button
                            onClick={() => handleReplaceOpening(op.text)}
                            className="px-2 py-0.5 bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 rounded text-2xs font-semibold"
                          >
                            替换第一段
                          </button>
                        </div>
                        <p className="text-2xs text-stone-400">{op.tip}</p>
                        <p className="text-stone-800 dark:text-stone-200 font-editorial-serif leading-relaxed whitespace-pre-wrap">
                          {op.text}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Results: Rhythm Hooks */}
                {rhythmHooks.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="text-2xs font-bold text-stone-500 uppercase">中段情绪钩子与路标</div>
                    {rhythmHooks.map((hk, i) => (
                      <div key={i} className="p-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-800/40 space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-stone-900 dark:text-stone-100">{hk.hookType}</span>
                          <button
                            onClick={() => handleInsertHook(hk)}
                            className="px-2 py-0.5 bg-amber-600 text-white rounded text-2xs font-semibold"
                          >
                            插入正文
                          </button>
                        </div>
                        <div className="text-2xs text-stone-400">{hk.positionHint}</div>
                        <p className="text-stone-800 dark:text-stone-200 font-editorial-serif">{hk.insertText}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Results: Formula Titles */}
                {formulaTitles.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="text-2xs font-bold text-stone-500 uppercase">5大爆款公式标题</div>
                    {formulaTitles.map((ft, i) => (
                      <div key={i} className="p-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-800/40 space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-2xs text-amber-700 dark:text-amber-400 font-medium">{ft.formula}</span>
                          <button
                            onClick={() => {
                              setTitle(ft.title);
                              syncDraft({ title: ft.title });
                            }}
                            className="px-2 py-0.5 bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 rounded text-2xs font-semibold shrink-0"
                          >
                            应用标题
                          </button>
                        </div>
                        <p className="font-bold text-stone-900 dark:text-stone-100 font-editorial-serif">{ft.title}</p>
                        <p className="text-2xs text-stone-400">{ft.reason}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Results: Bold Highlights */}
                {boldHighlights.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="text-2xs font-bold text-stone-500 uppercase">扫读金句加粗建议</div>
                    {boldHighlights.map((bh, i) => (
                      <div key={i} className="p-2.5 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-800/40 space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-2xs text-stone-400">{bh.reason}</span>
                          <button
                            onClick={() => handleApplyBoldSentence(bh.exactSentence)}
                            className="px-2 py-0.5 bg-amber-600 text-white rounded text-2xs font-semibold shrink-0"
                          >
                            一键加粗
                          </button>
                        </div>
                        <p className="font-semibold text-stone-900 dark:text-stone-100 font-editorial-serif">
                          “{bh.exactSentence}”
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {leftTab === 'polish' && (
              <div className="space-y-3">
                <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                  划词精修工作台（{modeMeta.shortLabel}专属）
                </div>
                {selectedText ? (
                  <div className="space-y-3">
                    <div className="p-3 bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg text-xs font-editorial-serif italic text-stone-700 dark:text-stone-300 leading-relaxed max-h-28 overflow-y-auto">
                      “{selectedText}”
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      {modeMeta.polishActions.map((act, idx) => {
                        const Icon = actionIcons[idx % actionIcons.length];
                        return (
                          <button
                            key={act.id}
                            onClick={() => handlePolishAction(act.id)}
                            disabled={isPolishing}
                            className={`px-3 py-2 text-xs rounded-lg transition-colors flex items-center gap-2 ${
                              act.primary
                                ? 'bg-amber-600 hover:bg-amber-700 text-white font-semibold'
                                : 'bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 hover:border-amber-500 text-stone-800 dark:text-stone-200 font-medium'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{act.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {isPolishing && (
                      <div className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-300">
                        <RotateCw className="w-3.5 h-3.5 animate-spin" />
                        <span>正在重构与去AI味润色...</span>
                      </div>
                    )}

                    {polishedResult && (
                      <div className="p-3 bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-300 dark:border-emerald-800 rounded-lg space-y-2">
                        <div className="flex items-center justify-between text-2xs font-semibold text-emerald-700 dark:text-emerald-400">
                          <span>润色建议：</span>
                          <button
                            onClick={handleApplyPolishedText}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-2xs font-medium flex items-center gap-1"
                          >
                            <Check className="w-3 h-3" />
                            <span>一键替换</span>
                          </button>
                        </div>
                        <p className="text-xs text-stone-800 dark:text-stone-200 font-editorial-serif leading-relaxed whitespace-pre-wrap">
                          {polishedResult}
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-stone-500 leading-relaxed py-4">
                    在右侧正文编辑区用鼠标划选任意一段文字（大于5字），即可自动触发【{modeMeta.shortLabel}】专属改写与去AI味精修。
                  </p>
                )}

                {polishMessage && (
                  <p className="text-2xs text-amber-700 dark:text-amber-400">{polishMessage}</p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Pane (7 cols): Full-Height Distraction-Free Editor */}
        <div className="xl:col-span-7 min-w-0 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl shadow-2xs flex flex-col desk:min-h-0 desk:overflow-hidden">
          <div className="px-4 py-2.5 border-b border-stone-100 dark:border-stone-800 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <div className="flex items-center gap-2.5 text-stone-600 dark:text-stone-400 flex-wrap">
              <span className="flex items-center gap-1 font-medium">
                <FileText className="w-3.5 h-3.5 text-amber-600" />
                <span className="font-mono tabular-nums font-bold text-stone-900 dark:text-stone-100">
                  {content.trim().length}
                </span>
                <span>字</span>
              </span>
              <span>·</span>
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                <span>约 {Math.max(1, Math.ceil(content.trim().length / 400))} 分钟</span>
              </span>
              <span>·</span>
              <button
                type="button"
                onClick={() => setLeftTab('craft')}
                title="真实公众号打开后前 3 行决定完读率，建议首段 ≤ 85 字"
                className={`font-mono tabular-nums hover:underline ${
                  breathabilityStats.firstParaLen > 0 && breathabilityStats.firstParaLen <= 85
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400 font-medium'
                }`}
              >
                首段 {breathabilityStats.firstParaLen}字
                {breathabilityStats.firstParaLen > 85 ? '(精简黄金三行)' : ''}
              </button>
              {breathabilityStats.longParagraphCount > 0 && (
                <>
                  <span>·</span>
                  <button
                    onClick={handleAutoSplitLongParagraphs}
                    className="text-amber-700 dark:text-amber-400 hover:underline font-medium"
                  >
                    {breathabilityStats.longParagraphCount}处长段可拆分
                  </button>
                </>
              )}
              {sensitiveHits.length > 0 && (
                <>
                  <span>·</span>
                  <span
                    title={sensitiveHits.map((h) => `${h.word}（${h.category}）`).join('、')}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-2xs font-semibold"
                  >
                    <ShieldAlert className="w-3 h-3" />
                    <span>{sensitiveHits.length} 处敏感词提醒</span>
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                title="撤销上一步修改"
                className="p-1.5 rounded border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:border-amber-500 disabled:opacity-35"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={redoStack.length === 0}
                title="重做修改"
                className="p-1.5 rounded border border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:border-amber-500 disabled:opacity-35"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setLeftTab('craft')}
                className="ml-1 text-2xs text-amber-700 dark:text-amber-400 hover:underline font-medium"
              >
                习作工具 →
              </button>
            </div>
          </div>

          {/* Full Rich Markdown & Local Image Upload Toolbar */}
          <RichMarkdownToolbar
            textareaRef={editorRef}
            value={content}
            onChange={applyContentWithHistory}
            onSplitParagraphs={handleAutoSplitLongParagraphs}
            uploadPrefix="story"
          />

          <textarea
            ref={editorRef}
            value={content}
            onChange={(e) => {
              setContent(e.target.value);
              syncDraft({ content: e.target.value });
            }}
            onPaste={(e) => void handleEditorPaste(e)}
            onDrop={(e) => void handleEditorDrop(e)}
            onDragOver={(e) => {
              if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
            }}
            onSelect={handleSelectText}
            onMouseUp={handleSelectText}
            placeholder="正文内容将在此显示... 可直接编辑修改、Ctrl+V 粘贴或拖拽本地图片，也支持划词精修。"
            className="flex-1 w-full p-4 sm:p-5 text-base font-editorial-serif text-stone-900 dark:text-stone-100 bg-transparent border-none focus:outline-none leading-loose resize-none tracking-wide selection:bg-amber-200 dark:selection:bg-amber-900 min-h-[400px] desk:min-h-0"
          />
        </div>
      </div>

      {/* Import Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-stone-900 rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-stone-200 dark:border-stone-800 space-y-4">
            <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100 font-editorial-serif">
              导入已有半成品草稿
            </h3>
            <p className="text-xs text-stone-500">
              粘贴您此前撰写的草稿或笔记，导入后即可使用【{modeMeta.shortLabel}】专属打磨台与公众号习作工具精修。
            </p>
            <textarea
              rows={10}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="在此粘贴半成品草稿..."
              className="w-full p-4 text-xs font-editorial-serif bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl focus:outline-none focus:ring-1 focus:ring-amber-500 leading-relaxed"
            />
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setShowImportModal(false)}
                className="px-4 py-2 text-xs font-medium text-stone-600 dark:text-stone-400"
              >
                取消
              </button>
              <button
                onClick={handleConfirmImport}
                disabled={!importText.trim()}
                className="px-5 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-500 rounded-lg disabled:opacity-50"
              >
                确认导入并覆盖正文
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
