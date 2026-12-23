import React, { useState, useMemo, useEffect } from 'react';
import { useStory } from '../../context/StoryContext';
import { STYLE_MODES } from '../../data/defaultData';
import { generateWeChatInlineHtml } from '../../utils/wechatHtmlGenerator';
import {
  scanWeChatSensitiveWords,
  checkWeChatHardLimits,
} from '../../utils/sensitiveWordScanner';
import JSZip from 'jszip';
import {
  ShieldCheck,
  ShieldAlert,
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
  Send,
  Hash,
  Search,
  ExternalLink,
  Download,
  Sparkles,
  Clock,
  BarChart3,
} from 'lucide-react';
import { generateAndSaveTextCover } from '../../utils/textCoverGenerator';
import { buildAutoDigest } from '../../utils/documentParser';
import { getFreshPublishAudit, hashArticleContent } from '../../utils/publishAuditSync';
import { exportCroppedCoverImage, resolveActiveCoverCrops } from '../../utils/coverCrop';

const GOLDEN_WINDOWS = [
  { id: 'morning', label: '早通勤 07:30-08:30', hint: '职场 / 资讯 / 认知类' },
  { id: 'noon', label: '午休 12:00-13:00', hint: '轻故事 / 干货工具类' },
  { id: 'evening', label: '晚间主峰 20:00-21:30', hint: '全品类黄金主时段' },
  { id: 'late', label: '深夜 22:00-23:00', hint: '情感随笔 / 深度长文' },
];

const COLD_START_ITEMS = [
  { id: 'phone_preview', label: '微信后台「发送预览到手机」实机核对换行与封面' },
  { id: 'original_claim', label: '勾选原创声明、赞赏与文末合集标签' },
  { id: 'pin_comment', label: '发布后 5 分钟内自留首条引导评论并置顶' },
  { id: 'seed_share', label: '发布后 15 分钟内分发至朋友圈与核心读者群' },
];

export const Module5PublishChecklist: React.FC<{
  onOpenGitHubSync?: () => void;
  onOpenWeChatPush?: () => void;
}> = ({ onOpenGitHubSync, onOpenWeChatPush }) => {
  const { currentProject, updateProject, exportProjectJson, apiConfig, isProMode } = useStory();
  const currentMode = currentProject.styleMode || 'urban_realism';
  const modeMeta = STYLE_MODES[currentMode];
  const draft = currentProject.storyDraft;
  const audit = useMemo(() => getFreshPublishAudit(currentProject), [currentProject]);
  const effectiveDigest = useMemo(
    () => (audit?.digest || '').trim() || buildAutoDigest(draft.content || '', 112),
    [audit?.digest, draft.content]
  );
  const settings = currentProject.layoutSettings;
  const wechatDraft = currentProject.wechatDraft;
  const review = currentProject.postPublishReview || {};

  const [isAuditing, setIsAuditing] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [isZipping, setIsZipping] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [doneSteps, setDoneSteps] = useState<{ title?: boolean; cover?: boolean; body?: boolean; digest?: boolean }>({});

  const markDone = (step: keyof typeof doneSteps) => {
    setDoneSteps((prev) => ({ ...prev, [step]: true }));
  };

  const handleCopyRichBodyHere = async () => {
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
        await navigator.clipboard.writeText(html);
      }
      setCopiedKey('rich-body');
      markDone('body');
      setTimeout(() => setCopiedKey(null), 2500);
    } catch {
      await navigator.clipboard.writeText(html);
      setCopiedKey('rich-body');
      markDone('body');
      setTimeout(() => setCopiedKey(null), 2500);
    }
  };

  const handleDownloadQuickCover = async () => {
    const existingCoverUrl = (currentProject.illustrations || []).find(
      (i) => i.type === 'cover' && i.generatedImageUrl
    )?.generatedImageUrl;

    if (existingCoverUrl) {
      const activeCrops = resolveActiveCoverCrops(wechatDraft, existingCoverUrl);
      try {
        await exportCroppedCoverImage(
          existingCoverUrl,
          900,
          383,
          draft.title || currentProject.title || '公众号封面',
          {
            cropStr: activeCrops.picCrop235_1,
            focusY: wechatDraft?.coverFocusY || 'center',
          }
        );
        markDone('cover');
        return;
      } catch {
        // Fallback to direct download if cross-origin canvas export is blocked
      }
    }

    let coverUrl = existingCoverUrl;
    if (!coverUrl) {
      coverUrl = await generateAndSaveTextCover({
        title: draft.title || currentProject.title,
        subtitle: effectiveDigest.slice(0, 22),
        tag: modeMeta.shortLabel,
        author: settings.authorName,
        templateId: 'warm_paper',
      });
    }
    if (!coverUrl) return;
    const a = document.createElement('a');
    a.href = coverUrl;
    a.download = `${draft.title || '公众号封面'}_900x383.jpg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    markDone('cover');
  };

  // Live server-side WeChat env readiness check
  const [weChatEnvConfigured, setWeChatEnvConfigured] = useState(false);
  const [weChatMaskedAppId, setWeChatMaskedAppId] = useState('');

  useEffect(() => {
    fetch('/api/wechat/status')
      .then((r) => r.json())
      .then((d) => {
        setWeChatEnvConfigured(Boolean(d?.configured));
        setWeChatMaskedAppId(d?.maskedAppId || '');
      })
      .catch(() => {});
  }, []);

  const updateReview = (patch: Partial<NonNullable<typeof currentProject.postPublishReview>>) => {
    updateProject((prev) => ({
      ...prev,
      postPublishReview: {
        ...(prev.postPublishReview || {}),
        ...patch,
      },
    }));
  };

  const toggleColdStart = (id: string) => {
    const currentChecks = review.coldStartChecks || {};
    updateReview({
      coldStartChecks: {
        ...currentChecks,
        [id]: !currentChecks[id],
      },
    });
  };

  const sensitiveHits = useMemo(
    () => scanWeChatSensitiveWords(`${draft.title}\n${effectiveDigest}\n${draft.content}`),
    [draft.title, draft.content, effectiveDigest]
  );

  const limits = useMemo(
    () =>
      checkWeChatHardLimits({
        title: draft.title || currentProject.title,
        author: settings.authorName || '',
        digest: effectiveDigest,
        content: draft.content || '',
      }),
    [draft.title, currentProject.title, settings.authorName, effectiveDigest, draft.content]
  );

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
          publishAudit: {
            ...data.audit,
            sourceTitle: (prev.storyDraft.title || prev.title || '').trim(),
            sourceContentHash: hashArticleContent(prev.storyDraft.content || ''),
            isAutoGenerated: false,
          },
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

      const mdContent = `# ${draft.title}\n\n**体裁模式**：${modeMeta.name}\n**作者**：${
        settings.authorName || '老陈'
      }\n**字数**：${draft.wordCount} 字\n\n---\n\n${draft.content}\n\n---\n\n> 读者互动：${
        audit?.interactiveQuestion || '欢迎在评论区分享你的想法'
      }`;
      folder.file('正文.md', mdContent);
      folder.file('公众号排版.html', generateWeChatInlineHtml(currentProject));

      const promptsTxt = (currentProject.illustrations || [])
        .map(
          (ill, i) =>
            `【${ill.type === 'cover' ? '封面' : `插图${i}`}】${ill.placement}\n画面焦点：${
              ill.sceneDescription
            }\n比例：${ill.aspectRatio}\n中文提示词：${ill.promptZh}\n英文生图Prompt：${
              ill.promptEn
            }\n----------------------------------`
        )
        .join('\n\n');
      folder.file('配图提示词与清单.txt', promptsTxt);

      const metaTxt = `【创作模式】${modeMeta.name}
【备选标题】
1. 叙事型：${audit?.titles?.narrative || draft.title}
2. 共鸣型：${audit?.titles?.emotional || draft.title}
3. 悬念/干货型：${audit?.titles?.suspense || draft.title}

【公众号转发摘要 (120字内)】
${effectiveDigest || '（请在工作台生成摘要）'}

【微信搜一搜 SEO 核心词】
${(audit?.seoKeywords || []).join('、') || '（暂无）'}

【推荐话题标签】
${(audit?.topicTags || []).map((t) => `#${t}`).join(' ') || '（暂无）'}

【文末读者互动话术】
${audit?.interactiveQuestion || '（暂无）'}

【发布合规自检】
${(audit?.complianceTips || []).map((t, i) => `${i + 1}. ${t}`).join('\n')}
`;
      folder.file('发布物料与合规备忘.txt', metaTxt);
      folder.file('project.json', JSON.stringify(currentProject, null, 2));

      // Pack ALL images: DataURL, /local-images/*, /src/assets/*, and remote URLs
      const imgFolder = folder.folder('配图素材');
      if (imgFolder && currentProject.illustrations) {
        for (const ill of currentProject.illustrations) {
          const url = ill.generatedImageUrl;
          if (!url) continue;
          if (url.startsWith('data:image/')) {
            const matches = url.match(/^data:image\/([a-zA-Z0-9.+-]+);base64,(.+)$/);
            if (matches && matches[2]) {
              const ext = matches[1] === 'jpeg' ? 'jpg' : matches[1];
              imgFolder.file(`${ill.id}.${ext}`, matches[2], { base64: true });
            }
          } else {
            try {
              const res = await fetch(url);
              if (res.ok) {
                const blob = await res.blob();
                const ext = blob.type.includes('png')
                  ? 'png'
                  : blob.type.includes('webp')
                  ? 'webp'
                  : 'jpg';
                imgFolder.file(`${ill.id}.${ext}`, blob);
              }
            } catch (e) {
              console.warn(`Skipped packing image ${ill.id}:`, e);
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
    <div className="flex flex-col gap-3 desk:h-full min-h-0">
      {/* Compact Top Bar */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 px-3 sm:px-4 py-2.5 rounded-xl shadow-2xs flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100 font-editorial-serif truncate">
            发布体检、搜一搜 SEO、合规扫描与草稿箱直推
          </h2>
          <p className="text-2xs text-stone-500 truncate">
            {modeMeta.name} · 微信硬红线检查、敏感词扫描、一键推公众号草稿箱与 ZIP 打包
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {onOpenWeChatPush && (
            <button
              onClick={onOpenWeChatPush}
              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{wechatDraft?.mediaId ? '覆盖更新微信草稿' : '一键推送微信草稿箱'}</span>
            </button>
          )}

          <button
            onClick={handleRunAudit}
            disabled={isAuditing}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <RotateCw className={`w-3.5 h-3.5 ${isAuditing ? 'animate-spin' : ''}`} />
            <span>{isAuditing ? '体检中...' : '生成/刷新发布体检'}</span>
          </button>

          {isProMode && onOpenGitHubSync && (
            <button
              onClick={onOpenGitHubSync}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-stone-200 dark:border-stone-700 hover:border-amber-500 text-stone-800 dark:text-stone-200 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <GitBranch className="w-3.5 h-3.5 text-amber-600" />
              <span>Git 归档</span>
            </button>
          )}

          <button
            onClick={handleDownloadFullZip}
            disabled={isZipping}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 text-white rounded-lg text-xs font-bold transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <FileArchive className={`w-3.5 h-3.5 ${isZipping ? 'animate-spin' : ''}`} />
            <span>{isZipping ? '打包中...' : '打包 ZIP'}</span>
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
      <div className="desk:flex-1 min-h-0 desk:overflow-y-auto space-y-3 pr-0.5">
        {/* Primary Action Hero: One-Click WeChat Draft Box Sync */}
        <div className="bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-900/60 rounded-xl p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Send className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="font-bold text-emerald-950 dark:text-emerald-200">
                微信公众号草稿箱一键直推
              </span>
              <span className="text-emerald-300 dark:text-emerald-800">·</span>
              <span className="font-mono text-2xs text-emerald-800 dark:text-emerald-300">
                {weChatEnvConfigured
                  ? `服务端已配置 (${weChatMaskedAppId})`
                  : '待在 .env 配置公众号凭证'}
              </span>
            </div>
            <p className="text-2xs text-emerald-900/80 dark:text-emerald-300/80 leading-relaxed">
              {wechatDraft?.mediaId
                ? `已关联草稿 media_id: ${wechatDraft.mediaId}${wechatDraft.lastPushedAt ? ` · 最近同步于 ${wechatDraft.lastPushedAt}` : ''}。修改正文或封面后可直接覆盖更新，不产生重复草稿。`
                : '自动上传 2.35:1/1:1 封面永久素材、将正文所有插图转存微信图床并写入官方草稿箱，推送后直接去微信后台手机预览并群发。'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {wechatDraft?.mediaId && (
              <a
                href="https://mp.weixin.qq.com/"
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-stone-900 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-medium inline-flex items-center gap-1 hover:bg-emerald-50 whitespace-nowrap"
              >
                <span>去公众号后台预览</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            {onOpenWeChatPush && (
              <button
                type="button"
                onClick={onOpenWeChatPush}
                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{wechatDraft?.mediaId ? '打开推送面板 / 覆盖更新' : '配置并推送草稿箱'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Beginner 4-Step Guided WeChat Publish Checklist */}
        <div className="bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/60 rounded-xl p-4 shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-600" />
                <span>新手去微信公众平台发布 · 4 步照做清单</span>
              </h3>
              <p className="text-2xs text-amber-800/80 dark:text-amber-300/80 mt-0.5">
                个人订阅号无需 API 权限，依次点下面 4 个按钮粘贴到微信后台即可完成群发（已完成 {Object.values(doneSteps).filter(Boolean).length}/4 步）
              </p>
            </div>
            <a
              href="https://mp.weixin.qq.com/"
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-stone-900 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-2xs font-semibold inline-flex items-center gap-1 hover:bg-amber-50 shrink-0"
            >
              <span>打开微信公众平台</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => {
                handleCopy(draft.title || currentProject.title, 'step-title');
                markDone('title');
              }}
              className={`p-3 rounded-xl border text-left transition-all space-y-1 ${
                doneSteps.title
                  ? 'border-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30'
                  : 'border-amber-200 dark:border-amber-900/60 bg-white dark:bg-stone-900 hover:border-amber-500'
              }`}
            >
              <div className="flex items-center justify-between text-2xs font-bold">
                <span className="text-amber-700 dark:text-amber-400">第 1 步 · 粘贴标题</span>
                {doneSteps.title ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-stone-400" />
                )}
              </div>
              <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                {copiedKey === 'step-title' ? '已复制标题！' : draft.title || currentProject.title}
              </div>
            </button>

            <button
              type="button"
              onClick={handleDownloadQuickCover}
              className={`p-3 rounded-xl border text-left transition-all space-y-1 ${
                doneSteps.cover
                  ? 'border-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30'
                  : 'border-amber-200 dark:border-amber-900/60 bg-white dark:bg-stone-900 hover:border-amber-500'
              }`}
            >
              <div className="flex items-center justify-between text-2xs font-bold">
                <span className="text-amber-700 dark:text-amber-400">第 2 步 · 上传封面</span>
                {doneSteps.cover ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Download className="w-3.5 h-3.5 text-stone-400" />
                )}
              </div>
              <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                下载 900×383 封面图
              </div>
            </button>

            <button
              type="button"
              onClick={handleCopyRichBodyHere}
              className={`p-3 rounded-xl border text-left transition-all space-y-1 ${
                doneSteps.body
                  ? 'border-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30'
                  : 'border-amber-200 dark:border-amber-900/60 bg-white dark:bg-stone-900 hover:border-amber-500'
              }`}
            >
              <div className="flex items-center justify-between text-2xs font-bold">
                <span className="text-amber-700 dark:text-amber-400">第 3 步 · 粘贴正文</span>
                {doneSteps.body ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-stone-400" />
                )}
              </div>
              <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                {copiedKey === 'rich-body' ? '已复制富文本！去后台 Ctrl+V' : '一键复制排好版的正文'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                handleCopy(effectiveDigest, 'step-digest');
                markDone('digest');
              }}
              className={`p-3 rounded-xl border text-left transition-all space-y-1 ${
                doneSteps.digest
                  ? 'border-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30'
                  : 'border-amber-200 dark:border-amber-900/60 bg-white dark:bg-stone-900 hover:border-amber-500'
              }`}
            >
              <div className="flex items-center justify-between text-2xs font-bold">
                <span className="text-amber-700 dark:text-amber-400">第 4 步 · 粘贴摘要</span>
                {doneSteps.digest ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-stone-400" />
                )}
              </div>
              <div className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                {copiedKey === 'step-digest' ? '已复制摘要！' : '复制 120 字转发摘要'}
              </div>
            </button>
          </div>
        </div>

        {/* Local Instant WeChat Hard Limits & Sensitive Word Scanner */}
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-100 dark:border-stone-800">
            <h3 className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
              {sensitiveHits.length === 0 && limits.titleOk && limits.digestOk && limits.contentOk ? (
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-amber-600" />
              )}
              <span>微信后台硬规范与违禁词实时扫描（零延迟本地校验）</span>
            </h3>
            <div className="flex items-center gap-2 text-2xs font-mono">
              <span className={limits.titleOk ? 'text-emerald-600' : 'text-rose-600 font-bold'}>
                标题 {limits.titleLength}/64
              </span>
              <span>·</span>
              <span className={limits.authorOk ? 'text-emerald-600' : 'text-rose-600 font-bold'}>
                作者 {limits.authorLength}/16
              </span>
              <span>·</span>
              <span className={limits.digestOk ? 'text-emerald-600' : 'text-rose-600 font-bold'}>
                摘要 {limits.digestLength}/120
              </span>
              <span>·</span>
              <span className={limits.contentOk ? 'text-emerald-600' : 'text-rose-600 font-bold'}>
                正文 {limits.contentLength}/20000
              </span>
            </div>
          </div>

          {sensitiveHits.length === 0 ? (
            <p className="text-2xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>未检出常见广告法极限词、金融保本承诺词、医疗夸大词或诱导转发话术。</span>
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {sensitiveHits.map((hit, i) => (
                <div
                  key={i}
                  className="p-2.5 rounded-lg bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/50 text-2xs space-y-0.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-rose-800 dark:text-rose-300">
                      命中「{hit.word}」× {hit.count}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-200">
                      {hit.category}
                    </span>
                  </div>
                  <p className="text-rose-700/80 dark:text-rose-300/80">{hit.suggestion}</p>
                </div>
              ))}
            </div>
          )}
        </div>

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
              {
                key: 'title-a',
                label: audit?.titles?.narrative ? 'A. 叙事留白型' : 'A. 当前主标题',
                val: audit?.titles?.narrative || draft.title || currentProject.title || '',
                placeholder: '请先在模块 02 输入文章标题',
              },
              {
                key: 'title-b',
                label: 'B. 情绪共鸣型',
                val: audit?.titles?.emotional || '',
                placeholder: '点击上方「生成/刷新发布体检」生成情绪共鸣标题',
              },
              {
                key: 'title-c',
                label: 'C. 细节悬念型',
                val: audit?.titles?.suspense || '',
                placeholder: '点击上方「生成/刷新发布体检」生成细节悬念标题',
              },
            ].map((item) => {
              const hasValue = Boolean(item.val.trim());
              return (
                <div
                  key={item.key}
                  className="p-2.5 bg-stone-50 dark:bg-stone-800/50 rounded-lg border border-stone-200/60 dark:border-stone-800 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="text-2xs font-semibold text-amber-700 dark:text-amber-400 block">
                      {item.label} {hasValue ? `(${item.val.length}字)` : '（待生成）'}
                    </span>
                    <p
                      className={`text-xs font-editorial-serif truncate ${
                        hasValue
                          ? 'font-semibold text-stone-900 dark:text-stone-100'
                          : 'text-stone-400 dark:text-stone-500'
                      }`}
                    >
                      {hasValue ? item.val : item.placeholder}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={!hasValue}
                      onClick={() => handleApplyTitle(item.val)}
                      className="px-2 py-0.5 text-2xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded hover:border-amber-500 text-stone-700 dark:text-stone-300 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      设为主标题
                    </button>
                    <button
                      type="button"
                      disabled={!hasValue}
                      onClick={() => handleCopy(item.val, item.key)}
                      className="p-1 text-stone-400 hover:text-amber-600 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {copiedKey === item.key ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Card 2: Digest + Interactive Question */}
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 shadow-2xs space-y-3">
            <div>
              <div className="flex items-center justify-between pb-1.5 gap-2">
                <h3 className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5 min-w-0">
                  <Share2 className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span className="truncate">转发分享摘要（{effectiveDigest.length}/120字）</span>
                  <span className="text-[10px] font-normal text-stone-400 shrink-0">
                    {audit?.digest && !audit.isAutoGenerated ? 'AI 体检生成' : '当前正文自动提取'}
                  </span>
                </h3>
                <button
                  type="button"
                  disabled={!effectiveDigest}
                  onClick={() => handleCopy(effectiveDigest, 'digest')}
                  className="text-2xs font-medium text-amber-600 hover:underline flex items-center gap-1 shrink-0 disabled:opacity-40"
                >
                  {copiedKey === 'digest' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedKey === 'digest' ? '已复制' : '复制摘要'}</span>
                </button>
              </div>
              <div className="p-3 bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-900/40 rounded-lg text-xs text-stone-800 dark:text-stone-200 leading-relaxed font-editorial-serif">
                {effectiveDigest || '（正文为空，点击上方“生成/刷新发布体检”获取专属摘要）'}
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

        {/* WeChat Search SEO Keywords & Topic Tags */}
        {((audit?.seoKeywords && audit.seoKeywords.length > 0) ||
          (audit?.topicTags && audit.topicTags.length > 0)) && (
          <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 shadow-2xs grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5 text-amber-600" />
                  <span>微信「搜一搜」推荐核心搜索词</span>
                </span>
                <button
                  onClick={() => handleCopy((audit?.seoKeywords || []).join(' '), 'seo')}
                  className="text-2xs text-amber-600 hover:underline flex items-center gap-1"
                >
                  {copiedKey === 'seo' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  <span>复制</span>
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(audit?.seoKeywords || []).map((kw, i) => (
                  <span
                    key={i}
                    className="px-2.5 py-1 rounded-md bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 text-2xs font-medium"
                  >
                    {kw}
                  </span>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                  <Hash className="w-3.5 h-3.5 text-amber-600" />
                  <span>公众号底部话题标签</span>
                </span>
                <button
                  onClick={() =>
                    handleCopy((audit?.topicTags || []).map((t) => `#${t}`).join(' '), 'tags')
                  }
                  className="text-2xs text-amber-600 hover:underline flex items-center gap-1"
                >
                  {copiedKey === 'tags' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  <span>一键复制标签</span>
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(audit?.topicTags || []).map((tag, i) => (
                  <span
                    key={i}
                    className="px-2.5 py-1 rounded-md bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border border-amber-200/70 dark:border-amber-900 text-2xs font-semibold"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Compliance + Quick Local Exports */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5">
          <div className="xl:col-span-7 min-w-0 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between pb-1.5 border-b border-stone-100 dark:border-stone-800">
              <h3 className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>{modeMeta.shortLabel}发布合规与避坑自检</span>
              </h3>
            </div>
            <div className="space-y-2 text-xs">
              {(
                audit?.complianceTips || [
                  '核对文中人名、机构名、具体商业主体是否已做虚构化或脱敏处理。',
                  '若涉及理财收益或实操AI工具，请确认文中已附带风险边界与实测时效声明。',
                  '文末排版模块已内置对应风格的免责声明。',
                ]
              ).map((tip, idx) => (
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

          <div className="xl:col-span-5 min-w-0 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 shadow-2xs space-y-2.5">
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
                <span className="text-xs font-semibold text-stone-900 dark:text-stone-100 block">
                  导出正文 Markdown (.md)
                </span>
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
                <span className="text-xs font-semibold text-stone-900 dark:text-stone-100 block">
                  导出公众号内联 (.html)
                </span>
                <span className="text-2xs text-stone-400">全样式单页文件</span>
              </div>
            </button>

            <button
              onClick={exportProjectJson}
              className="w-full p-2.5 bg-stone-50 dark:bg-stone-800 rounded-lg border border-stone-200 dark:border-stone-700 hover:border-amber-500 text-left flex items-center gap-2.5"
            >
              <Archive className="w-4 h-4 text-indigo-600 shrink-0" />
              <div>
                <span className="text-xs font-semibold text-stone-900 dark:text-stone-100 block">
                  导出工程全量快照 (.json)
                </span>
                <span className="text-2xs text-stone-400">可导入或同步还原</span>
              </div>
            </button>
          </div>
        </div>

        {/* Real WeChat SOP: Post-Publish Cold Start & 48h Data Review */}
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-100 dark:border-stone-800">
            <h3 className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-amber-600" />
              <span>发布黄金时段、15 分钟冷启动与 48 小时复盘记录</span>
            </h3>
            <span className="text-2xs text-stone-400">
              真实公众号 SOP 闭环 · 数据随文章草稿自动保存
            </span>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* Golden Window + Cold Start Checklist */}
            <div className="xl:col-span-6 min-w-0 space-y-3">
              <div className="space-y-1.5">
                <div className="text-2xs font-semibold text-stone-600 dark:text-stone-400 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                  <span>计划群发时段</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {GOLDEN_WINDOWS.map((win) => {
                    const selected = (review.publishWindow || 'evening') === win.id;
                    return (
                      <button
                        key={win.id}
                        type="button"
                        onClick={() => updateReview({ publishWindow: win.id })}
                        className={`p-2 rounded-lg border text-left transition-colors ${
                          selected
                            ? 'border-amber-600 bg-amber-50/70 dark:bg-amber-950/30'
                            : 'border-stone-200 dark:border-stone-800 hover:border-stone-300'
                        }`}
                      >
                        <div className="text-2xs font-semibold text-stone-900 dark:text-stone-100">
                          {win.label}
                        </div>
                        <div className="text-[10px] text-stone-500">{win.hint}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-2xs font-semibold text-stone-600 dark:text-stone-400">
                  发布后 15 分钟冷启动动作
                </div>
                <div className="space-y-1.5">
                  {COLD_START_ITEMS.map((item) => {
                    const checked = Boolean(review.coldStartChecks?.[item.id]);
                    return (
                      <label
                        key={item.id}
                        className="flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300 cursor-pointer select-none"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleColdStart(item.id)}
                          className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span className={checked ? 'line-through text-stone-400' : ''}>
                          {item.label}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 48h Metrics Review */}
            <div className="xl:col-span-6 min-w-0 space-y-2.5">
              <div className="text-2xs font-semibold text-stone-600 dark:text-stone-400">
                48 小时核心数据复盘（用于反哺下一篇选题）
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <label className="text-[10px] text-stone-500 block mb-1">打开率</label>
                  <input
                    type="text"
                    placeholder="如 12.5%"
                    value={review.openRate || ''}
                    onChange={(e) => updateReview({ openRate: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-stone-500 block mb-1">完读率</label>
                  <input
                    type="text"
                    placeholder="如 48%"
                    value={review.completionRate || ''}
                    onChange={(e) => updateReview({ completionRate: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-stone-500 block mb-1">分享率</label>
                  <input
                    type="text"
                    placeholder="如 3.2%"
                    value={review.shareRate || ''}
                    onChange={(e) => updateReview({ shareRate: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-stone-500 block mb-1">净增关注</label>
                  <input
                    type="text"
                    placeholder="如 +36"
                    value={review.newFollowers || ''}
                    onChange={(e) => updateReview({ newFollowers: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                </div>
              </div>
              <textarea
                rows={3}
                value={review.notes || ''}
                onChange={(e) => updateReview({ notes: e.target.value })}
                placeholder="记录本篇复盘结论：标题点击反馈、哪一段引发最多划线/留言、下一篇可延续的选题方向..."
                className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 leading-relaxed"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
