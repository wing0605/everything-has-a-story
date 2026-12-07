import React, { useState, useMemo } from 'react';
import { useStory } from '../../context/StoryContext';
import { WeChatTheme } from '../../types/story';
import { generateWeChatInlineHtml, parseMarkdownBlocks } from '../../utils/wechatHtmlGenerator';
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
  Image as ImageIcon,
  Info,
} from 'lucide-react';

export const Module4WeChatStyler: React.FC = () => {
  const { currentProject, updateProject, setActiveStep } = useStory();
  const settings = currentProject.layoutSettings;
  const draft = currentProject.storyDraft;
  const illustrations = currentProject.illustrations || [];

  const [leftTab, setLeftTab] = useState<'theme' | 'params' | 'images'>('theme');
  const [copySuccess, setCopySuccess] = useState(false);
  const [copyHtmlCode, setCopyHtmlCode] = useState(false);

  const themeOptions: { id: WeChatTheme; name: string; desc: string; swatch: string }[] = [
    {
      id: 'warm-paper',
      name: '深夜暖黄纸质书风',
      desc: '仿手工纸与古籍书页，温润耐看，适合故事长篇阅读',
      swatch: '#B45309',
    },
    {
      id: 'magazine-mono',
      name: '杂志极简黑灰风',
      desc: '现代独立杂志排版，黑白对比克制，适合AI教程与理财专栏',
      swatch: '#111111',
    },
    {
      id: 'literary-clean',
      name: '清新文艺留白风',
      desc: '开阔行间距与青黛点缀，适合修仙、微奇幻与随笔',
      swatch: '#0F766E',
    },
  ];

  // Single source of truth: phone preview renders the exact same inline HTML exported to WeChat
  const generatedHtml = useMemo(
    () => generateWeChatInlineHtml(currentProject),
    [currentProject]
  );

  const blocks = useMemo(() => parseMarkdownBlocks(draft.content || ''), [draft.content]);
  const articleIllustrations = illustrations.filter((ill) => ill.type === 'article');
  const hasBase64Image = illustrations.some((ill) => ill.generatedImageUrl?.startsWith('data:image/'));

  const handleCopyRichText = async () => {
    const plainText = `${draft.title}\n\n${draft.content}`;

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

  const updateSetting = <K extends keyof typeof settings>(key: K, value: (typeof settings)[K]) => {
    updateProject((prev) => ({
      ...prev,
      layoutSettings: {
        ...prev.layoutSettings,
        [key]: value,
      },
    }));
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
    <div className="flex flex-col gap-3 lg:h-full min-h-0">
      {/* Compact Top Bar */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 px-4 py-2.5 rounded-xl shadow-2xs flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100 font-editorial-serif truncate">
            微信公众号所见即所得排版与拟真手机预览
          </h2>
          <p className="text-2xs text-stone-500 truncate">
            预览与导出完全一致 · 支持表格、斜体、删除线、外链自动转微信脚注与自定义插图位置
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

            <button
              onClick={() => setLeftTab('images')}
              className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
                leftTab === 'images'
                  ? 'border-amber-600 text-amber-800 dark:text-amber-300'
                  : 'border-transparent text-stone-500'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>插图位置</span>
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
            {leftTab === 'theme' && (
              <>
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-stone-700 dark:text-stone-300">排版主题风格</div>
                  {themeOptions.map((th) => {
                    const isSelected = settings.theme === th.id;
                    return (
                      <button
                        key={th.id}
                        onClick={() => updateSetting('theme', th.id)}
                        className={`w-full p-3 rounded-xl border text-left transition-all flex items-start gap-3 ${
                          isSelected
                            ? 'border-amber-600 bg-amber-50/40 dark:bg-amber-950/20 ring-1 ring-amber-600/20'
                            : 'border-stone-200 dark:border-stone-800 hover:border-stone-300 bg-stone-50/40 dark:bg-stone-800/40'
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-full shrink-0 mt-0.5 border border-black/10"
                          style={{ backgroundColor: th.swatch }}
                        />
                        <div>
                          <div className="text-xs font-bold text-stone-900 dark:text-stone-100">{th.name}</div>
                          <p className="mt-0.5 text-2xs text-stone-500 dark:text-stone-400">{th.desc}</p>
                        </div>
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
            )}

            {leftTab === 'params' && (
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
                    <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                      署名作者（微信上限 16 字）
                    </label>
                    <input
                      type="text"
                      value={settings.authorName}
                      onChange={(e) => updateSetting('authorName', e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none"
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
                      className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none"
                    />
                  </div>
                </div>
              </>
            )}

            {leftTab === 'images' && (
              <div className="space-y-3">
                <div className="p-3 rounded-lg bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-800 text-2xs text-stone-500 leading-relaxed flex items-start gap-2">
                  <Info className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    可在下方指定每张内文插图插在哪一段之后；也可直接在正文中独占一行输入 <code className="font-mono text-amber-700">[插图1]</code>、<code className="font-mono text-amber-700">[插图2]</code> 精准定位。
                  </span>
                </div>

                {articleIllustrations.length === 0 ? (
                  <p className="text-xs text-stone-400 py-4 text-center">暂无内文插图，请先在模块 03 生成或添加。</p>
                ) : (
                  articleIllustrations.map((ill, idx) => (
                    <div
                      key={ill.id}
                      className="p-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/40 dark:bg-stone-800/30 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                          插图 {idx + 1} · {ill.placement}
                        </span>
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
                    提示：检测到部分图片为 Base64 格式，直接复制粘贴到微信后台可能被过滤。建议前往模块 05 使用「一键推送微信草稿箱」自动转存微信素材库，或下载原图手动上传。
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Preview (7 cols): Exact WYSIWYG Phone Frame */}
        <div className="lg:col-span-7 flex items-center justify-center min-h-[540px] lg:min-h-0 lg:h-full overflow-hidden">
          <div className="w-full max-w-[388px] h-full max-h-[680px] bg-stone-900 p-2.5 rounded-[40px] shadow-xl border-4 border-stone-800 flex flex-col">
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
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
