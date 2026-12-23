import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  FileUp,
  ClipboardPaste,
  FileText,
  AlertTriangle,
  CheckCircle2,
  Image as ImageIcon,
  ArrowRight,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { useStory } from '../../context/StoryContext';
import { STYLE_MODES } from '../../data/defaultData';
import { IllustrationItem, StoryStyleMode } from '../../types/story';
import {
  ParsedImportedDocument,
  parseDocumentFile,
  parsePastedContent,
  countArticleWords,
  buildAutoDigest,
} from '../../utils/documentParser';
import { buildAnchoredAutoAudit, syncPublishAuditAfterDraftChange } from '../../utils/publishAuditSync';

interface DocumentImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenWeChatPush?: () => void;
}

type ImportMode = 'new_project' | 'replace_current' | 'append_current';
type TargetStepOption = 2 | 3 | 4 | 5;

const FORMAT_LABELS: Record<ParsedImportedDocument['sourceFormat'], string> = {
  docx: 'Word 文档 (.docx)',
  markdown: 'Markdown (.md)',
  txt: '纯文本 (.txt)',
  html: '网页文档 (.html)',
  paste: '剪贴板粘贴',
};

async function offloadImageToLocalServer(dataUrl: string, index: number): Promise<string> {
  if (!dataUrl.startsWith('data:image/')) return dataUrl;
  try {
    const res = await fetch('/api/local/upload-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl, prefix: `import-${index}` }),
    });
    const text = await res.text();
    const data = JSON.parse(text);
    if (res.ok && data?.success && typeof data.imageUrl === 'string') {
      return data.imageUrl;
    }
  } catch {
    // Graceful fallback to original dataUrl when local server upload is unavailable
  }
  return dataUrl;
}

export const DocumentImportModal: React.FC<DocumentImportModalProps> = ({
  isOpen,
  onClose,
  onOpenWeChatPush,
}) => {
  const { currentProject, createNewProject, updateProject, setActiveStep } = useStory();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [inputTab, setInputTab] = useState<'file' | 'paste'>('file');
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Paste state
  const [pasteText, setPasteText] = useState('');
  const [pasteHtml, setPasteHtml] = useState('');
  const [hasRichClipboard, setHasRichClipboard] = useState(false);

  // Parsed & editable preview state
  const [parsedDoc, setParsedDoc] = useState<ParsedImportedDocument | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDigest, setEditDigest] = useState('');
  const [editContent, setEditContent] = useState('');
  const [selectedStyleMode, setSelectedStyleMode] = useState<StoryStyleMode>(
    currentProject.styleMode || 'life_essay'
  );
  const [importMode, setImportMode] = useState<ImportMode>('new_project');
  const [targetStep, setTargetStep] = useState<TargetStepOption>(4);
  const [useFirstImageAsCover, setUseFirstImageAsCover] = useState(true);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setSelectedStyleMode(currentProject.styleMode || 'life_essay');
  }, [isOpen, currentProject.styleMode]);

  const resetAll = () => {
    setParsedDoc(null);
    setEditTitle('');
    setEditDigest('');
    setEditContent('');
    setPasteText('');
    setPasteHtml('');
    setHasRichClipboard(false);
    setErrorMsg('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const applyParsedResult = (doc: ParsedImportedDocument) => {
    setParsedDoc(doc);
    setEditTitle(doc.title);
    setEditDigest(doc.digest);
    setEditContent(doc.content);
    setUseFirstImageAsCover(doc.extractedImages.length > 0);
    setErrorMsg('');
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg('');
    setIsParsing(true);
    try {
      const doc = await parseDocumentFile(file);
      applyParsedResult(doc);
    } catch (err: any) {
      setErrorMsg(err?.message || '解析文档失败，请检查文件格式后重试。');
    } finally {
      setIsParsing(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleFile(file);
    }
  };

  const handlePasteAreaPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const html = e.clipboardData.getData('text/html');
    if (html && /<(h[1-6]|p|strong|b|blockquote|ul|ol|li|img)\b/i.test(html)) {
      setPasteHtml(html);
      setHasRichClipboard(true);
    } else {
      setPasteHtml('');
      setHasRichClipboard(false);
    }
  };

  const handleParsePasted = () => {
    setErrorMsg('');
    if (!pasteText.trim() && !pasteHtml.trim()) {
      setErrorMsg('请先粘贴你的文章内容（支持从 Word、WPS、飞书、Notion 或公众号后台直接复制）。');
      return;
    }
    try {
      const doc = parsePastedContent(pasteText, pasteHtml);
      applyParsedResult(doc);
    } catch (err: any) {
      setErrorMsg(err?.message || '解析粘贴内容失败。');
    }
  };

  const handleConfirmImport = async () => {
    if (!parsedDoc) return;
    const finalTitle = editTitle.trim() || '导入的文章草稿';
    const finalContent = editContent.trim();
    if (!finalContent) {
      setErrorMsg('正文内容不能为空，请检查后重试。');
      return;
    }

    setIsImporting(true);
    setErrorMsg('');

    try {
      // Offload any extracted images to local disk so localStorage stays lean
      const uploadedImages: { placeholder: string; url: string; filename: string }[] = [];
      for (let i = 0; i < parsedDoc.extractedImages.length; i++) {
        const img = parsedDoc.extractedImages[i];
        const savedUrl = await offloadImageToLocalServer(img.dataUrl, i + 1);
        uploadedImages.push({
          placeholder: img.placeholder,
          url: savedUrl,
          filename: img.filename,
        });
      }

      const wordCount = countArticleWords(finalContent);
      const readingTimeMinutes = Math.max(1, Math.round(wordCount / 400));
      const finalDigest = (editDigest.trim() || buildAutoDigest(finalContent)).slice(0, 120);

      // Build illustration items from extracted document images
      const importedIllustrations: IllustrationItem[] = [];
      if (uploadedImages.length > 0 && useFirstImageAsCover) {
        importedIllustrations.push({
          id: `cover-import-${Date.now()}`,
          type: 'cover',
          placement: '头条封面图（文档首图）',
          sceneDescription: `导入自文档：${uploadedImages[0].filename}`,
          promptZh: finalTitle,
          promptEn: '',
          stylePreset: '文档导入原图',
          aspectRatio: '16:9',
          generatedImageUrl: uploadedImages[0].url,
        });
      }
      uploadedImages.forEach((img, idx) => {
        importedIllustrations.push({
          id: `article-import-${Date.now()}-${idx + 1}`,
          type: 'article',
          placement: img.placeholder,
          sceneDescription: `文档内嵌配图 ${idx + 1}（${img.filename}）`,
          promptZh: '',
          promptEn: '',
          stylePreset: '文档导入原图',
          aspectRatio: '16:9',
          generatedImageUrl: img.url,
        });
      });

      const nowStr = new Date().toLocaleString('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });

      if (importMode === 'new_project') {
        createNewProject(
          finalTitle,
          selectedStyleMode,
          {
            title: finalTitle,
            styleMode: selectedStyleMode,
            updatedAt: nowStr,
            updatedAtMs: Date.now(),
            trendSource: {
              mode: 'manual',
              manualText: `导入自 ${FORMAT_LABELS[parsedDoc.sourceFormat]}：${parsedDoc.sourceFileName}`,
              category: 'general',
            },
            storyDraft: {
              title: finalTitle,
              protagonist: '',
              outline: [],
              content: finalContent,
              wordCount,
              readingTimeMinutes,
            },
            illustrations: importedIllustrations,
            publishAudit: buildAnchoredAutoAudit(finalTitle, finalContent, finalDigest),
            layoutSettings: {
              ...currentProject.layoutSettings,
              authorName: parsedDoc.author || currentProject.layoutSettings.authorName,
            },
          },
          targetStep
        );
      } else {
        updateProject((prev) => {
          const nextContent =
            importMode === 'append_current' && prev.storyDraft.content.trim()
              ? `${prev.storyDraft.content.trim()}\n\n${finalContent}`
              : finalContent;
          const nextWords = countArticleWords(nextContent);
          const nextTitle =
            importMode === 'replace_current' ? finalTitle : prev.storyDraft.title || finalTitle;

          const existingIlls = prev.illustrations || [];
          const hasExistingCover = existingIlls.some((i) => i.type === 'cover' && i.generatedImageUrl);
          const mergedIlls =
            importMode === 'replace_current' && importedIllustrations.length > 0
              ? importedIllustrations
              : [
                  ...existingIlls,
                  ...importedIllustrations.filter((i) => !(i.type === 'cover' && hasExistingCover)),
                ];

          return {
            ...prev,
            title: nextTitle,
            styleMode: selectedStyleMode,
            storyDraft: {
              ...prev.storyDraft,
              title: nextTitle,
              content: nextContent,
              wordCount: nextWords,
              readingTimeMinutes: Math.max(1, Math.round(nextWords / 400)),
            },
            illustrations: mergedIlls,
            publishAudit:
              importMode === 'replace_current'
                ? buildAnchoredAutoAudit(nextTitle, nextContent, finalDigest)
                : syncPublishAuditAfterDraftChange(prev, nextTitle, nextContent) ||
                  buildAnchoredAutoAudit(nextTitle, nextContent, buildAutoDigest(nextContent, 112)),
            ...(importMode === 'replace_current'
              ? {
                  adaptation: { selectedAngle: undefined, allAngles: [] },
                  wechatDraft: undefined,
                }
              : {}),
          };
        });
        setActiveStep(targetStep);
      }

      resetAll();
      onClose();
      if (targetStep === 5 && onOpenWeChatPush) {
        setTimeout(() => onOpenWeChatPush(), 120);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || '导入草稿失败，请重试。');
    } finally {
      setIsImporting(false);
    }
  };

  if (!isOpen) return null;

  const liveWordCount = countArticleWords(editContent);
  const titleOverLimit = editTitle.trim().length > 64;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 backdrop-blur-[2px] p-4">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-stone-200 dark:border-stone-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0">
              <FileUp className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-stone-900 dark:text-stone-100 truncate">
                导入已写好的文档
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                支持 Word (.docx) · Markdown (.md) · TXT · HTML 或直接粘贴富文本，自动提取标题、正文与配图
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
            aria-label="关闭"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {errorMsg && (
            <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/30 p-3.5 text-xs text-red-800 dark:text-red-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{errorMsg}</span>
            </div>
          )}

          {!parsedDoc ? (
            <>
              {/* Source Switcher */}
              <div className="flex items-center justify-between gap-3">
                <div className="inline-flex items-center bg-stone-100 dark:bg-stone-800 p-0.5 rounded-lg border border-stone-200 dark:border-stone-700">
                  <button
                    type="button"
                    onClick={() => {
                      setInputTab('file');
                      setErrorMsg('');
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      inputTab === 'file'
                        ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                    }`}
                  >
                    <FileUp className="w-3.5 h-3.5" />
                    上传本地文件
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setInputTab('paste');
                      setErrorMsg('');
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      inputTab === 'paste'
                        ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs'
                        : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                    }`}
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    直接粘贴文章
                  </button>
                </div>

                <span className="text-xs text-stone-500 dark:text-stone-400">
                  本地解析 · 零 AI 费用 · 最大 15MB
                </span>
              </div>

              {inputTab === 'file' ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`cursor-pointer rounded-2xl border-2 border-dashed p-10 text-center transition-colors space-y-3 ${
                    isDragging
                      ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-950/20'
                      : 'border-stone-300 dark:border-stone-700 hover:border-amber-500/70 bg-stone-50/60 dark:bg-stone-950/40'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".docx,.md,.markdown,.txt,.html,.htm"
                    className="hidden"
                    onChange={(e) => void handleFile(e.target.files?.[0])}
                  />

                  <div className="w-12 h-12 rounded-2xl bg-amber-100/80 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center mx-auto">
                    {isParsing ? (
                      <Loader2 className="w-6 h-6 animate-spin" />
                    ) : (
                      <FileText className="w-6 h-6" />
                    )}
                  </div>

                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                      {isParsing ? '正在解析文档结构与内嵌插图...' : '点击选择文件，或将文档拖拽到这里'}
                    </p>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      Word (.docx) · Markdown (.md) · 纯文本 (.txt) · 网页 (.html)
                    </p>
                  </div>

                  <div className="pt-2 text-2xs text-stone-500 dark:text-stone-400 max-w-md mx-auto leading-relaxed">
                    自动识别 Word 标题、加粗金句、引用、列表与内嵌图片（自动转为 [插图1] 槽位），导入后可直接一键排版或定时推送微信草稿箱。
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
                    <span>支持从 Word / WPS / 飞书文档 / Notion / 公众号直接复制粘贴</span>
                    {hasRichClipboard && (
                      <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                        已识别富文本格式（保留标题、加粗与图片）
                      </span>
                    )}
                  </div>
                  <textarea
                    value={pasteText}
                    onChange={(e) => {
                      setPasteText(e.target.value);
                      if (!e.target.value.trim()) {
                        setPasteHtml('');
                        setHasRichClipboard(false);
                      }
                    }}
                    onPaste={handlePasteAreaPaste}
                    rows={11}
                    placeholder={'第一行可写文章标题，空一行后粘贴正文内容。\n\n也支持直接粘贴 Markdown（### 小标题、**加粗**）或从飞书/Word 复制的带格式全文…'}
                    className="w-full rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50/50 dark:bg-stone-950/60 px-4 py-3 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500 resize-y leading-relaxed"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleParsePasted}
                      disabled={!pasteText.trim() && !pasteHtml.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-500 text-white disabled:opacity-40 transition-colors"
                    >
                      解析并预览文章
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Parsed Preview & Import Settings */
            <div className="space-y-4">
              {/* Source Summary Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-200 dark:border-stone-800">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-stone-600 dark:text-stone-300">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="font-semibold text-stone-900 dark:text-stone-100">
                    {parsedDoc.sourceFileName}
                  </span>
                  <span className="text-stone-300 dark:text-stone-700">·</span>
                  <span>{FORMAT_LABELS[parsedDoc.sourceFormat]}</span>
                  <span className="text-stone-300 dark:text-stone-700">·</span>
                  <span className="font-mono tabular-nums">{liveWordCount} 字</span>
                  <span className="text-stone-300 dark:text-stone-700">·</span>
                  <span className="font-mono tabular-nums">
                    提取插图 {parsedDoc.extractedImages.length} 张
                  </span>
                </div>
                <button
                  type="button"
                  onClick={resetAll}
                  className="inline-flex items-center gap-1 text-xs text-stone-500 hover:text-amber-700 dark:hover:text-amber-400"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  重新选择
                </button>
              </div>

              {parsedDoc.warnings.length > 0 && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-300 space-y-1">
                  {parsedDoc.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Title + Style Mode */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-2 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <label className="font-semibold text-stone-700 dark:text-stone-300">
                      文章标题
                    </label>
                    <span
                      className={`font-mono tabular-nums ${
                        titleOverLimit
                          ? 'text-amber-600 dark:text-amber-400 font-semibold'
                          : 'text-stone-400'
                      }`}
                    >
                      {editTitle.trim().length}/64
                    </span>
                  </div>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    placeholder="请输入公众号文章标题"
                    className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                    匹配专栏体裁
                  </label>
                  <select
                    value={selectedStyleMode}
                    onChange={(e) => setSelectedStyleMode(e.target.value as StoryStyleMode)}
                    className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500"
                  >
                    {Object.values(STYLE_MODES).map((mode) => (
                      <option key={mode.id} value={mode.id}>
                        {mode.shortLabel}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Digest */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-semibold text-stone-700 dark:text-stone-300">
                    自动提取摘要（微信转发卡片展示）
                  </label>
                  <span className="font-mono tabular-nums text-stone-400">
                    {editDigest.length}/120
                  </span>
                </div>
                <input
                  type="text"
                  maxLength={120}
                  value={editDigest}
                  onChange={(e) => setEditDigest(e.target.value)}
                  className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-xs text-stone-800 dark:text-stone-200 focus:outline-none focus:border-amber-500"
                />
              </div>

              {/* Extracted Images Preview */}
              {parsedDoc.extractedImages.length > 0 && (
                <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-950/50 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-amber-600" />
                      已自动提取文档内嵌图片（{parsedDoc.extractedImages.length} 张）
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-stone-600 dark:text-stone-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={useFirstImageAsCover}
                        onChange={(e) => setUseFirstImageAsCover(e.target.checked)}
                        className="rounded border-stone-300 text-amber-600 focus:ring-amber-500"
                      />
                      同时将第 1 张设为公众号封面图
                    </label>
                  </div>
                  <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                    {parsedDoc.extractedImages.map((img) => (
                      <div key={img.placeholder} className="shrink-0 w-24 space-y-1">
                        <img
                          src={img.dataUrl}
                          alt={img.placeholder}
                          className="w-24 h-14 object-cover rounded-lg border border-stone-200 dark:border-stone-700"
                        />
                        <div className="text-2xs font-mono text-stone-500 text-center truncate">
                          {img.placeholder}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Content Preview & Quick Edit */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-semibold text-stone-700 dark:text-stone-300">
                    解析后的正文（Markdown 格式，可直接微调）
                  </label>
                  <span className="font-mono tabular-nums text-stone-400">
                    约 {Math.max(1, Math.round(liveWordCount / 400))} 分钟阅读
                  </span>
                </div>
                <textarea
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  rows={8}
                  className="w-full rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 px-3.5 py-2.5 text-xs font-mono text-stone-800 dark:text-stone-200 focus:outline-none focus:border-amber-500 leading-relaxed resize-y"
                />
              </div>

              {/* Destination & Next Step Options */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                    导入方式
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'new_project', label: '新建草稿' },
                        { id: 'replace_current', label: '覆盖当前' },
                        { id: 'append_current', label: '追加末尾' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setImportMode(opt.id)}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                          importMode === opt.id
                            ? 'border-amber-600 bg-amber-50/80 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                            : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400 hover:bg-stone-50 dark:hover:bg-stone-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                    导入后立即前往
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { step: 2 as TargetStepOption, label: '02 润色' },
                        { step: 3 as TargetStepOption, label: '03 配图' },
                        { step: 4 as TargetStepOption, label: '04 排版' },
                        { step: 5 as TargetStepOption, label: '05 推送' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.step}
                        type="button"
                        onClick={() => setTargetStep(opt.step)}
                        className={`px-2 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                          targetStep === opt.step
                            ? 'border-stone-900 dark:border-stone-100 bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900'
                            : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400 hover:bg-stone-50 dark:hover:bg-stone-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/60 shrink-0">
          <div className="text-xs text-stone-500 dark:text-stone-400">
            导入的文章会自动保存到本地草稿箱，支持随时排版与定时推草稿
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
            >
              取消
            </button>
            {parsedDoc && (
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={isImporting || !editContent.trim()}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-500 text-white disabled:opacity-40 transition-colors whitespace-nowrap"
              >
                {isImporting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                {isImporting ? '正在导入...' : '确认导入工作台'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
