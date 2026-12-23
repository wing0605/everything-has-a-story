import React, { useRef, useState } from 'react';
import {
  Bold,
  Italic,
  Strikethrough,
  Highlighter,
  Heading2,
  Heading3,
  Quote,
  Code,
  FileCode2,
  List,
  ListOrdered,
  ListChecks,
  Table2,
  Minus,
  Link2,
  Upload,
  ImagePlus,
  SplitSquareVertical,
  MessageSquareWarning,
  Loader2,
  ChevronDown,
} from 'lucide-react';
import { uploadImageFileToLocal } from '../../utils/localImageUpload';
import type { CalloutType } from '../../utils/wechatHtmlGenerator';

export type MarkdownFormatAction =
  | 'h2'
  | 'h3'
  | 'h4'
  | 'bold'
  | 'italic'
  | 'highlight'
  | 'strike'
  | 'inlineCode'
  | 'codeBlock'
  | 'quote'
  | 'ul'
  | 'ol'
  | 'task'
  | 'table'
  | 'hr'
  | 'link'
  | 'slot';

interface RichMarkdownToolbarProps {
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (nextValue: string) => void;
  onSplitParagraphs?: () => void;
  compact?: boolean;
  /** Prefix used when saving uploaded images under .local-data/images/ */
  uploadPrefix?: string;
}

const CALLOUT_ITEMS: { type: CalloutType; label: string; hint: string; dotClass: string }[] = [
  { type: 'NOTE', label: '说明 NOTE', hint: '背景补充与知识点', dotClass: 'bg-blue-500' },
  { type: 'TIP', label: '小贴士 TIP', hint: '实用技巧与推荐做法', dotClass: 'bg-emerald-500' },
  { type: 'IMPORTANT', label: '重点 IMPORTANT', hint: '核心结论强调', dotClass: 'bg-purple-500' },
  { type: 'WARNING', label: '注意 WARNING', hint: '避坑提醒与注意事项', dotClass: 'bg-amber-500' },
  { type: 'CAUTION', label: '警示 CAUTION', hint: '高风险操作警示', dotClass: 'bg-rose-500' },
];

export function insertMarkdownIntoTextarea(
  el: HTMLTextAreaElement | null,
  currentValue: string,
  buildInsertion: (selected: string) => { text: string; selectStartOffset?: number; selectEndOffset?: number }
): { nextValue: string; cursorPos: number } {
  const start = el ? el.selectionStart : currentValue.length;
  const end = el ? el.selectionEnd : currentValue.length;
  const selected = currentValue.slice(start, end);
  const { text: inserted } = buildInsertion(selected);

  const before = currentValue.slice(0, start);
  const after = currentValue.slice(end);
  const rawCombined = before + inserted + after;
  const nextValue = rawCombined.replace(/\n{3,}/g, '\n\n');
  const cursorPos = Math.min(nextValue.length, start + inserted.length);

  if (el) {
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(cursorPos, cursorPos);
    });
  }

  return { nextValue, cursorPos };
}

export async function handleEditorImageFiles(
  files: FileList | File[],
  textareaRef: React.RefObject<HTMLTextAreaElement | null>,
  currentValue: string,
  onChange: (nextValue: string) => void,
  uploadPrefix = 'article'
): Promise<{ count: number; error?: string }> {
  const imageFiles = Array.from(files).filter((f) => f.type.startsWith('image/'));
  if (imageFiles.length === 0) return { count: 0 };

  const markdownSnippets: string[] = [];
  for (const file of imageFiles) {
    try {
      const uploaded = await uploadImageFileToLocal(file, uploadPrefix);
      markdownSnippets.push(`![${uploaded.alt}](${uploaded.url})`);
    } catch (err: any) {
      return {
        count: markdownSnippets.length,
        error: err?.message || '上传图片失败',
      };
    }
  }

  if (markdownSnippets.length > 0) {
    const block = `\n\n${markdownSnippets.join('\n\n')}\n\n`;
    const { nextValue } = insertMarkdownIntoTextarea(textareaRef.current, currentValue, () => ({
      text: block,
    }));
    onChange(nextValue);
  }

  return { count: markdownSnippets.length };
}

export const RichMarkdownToolbar: React.FC<RichMarkdownToolbarProps> = ({
  textareaRef,
  value,
  onChange,
  onSplitParagraphs,
  compact = false,
  uploadPrefix = 'article',
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showCalloutMenu, setShowCalloutMenu] = useState(false);

  const showTempStatus = (type: 'ok' | 'err', text: string) => {
    setUploadStatus({ type, text });
    window.setTimeout(() => {
      setUploadStatus((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  };

  const applyAction = (action: MarkdownFormatAction) => {
    const { nextValue } = insertMarkdownIntoTextarea(textareaRef.current, value, (sel) => {
      switch (action) {
        case 'h2':
          return { text: `\n\n## ${sel || '一级章节标题'}\n\n` };
        case 'h3':
          return { text: `\n\n### ${sel || '二级小节标题'}\n\n` };
        case 'h4':
          return { text: `\n\n#### ${sel || '三级小标题'}\n\n` };
        case 'bold':
          return { text: `**${sel || '需要加粗的金句'}**` };
        case 'italic':
          return { text: `*${sel || '斜体强调文字'}*` };
        case 'highlight':
          return { text: `==${sel || '高亮重点词句'}==` };
        case 'strike':
          return { text: `~~${sel || '删除线内容'}~~` };
        case 'inlineCode':
          return { text: `\`${sel || '代码或命令'}\`` };
        case 'codeBlock':
          return { text: `\n\n\`\`\`js\n${sel || '// 在此粘贴或编写代码'}\n\`\`\`\n\n` };
        case 'quote':
          return { text: `\n\n> ${sel || '这里是一段醒目的引用金句或编者按'}\n\n` };
        case 'ul':
          return {
            text: sel
              ? `\n\n${sel
                  .split('\n')
                  .map((l) => `- ${l.replace(/^[-*]\s+/, '')}`)
                  .join('\n')}\n\n`
              : '\n\n- 要点一\n- 要点二\n- 要点三\n\n',
          };
        case 'ol':
          return {
            text: sel
              ? `\n\n${sel
                  .split('\n')
                  .map((l, idx) => `${idx + 1}. ${l.replace(/^\d+\.\s+/, '')}`)
                  .join('\n')}\n\n`
              : '\n\n1. 第一步\n2. 第二步\n3. 第三步\n\n',
          };
        case 'task':
          return { text: `\n\n- [x] 已完成事项\n- [ ] ${sel || '待办事项'}\n\n` };
        case 'table':
          return {
            text: '\n\n| 对比项 | 方案 A | 方案 B |\n| --- | --- | --- |\n| 特点 | 说明文字 | 说明文字 |\n| 适用场景 | 场景说明 | 场景说明 |\n\n',
          };
        case 'hr':
          return { text: '\n\n---\n\n' };
        case 'link':
          return { text: `[${sel || '参考链接文字'}](https://example.com)` };
        case 'slot': {
          const nextNum = (value.match(/\[插图\s*\d+\]/g) || []).length + 1;
          return { text: `\n\n[插图${nextNum}]\n\n` };
        }
        default:
          return { text: sel };
      }
    });
    onChange(nextValue);
  };

  const insertCallout = (type: CalloutType) => {
    setShowCalloutMenu(false);
    const { nextValue } = insertMarkdownIntoTextarea(textareaRef.current, value, (sel) => ({
      text: `\n\n> [!${type}]\n> ${sel || '在这里写下醒目的提示或避坑内容，支持加粗与行内代码。'}\n\n`,
    }));
    onChange(nextValue);
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setIsUploading(true);
    try {
      const res = await handleEditorImageFiles(files, textareaRef, value, onChange, uploadPrefix);
      if (res.error) {
        showTempStatus('err', res.error);
      } else if (res.count > 0) {
        showTempStatus('ok', `已上传并插入 ${res.count} 张本地图片`);
      }
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const btnClass =
    'px-1.5 py-1 rounded bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 hover:border-amber-500 text-2xs font-medium text-stone-700 dark:text-stone-300 flex items-center gap-1 whitespace-nowrap transition-colors shrink-0';

  return (
    <div className="px-3 py-1.5 border-b border-stone-100 dark:border-stone-800 bg-stone-50/75 dark:bg-stone-800/40 space-y-1 shrink-0">
      <div className="flex flex-wrap items-center gap-1">
        {/* Primary Local Image Upload Button */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          className="hidden"
          onChange={(e) => void handleFileSelected(e)}
        />
        <button
          type="button"
          disabled={isUploading}
          onClick={() => fileInputRef.current?.click()}
          title="从本地选择图片上传并插入光标位置（也支持 Ctrl+V 粘贴或拖拽图片进编辑框）"
          className="px-2 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white text-2xs font-semibold flex items-center gap-1 whitespace-nowrap transition-colors shrink-0 disabled:opacity-60"
        >
          {isUploading ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <Upload className="w-3 h-3" />
          )}
          <span>{isUploading ? '上传中...' : '上传本地图片'}</span>
        </button>

        <span className="w-px h-4 bg-stone-200 dark:bg-stone-700 mx-0.5 shrink-0" />

        <button type="button" onClick={() => applyAction('h2')} title="一级章节标题 (##)" className={btnClass}>
          <Heading2 className="w-3 h-3 text-amber-600" />
          {!compact && <span>章节 H2</span>}
        </button>
        <button type="button" onClick={() => applyAction('h3')} title="二级小节标题 (###)" className={btnClass}>
          <Heading3 className="w-3 h-3 text-amber-600" />
          {!compact && <span>小节 H3</span>}
        </button>
        <button type="button" onClick={() => applyAction('bold')} title="加粗 (**文字**)" className={btnClass}>
          <Bold className="w-3 h-3 text-amber-600" />
          {!compact && <span>加粗</span>}
        </button>
        <button type="button" onClick={() => applyAction('italic')} title="斜体 (*文字*)" className={btnClass}>
          <Italic className="w-3 h-3 text-stone-500" />
        </button>
        <button type="button" onClick={() => applyAction('highlight')} title="荧光高亮 (==文字==)" className={btnClass}>
          <Highlighter className="w-3 h-3 text-amber-600" />
          {!compact && <span>高亮</span>}
        </button>
        <button type="button" onClick={() => applyAction('strike')} title="删除线 (~~文字~~)" className={btnClass}>
          <Strikethrough className="w-3 h-3 text-stone-500" />
        </button>

        <span className="w-px h-4 bg-stone-200 dark:bg-stone-700 mx-0.5 shrink-0" />

        <button type="button" onClick={() => applyAction('quote')} title="引用块 (>)" className={btnClass}>
          <Quote className="w-3 h-3 text-amber-600" />
          {!compact && <span>引用</span>}
        </button>

        {/* GFM Callout / Alert Box Dropdown (md.doocs.org signature feature) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowCalloutMenu((prev) => !prev)}
            title="插入 Doocs / GFM 彩色提示框（说明/贴士/重点/避坑/警示）"
            className={btnClass}
          >
            <MessageSquareWarning className="w-3 h-3 text-blue-600 dark:text-blue-400" />
            <span>提示框</span>
            <ChevronDown className="w-2.5 h-2.5 opacity-60" />
          </button>

          {showCalloutMenu && (
            <div className="absolute left-0 top-full mt-1 z-30 w-44 rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 shadow-lg py-1">
              {CALLOUT_ITEMS.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => insertCallout(item.type)}
                  className="w-full px-2.5 py-1.5 text-left hover:bg-stone-50 dark:hover:bg-stone-800 flex items-start gap-2 transition-colors"
                >
                  <span className={`w-2 h-2 rounded-full mt-1 shrink-0 ${item.dotClass}`} />
                  <div className="min-w-0">
                    <div className="text-2xs font-semibold text-stone-800 dark:text-stone-100">
                      {item.label}
                    </div>
                    <div className="text-[10px] text-stone-400 truncate">{item.hint}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <button type="button" onClick={() => applyAction('ul')} title="无序列表 (-)" className={btnClass}>
          <List className="w-3 h-3 text-stone-600 dark:text-stone-400" />
        </button>
        <button type="button" onClick={() => applyAction('ol')} title="有序列表 (1.)" className={btnClass}>
          <ListOrdered className="w-3 h-3 text-stone-600 dark:text-stone-400" />
        </button>
        <button type="button" onClick={() => applyAction('task')} title="任务清单 (- [x])" className={btnClass}>
          <ListChecks className="w-3 h-3 text-stone-600 dark:text-stone-400" />
        </button>

        <span className="w-px h-4 bg-stone-200 dark:bg-stone-700 mx-0.5 shrink-0" />

        <button type="button" onClick={() => applyAction('inlineCode')} title="行内代码 (`code`)" className={btnClass}>
          <Code className="w-3 h-3 text-stone-600 dark:text-stone-400" />
        </button>
        <button type="button" onClick={() => applyAction('codeBlock')} title="Mac 风格代码块" className={btnClass}>
          <FileCode2 className="w-3 h-3 text-stone-600 dark:text-stone-400" />
          {!compact && <span>代码块</span>}
        </button>
        <button type="button" onClick={() => applyAction('table')} title="插入 Markdown 表格" className={btnClass}>
          <Table2 className="w-3 h-3 text-stone-600 dark:text-stone-400" />
        </button>
        <button type="button" onClick={() => applyAction('hr')} title="插入章节分割线 (---)" className={btnClass}>
          <Minus className="w-3 h-3 text-stone-600 dark:text-stone-400" />
        </button>
        <button type="button" onClick={() => applyAction('link')} title="插入外链（自动转微信脚注）" className={btnClass}>
          <Link2 className="w-3 h-3 text-stone-600 dark:text-stone-400" />
        </button>
        <button type="button" onClick={() => applyAction('slot')} title="插入 AI 配图占位符 [插图N]" className={btnClass}>
          <ImagePlus className="w-3 h-3 text-stone-600 dark:text-stone-400" />
          {!compact && <span>插图位</span>}
        </button>
        {onSplitParagraphs && (
          <button type="button" onClick={onSplitParagraphs} title="自动拆分超过 125 字的长段" className={btnClass}>
            <SplitSquareVertical className="w-3 h-3 text-amber-600" />
            <span>一键分段</span>
          </button>
        )}
      </div>

      {uploadStatus && (
        <div
          className={`text-[11px] font-medium px-1 ${
            uploadStatus.type === 'ok'
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-rose-600 dark:text-rose-400'
          }`}
        >
          {uploadStatus.text}
        </div>
      )}
    </div>
  );
};
