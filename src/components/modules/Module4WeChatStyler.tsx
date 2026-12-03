import React, { useState } from 'react';
import { useStory } from '../../context/StoryContext';
import { WeChatTheme } from '../../types/story';
import { generateWeChatInlineHtml } from '../../utils/wechatHtmlGenerator';
import {
  Copy,
  Check,
  Sliders,
  ArrowRight,
  ThumbsUp,
  Heart,
  Share2,
  MoreHorizontal,
  ChevronLeft,
  Type,
} from 'lucide-react';

function renderInlineSegments(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={i} className="font-bold text-stone-950">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={i}
          className="px-1 py-0.5 bg-stone-100 text-amber-800 rounded text-[0.85em] font-mono"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

export const Module4WeChatStyler: React.FC = () => {
  const { currentProject, updateProject, setActiveStep } = useStory();
  const settings = currentProject.layoutSettings;
  const draft = currentProject.storyDraft;
  const illustrations = currentProject.illustrations || [];

  const [leftTab, setLeftTab] = useState<'theme' | 'params'>('theme');
  const [copySuccess, setCopySuccess] = useState(false);
  const [copyHtmlCode, setCopyHtmlCode] = useState(false);

  const themeOptions: { id: WeChatTheme; name: string; desc: string }[] = [
    {
      id: 'warm-paper',
      name: '深夜暖黄纸质书风',
      desc: '仿手工纸与古籍书页，温润耐看，适合故事长篇阅读',
    },
    {
      id: 'magazine-mono',
      name: '杂志极简黑灰风',
      desc: '现代独立杂志排版，黑白对比克制，适合AI教程与理财专栏',
    },
    {
      id: 'literary-clean',
      name: '清新文艺留白风',
      desc: '开阔行间距与青黛点缀，适合修仙、微奇幻与随笔',
    },
  ];

  const handleCopyRichText = async () => {
    const html = generateWeChatInlineHtml(currentProject);
    const plainText = `${draft.title}\n\n${draft.content}`;

    try {
      if (navigator.clipboard && window.ClipboardItem) {
        const item = new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plainText], { type: 'text/plain' }),
        });
        await navigator.clipboard.write([item]);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = html;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 3000);
    } catch {
      navigator.clipboard.writeText(html);
      setCopyHtmlCode(true);
      setTimeout(() => setCopyHtmlCode(false), 3000);
    }
  };

  const updateSetting = <K extends keyof typeof settings>(key: K, value: (typeof settings)[K]) => {
    updateProject((prev) => ({
      ...prev,
      layoutSettings: {
        ...prev.layoutSettings,
        [key]: value,
      },
    }));
  };

  const coverImage = illustrations.find((ill) => ill.type === 'cover');
  const articleIllustrations = illustrations.filter(
    (ill) => ill.type === 'article' && ill.generatedImageUrl
  );

  const rawLines = (draft.content || '').split('\n');
  const blocks: { type: 'code' | 'heading' | 'quote' | 'list' | 'paragraph'; text: string }[] = [];
  let inCode = false;
  let codeBuf: string[] = [];

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      if (!inCode) {
        inCode = true;
        codeBuf = [];
      } else {
        inCode = false;
        blocks.push({ type: 'code', text: codeBuf.join('\n') });
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(line);
      continue;
    }
    if (!trimmed) continue;
    if (/^#{1,3}\s+/.test(trimmed)) {
      blocks.push({ type: 'heading', text: trimmed.replace(/^#{1,3}\s+/, '') });
    } else if (trimmed.startsWith('>')) {
      blocks.push({ type: 'quote', text: trimmed.replace(/^>\s*/, '') });
    } else if (/^([-*]|\d+\.)\s+/.test(trimmed)) {
      blocks.push({ type: 'list', text: trimmed });
    } else {
      blocks.push({ type: 'paragraph', text: trimmed });
    }
  }

  const disclaimerMap: Record<string, string> = {
    finance: '声明：本文为个人理财观察与财商故事分享，所涉金额与案例仅供讨论，不构成任何具体投资建议，市场有风险，决策需谨慎。',
    ai_tutorial: '声明：本文工作流及提示词均基于撰稿时实测整理，请根据实际业务场景校验结果并注意隐私脱敏。',
  };
  const disclaimerText =
    disclaimerMap[currentProject.styleMode || 'urban_realism'] ||
    '声明：本文系基于真实社会热点及人物见闻进行小说化艺术创作，人物与部分场景系虚构脱敏处理。';

  return (
    <div className="flex flex-col gap-3 lg:h-full min-h-0">
      {/* Compact Top Bar */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 px-4 py-2.5 rounded-xl shadow-2xs flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100 font-editorial-serif truncate">
            微信公众号一键排版与拟真手机预览
          </h2>
          <p className="text-2xs text-stone-500 truncate">
            支持代码块、引用块、**扫读加粗** 内联样式转换，复制后可直接前往公众号后台 Ctrl+V 粘贴
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleCopyRichText}
            className="flex items-center gap-1.5 px-4 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors whitespace-nowrap"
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
                <span>一键复制微信富文本</span>
              </>
            )}
          </button>

          <button
            onClick={() => setActiveStep(5)}
            className="px-4 py-1.5 bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <span>发布体检</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Split-Pane */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Controls (5 cols, tabbed) */}
        <div className="lg:col-span-5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl shadow-2xs flex flex-col min-h-0 overflow-hidden">
          <div className="flex items-center border-b border-stone-100 dark:border-stone-800 px-3 pt-2 gap-1 shrink-0">
            <button
              onClick={() => setLeftTab('theme')}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
                leftTab === 'theme'
                  ? 'border-amber-600 text-amber-800 dark:text-amber-300'
                  : 'border-transparent text-stone-500'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>主题与字号</span>
            </button>

            <button
              onClick={() => setLeftTab('params')}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
                leftTab === 'params'
                  ? 'border-amber-600 text-amber-800 dark:text-amber-300'
                  : 'border-transparent text-stone-500'
              }`}
            >
              <Type className="w-3.5 h-3.5" />
              <span>段落与署名</span>
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
            {leftTab === 'theme' ? (
              <>
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-stone-700 dark:text-stone-300">排版主题风格</div>
                  {themeOptions.map((th) => {
                    const isSelected = settings.theme === th.id;
                    return (
                      <button
                        key={th.id}
                        onClick={() => updateSetting('theme', th.id)}
                        className={`w-full p-3 rounded-xl border text-left transition-all ${
                          isSelected
                            ? 'border-amber-600 bg-amber-50/40 dark:bg-amber-950/20 ring-1 ring-amber-600/20'
                            : 'border-stone-200 dark:border-stone-800 hover:border-stone-300 bg-stone-50/40 dark:bg-stone-800/40'
                        }`}
                      >
                        <div className="text-xs font-bold text-stone-900 dark:text-stone-100">{th.name}</div>
                        <p className="mt-0.5 text-2xs text-stone-500 dark:text-stone-400">{th.desc}</p>
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-stone-600 dark:text-stone-400">正文字号</span>
                    <span className="font-mono font-bold">{settings.fontSize}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(['15px', '16px', '17px'] as const).map((sz) => (
                      <button
                        key={sz}
                        onClick={() => updateSetting('fontSize', sz)}
                        className={`py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                          settings.fontSize === sz
                            ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 font-bold'
                            : 'border-stone-200 dark:border-stone-700 text-stone-600'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>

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
                            : 'border-stone-200 dark:border-stone-700 text-stone-600'
                        }`}
                      >
                        {lh === '1.75' ? '1.75 紧凑' : lh === '1.9' ? '1.9 推荐' : '2.1 疏朗'}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-stone-700 dark:text-stone-300 block">章节分割线样式</span>
                  <div className="grid grid-cols-2 gap-2">
                    {([
                      { id: 'hairline', label: '极细实线' },
                      { id: 'asterisk', label: '星号 * * *' },
                      { id: 'diamond', label: '菱形 ◆ ◆ ◆' },
                      { id: 'none', label: '不加分割' },
                    ] as const).map((div) => (
                      <button
                        key={div.id}
                        onClick={() => updateSetting('dividerStyle', div.id)}
                        className={`py-2 text-xs font-medium rounded-lg border transition-colors ${
                          settings.dividerStyle === div.id
                            ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 font-bold'
                            : 'border-stone-200 dark:border-stone-700 text-stone-600'
                        }`}
                      >
                        {div.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3 pt-2 border-t border-stone-100 dark:border-stone-800 text-xs">
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-stone-700 dark:text-stone-300">段落首行缩进两字符 (2em)</span>
                    <input
                      type="checkbox"
                      checked={settings.indent}
                      onChange={(e) => updateSetting('indent', e.target.checked)}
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
                    <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">署名作者</label>
                    <input
                      type="text"
                      value={settings.authorName}
                      onChange={(e) => updateSetting('authorName', e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">公众号账号名</label>
                    <input
                      type="text"
                      value={settings.accountName}
                      onChange={(e) => updateSetting('accountName', e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none"
                    />
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Right Preview (7 cols): Viewport-fit Phone Frame */}
        <div className="lg:col-span-7 flex items-center justify-center min-h-[540px] lg:min-h-0 lg:h-full overflow-hidden">
          <div className="w-full max-w-[380px] h-full max-h-[670px] bg-stone-900 p-2.5 rounded-[40px] shadow-xl border-4 border-stone-800 flex flex-col">
            <div className="w-full flex-1 min-h-0 rounded-[32px] overflow-hidden bg-white text-stone-900 border border-stone-200 flex flex-col">
              <div className="bg-white/95 px-5 pt-2.5 pb-1 flex items-center justify-between text-2xs font-semibold text-stone-800 shrink-0">
                <span>09:41</span>
                <div className="w-16 h-3.5 bg-black rounded-full" />
                <span>5G</span>
              </div>

              <div className="bg-stone-50/95 px-4 py-1.5 border-b border-stone-200 flex items-center justify-between text-xs text-stone-800 shrink-0">
                <div className="flex items-center gap-1">
                  <ChevronLeft className="w-4 h-4" />
                  <span className="font-medium text-2xs">微信</span>
                </div>
                <div className="font-medium truncate max-w-[150px] text-xs">
                  {settings.accountName || '市井小说家'}
                </div>
                <MoreHorizontal className="w-4 h-4 text-stone-600" />
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4 selection:bg-amber-100">
                <div>
                  <h1 className="text-lg font-bold font-editorial-serif text-stone-900 leading-snug">
                    {draft.title || currentProject.title}
                  </h1>
                  <div className="mt-2 flex items-center justify-between text-2xs text-stone-500">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-amber-700">{settings.authorName || '老陈'}</span>
                      <span>{settings.accountName || '市井小说家'}</span>
                    </div>
                    <span className="px-2 py-0.5 bg-blue-50 text-blue-600 rounded font-medium">关注</span>
                  </div>
                </div>

                {settings.showCoverInBody && coverImage?.generatedImageUrl && (
                  <img
                    src={coverImage.generatedImageUrl}
                    alt="封面"
                    className="w-full h-auto rounded-lg object-cover"
                  />
                )}

                <div
                  className={`space-y-3.5 font-editorial-serif ${
                    settings.fontSize === '15px'
                      ? 'text-[15px]'
                      : settings.fontSize === '17px'
                      ? 'text-[17px]'
                      : 'text-[16px]'
                  }`}
                  style={{ lineHeight: settings.lineHeight }}
                >
                  {blocks.map((block, idx) => {
                    const shouldInsertIll = (idx === 3 || idx === 8) && articleIllustrations.length > 0;
                    const ill = shouldInsertIll ? articleIllustrations[idx === 3 ? 0 : 1] : null;
                    return (
                      <React.Fragment key={idx}>
                        {block.type === 'code' && (
                          <pre className="bg-stone-900 text-stone-100 p-3 rounded-lg text-xs font-mono leading-relaxed whitespace-pre-wrap break-words">
                            {block.text}
                          </pre>
                        )}
                        {block.type === 'heading' && (
                          <h2 className="text-base font-bold text-amber-800 pt-1">{block.text}</h2>
                        )}
                        {block.type === 'quote' && (
                          <blockquote className="p-2.5 bg-amber-50/70 border-l-2 border-amber-600 text-xs text-stone-700 leading-relaxed rounded-r">
                            {renderInlineSegments(block.text)}
                          </blockquote>
                        )}
                        {block.type === 'list' && (
                          <p className="text-stone-800 pl-2">{renderInlineSegments(block.text)}</p>
                        )}
                        {block.type === 'paragraph' && (
                          <p
                            className="text-stone-800 text-justify tracking-wide"
                            style={{ textIndent: settings.indent ? '2em' : '0' }}
                          >
                            {renderInlineSegments(block.text)}
                          </p>
                        )}

                        {ill?.generatedImageUrl && (
                          <div className="my-4 text-center">
                            <img
                              src={ill.generatedImageUrl}
                              alt={ill.sceneDescription}
                              className="rounded-lg w-full object-cover"
                            />
                            <p className="text-2xs text-stone-400 mt-1 italic">{ill.sceneDescription}</p>
                          </div>
                        )}

                        {idx === Math.floor(blocks.length / 2) && settings.dividerStyle !== 'none' && (
                          <div className="my-4 text-center text-xs text-stone-400">
                            {settings.dividerStyle === 'hairline' && (
                              <div className="w-16 h-px bg-stone-300 mx-auto" />
                            )}
                            {settings.dividerStyle === 'asterisk' && <span>* * *</span>}
                            {settings.dividerStyle === 'diamond' && <span>◆ ◆ ◆</span>}
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>

                {currentProject.publishAudit?.interactiveQuestion && (
                  <div className="p-3 bg-amber-50/70 border-l-2 border-amber-600 rounded-r-lg text-xs space-y-1">
                    <span className="font-bold text-amber-900 block">✦ 读者互动：</span>
                    <p className="text-stone-700 leading-relaxed">{currentProject.publishAudit.interactiveQuestion}</p>
                  </div>
                )}

                <div className="pt-3 border-t border-dashed border-stone-200 text-center text-2xs text-stone-400 leading-relaxed">
                  {disclaimerText}
                </div>

                <div className="pt-4 pb-2 flex items-center justify-between text-2xs text-stone-400 border-t border-stone-100">
                  <span>阅读 10万+</span>
                  <div className="flex items-center gap-3">
                    <span className="flex items-center gap-1"><ThumbsUp className="w-3 h-3" />2384</span>
                    <span className="flex items-center gap-1"><Heart className="w-3 h-3" />920</span>
                    <Share2 className="w-3 h-3" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
