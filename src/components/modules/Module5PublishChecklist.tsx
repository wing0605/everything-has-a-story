import React, { useState } from 'react';
import { useStory } from '../../context/StoryContext';
import { STYLE_MODES } from '../../data/defaultData';
import { generateWeChatInlineHtml } from '../../utils/wechatHtmlGenerator';
import JSZip from 'jszip';
import {
  ShieldCheck,
  FileArchive,
  Copy,
  Check,
  FileText,
  RotateCw,
  Share2,
  MessageSquare,
  CheckCircle2,
  AlertCircle,
  Archive,
  BookOpen,
  GitBranch,
} from 'lucide-react';

export const Module5PublishChecklist: React.FC<{ onOpenGitHubSync?: () => void }> = ({
  onOpenGitHubSync,
}) => {
  const { currentProject, updateProject, exportProjectJson, apiConfig } = useStory();
  const currentMode = currentProject.styleMode || 'urban_realism';
  const modeMeta = STYLE_MODES[currentMode];
  const draft = currentProject.storyDraft;
  const audit = currentProject.publishAudit;

  const [isAuditing, setIsAuditing] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [isZipping, setIsZipping] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleRunAudit = async () => {
    if (!draft.content) {
      setAuditError('请先在模块二中完成正文撰写');
      return;
    }

    setIsAuditing(true);
    setAuditError(null);

    try {
      const res = await fetch('/api/pre-publish-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storyTitle: draft.title,
          storyContent: draft.content,
          prototypeIncident:
            currentProject.trendSource.selectedTrend?.summary ||
            currentProject.trendSource.manualText,
          styleMode: currentMode,
          apiConfig,
        }),
      });

      const data = await res.json();
      if (data.success && data.audit) {
        updateProject((prev) => ({
          ...prev,
          publishAudit: data.audit,
        }));
      } else {
        setAuditError(data.error || '发布体检未能生成');
      }
    } catch {
      setAuditError('网络异常，请重试');
    } finally {
      setIsAuditing(false);
    }
  };

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleApplyTitle = (newTitle: string) => {
    if (!newTitle) return;
    updateProject((prev) => ({
      ...prev,
      title: newTitle,
      storyDraft: {
        ...prev.storyDraft,
        title: newTitle,
      },
    }));
  };

  const handleDownloadFullZip = async () => {
    setIsZipping(true);
    try {
      const zip = new JSZip();
      const folderName = `${draft.title || '发布包'}_${new Date().toISOString().slice(0, 10)}`;
      const folder = zip.folder(folderName) || zip;

      const mdContent = `# ${draft.title}\n\n**体裁模式**：${modeMeta.name}\n**作者**：${currentProject.layoutSettings.authorName || '老陈'}\n**字数**：${draft.wordCount} 字\n\n---\n\n${draft.content}\n\n---\n\n> 读者互动：${audit?.interactiveQuestion || '欢迎在评论区分享你的想法'}`;
      folder.file('正文.md', mdContent);
      folder.file('公众号排版.html', generateWeChatInlineHtml(currentProject));

      const promptsTxt = (currentProject.illustrations || [])
        .map(
          (ill, i) =>
            `【${ill.type === 'cover' ? '封面' : `插图${i}`}】${ill.placement}\n画面焦点：${ill.sceneDescription}\n比例：${ill.aspectRatio}\n中文提示词：${ill.promptZh}\n英文生图Prompt：${ill.promptEn}\n----------------------------------`
        )
        .join('\n\n');
      folder.file('配图提示词与清单.txt', promptsTxt);

      const metaTxt = `【创作模式】${modeMeta.name}
【备选标题】
1. 叙事型：${audit?.titles?.narrative || draft.title}
2. 共鸣型：${audit?.titles?.emotional || draft.title}
3. 悬念/干货型：${audit?.titles?.suspense || draft.title}

【公众号转发摘要 (120字内)】
${audit?.digest || '（请在工作台生成摘要）'}

【文末读者互动话术】
${audit?.interactiveQuestion || '（暂无）'}

【发布合规自检】
${(audit?.complianceTips || []).map((t, i) => `${i + 1}. ${t}`).join('\n')}
`;
      folder.file('发布物料与合规备忘.txt', metaTxt);
      folder.file('project.json', JSON.stringify(currentProject, null, 2));

      const imgFolder = folder.folder('配图素材');
      if (imgFolder && currentProject.illustrations) {
        for (const ill of currentProject.illustrations) {
          if (ill.generatedImageUrl && ill.generatedImageUrl.startsWith('data:image/')) {
            const matches = ill.generatedImageUrl.match(/^data:image\/([a-zA-Z]+);base64,(.+)$/);
            if (matches && matches[2]) {
              const ext = matches[1] === 'jpeg' ? 'jpg' : matches[1];
              imgFolder.file(`${ill.id}.${ext}`, matches[2], { base64: true });
            }
          }
        }
      }

      const content = await zip.generateAsync({ type: 'blob' });
      const downloadUrl = URL.createObjectURL(content);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `${folderName}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(downloadUrl);
    } catch (err) {
      console.error('Failed to create zip package:', err);
    } finally {
      setIsZipping(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 lg:h-full min-h-0">
      {/* Compact Top Bar */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 px-4 py-2.5 rounded-xl shadow-2xs flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100 font-editorial-serif truncate">
            发布清单、合规自检与归档同步
          </h2>
          <p className="text-2xs text-stone-500 truncate">
            {modeMeta.name} · 备选标题、120字转发摘要、文末互动与 GitHub 私有库归档
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            onClick={handleRunAudit}
            disabled={isAuditing}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <RotateCw className={`w-3.5 h-3.5 ${isAuditing ? 'animate-spin' : ''}`} />
            <span>{isAuditing ? '体检中...' : '生成/刷新发布体检'}</span>
          </button>

          {onOpenGitHubSync && (
            <button
              onClick={onOpenGitHubSync}
              className="flex items-center gap-1.5 px-3.5 py-1.5 border border-stone-200 dark:border-stone-700 hover:border-amber-500 text-stone-800 dark:text-stone-200 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <GitBranch className="w-3.5 h-3.5 text-amber-600" />
              <span>推送 GitHub 私有库</span>
            </button>
          )}

          <button
            onClick={handleDownloadFullZip}
            disabled={isZipping}
            className="flex items-center gap-1.5 px-4 py-1.5 bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 text-white rounded-lg text-xs font-bold transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <FileArchive className={`w-3.5 h-3.5 ${isZipping ? 'animate-spin' : ''}`} />
            <span>{isZipping ? '打包中...' : '打包下载 ZIP'}</span>
          </button>
        </div>
      </div>

      {auditError && (
        <div className="p-2.5 bg-rose-50 dark:bg-rose-950/20 text-rose-800 dark:text-rose-300 text-xs rounded-xl border border-rose-200 dark:border-rose-900 flex items-center gap-2 shrink-0">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{auditError}</span>
        </div>
      )}

      {/* Scrollable Inner Workspace */}
      <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {/* Card 1: 3 Titles */}
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between pb-2 border-b border-stone-100 dark:border-stone-800">
              <h3 className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-amber-600" />
                <span>3 种风格备选标题</span>
              </h3>
              <span className="text-2xs text-stone-400">可设为主标题或复制</span>
            </div>

            {[
              { key: 'title-a', label: 'A. 叙事留白型', val: audit?.titles?.narrative || draft.title },
              { key: 'title-b', label: 'B. 情绪共鸣型', val: audit?.titles?.emotional || '点击上方生成情绪共鸣标题' },
              { key: 'title-c', label: 'C. 细节悬念型', val: audit?.titles?.suspense || '点击上方生成细节悬念标题' },
            ].map((item) => (
              <div
                key={item.key}
                className="p-2.5 bg-stone-50 dark:bg-stone-800/50 rounded-lg border border-stone-200/60 dark:border-stone-800 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <span className="text-2xs font-semibold text-amber-700 dark:text-amber-400 block">
                    {item.label}
                  </span>
                  <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 font-editorial-serif truncate">
                    {item.val}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => handleApplyTitle(item.val)}
                    className="px-2 py-0.5 text-2xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded hover:border-amber-500 text-stone-700 dark:text-stone-300"
                  >
                    设为主标题
                  </button>
                  <button
                    onClick={() => handleCopy(item.val, item.key)}
                    className="p-1 text-stone-400 hover:text-amber-600"
                  >
                    {copiedKey === item.key ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Card 2: Digest + Interactive Question */}
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 shadow-2xs space-y-3">
            <div>
              <div className="flex items-center justify-between pb-1.5">
                <h3 className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                  <Share2 className="w-3.5 h-3.5 text-amber-600" />
                  <span>转发分享摘要（{(audit?.digest || '').length}字）</span>
                </h3>
                <button
                  onClick={() => handleCopy(audit?.digest || '', 'digest')}
                  className="text-2xs font-medium text-amber-600 hover:underline flex items-center gap-1"
                >
                  {copiedKey === 'digest' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedKey === 'digest' ? '已复制' : '复制摘要'}</span>
                </button>
              </div>
              <div className="p-3 bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-900/40 rounded-lg text-xs text-stone-800 dark:text-stone-200 leading-relaxed font-editorial-serif">
                {audit?.digest || '（点击上方“生成/刷新发布体检”获取专属摘要）'}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between pb-1.5">
                <h3 className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-amber-600" />
                  <span>文末自然互动提问</span>
                </h3>
                <button
                  onClick={() => handleCopy(audit?.interactiveQuestion || '', 'question')}
                  className="text-2xs font-medium text-amber-600 hover:underline flex items-center gap-1"
                >
                  {copiedKey === 'question' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedKey === 'question' ? '已复制' : '复制提问'}</span>
                </button>
              </div>
              <div className="p-3 bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-800 rounded-lg text-xs text-stone-700 dark:text-stone-300 leading-relaxed font-editorial-serif">
                {audit?.interactiveQuestion || '（点击上方按钮生成文末互动提问）'}
              </div>
            </div>
          </div>
        </div>

        {/* Compliance + Quick Local Exports */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
          <div className="lg:col-span-7 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between pb-1.5 border-b border-stone-100 dark:border-stone-800">
              <h3 className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>{modeMeta.shortLabel}发布合规与避坑自检</span>
              </h3>
            </div>
            <div className="space-y-2 text-xs">
              {(audit?.complianceTips || [
                '核对文中人名、机构名、具体商业主体是否已做虚构化或脱敏处理。',
                '若涉及理财收益或实操AI工具，请确认文中已附带风险边界与实测时效声明。',
                '文末排版模块已内置对应风格的免责声明。',
              ]).map((tip, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2 p-2.5 bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/30 rounded-lg text-emerald-900 dark:text-emerald-200"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{tip}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 shadow-2xs space-y-2.5">
            <h3 className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5 pb-1.5 border-b border-stone-100 dark:border-stone-800">
              <Archive className="w-3.5 h-3.5 text-amber-600" />
              <span>单项本地归档导出</span>
            </h3>

            <button
              onClick={() => {
                const blob = new Blob([draft.content], { type: 'text/markdown;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${draft.title || 'story'}.md`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="w-full p-2.5 bg-stone-50 dark:bg-stone-800 rounded-lg border border-stone-200 dark:border-stone-700 hover:border-amber-500 text-left flex items-center gap-2.5"
            >
              <FileText className="w-4 h-4 text-amber-600 shrink-0" />
              <div>
                <span className="text-xs font-semibold text-stone-900 dark:text-stone-100 block">导出正文 Markdown (.md)</span>
                <span className="text-2xs text-stone-400">纯净文本格式</span>
              </div>
            </button>

            <button
              onClick={() => {
                const html = generateWeChatInlineHtml(currentProject);
                const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${draft.title || 'story'}_wechat.html`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="w-full p-2.5 bg-stone-50 dark:bg-stone-800 rounded-lg border border-stone-200 dark:border-stone-700 hover:border-amber-500 text-left flex items-center gap-2.5"
            >
              <Share2 className="w-4 h-4 text-teal-600 shrink-0" />
              <div>
                <span className="text-xs font-semibold text-stone-900 dark:text-stone-100 block">导出公众号内联 (.html)</span>
                <span className="text-2xs text-stone-400">全样式单页文件</span>
              </div>
            </button>

            <button
              onClick={exportProjectJson}
              className="w-full p-2.5 bg-stone-50 dark:bg-stone-800 rounded-lg border border-stone-200 dark:border-stone-700 hover:border-amber-500 text-left flex items-center gap-2.5"
            >
              <Archive className="w-4 h-4 text-indigo-600 shrink-0" />
              <div>
                <span className="text-xs font-semibold text-stone-900 dark:text-stone-100 block">导出工程全量快照 (.json)</span>
                <span className="text-2xs text-stone-400">可导入或同步还原</span>
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
