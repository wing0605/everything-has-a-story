import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  X,
  Send,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  ShieldCheck,
  Loader2,
  Link2,
  Unlink,
  Wifi,
  FileText,
  Clock,
  Calendar,
  Trash2,
  Play,
  Eye,
  EyeOff,
  KeyRound,
} from 'lucide-react';
import { useStory } from '../../context/StoryContext';
import { CoverFocusY } from '../../types/story';
import { generateWeChatInlineHtml, WECHAT_LAYOUT_FORMATS } from '../../utils/wechatHtmlGenerator';
import { buildAutoDigest } from '../../utils/documentParser';
import { checkWeChatHardLimits, scanWeChatSensitiveWords } from '../../utils/sensitiveWordScanner';
import { generateAndSaveTextCover } from '../../utils/textCoverGenerator';
import { STYLE_MODES } from '../../data/defaultData';
import { CoverCropStudio } from '../common/CoverCropStudio';
import { prepareCoverForWeChatPush, resolveActiveCoverCrops } from '../../utils/coverCrop';
import { withBasePath } from '../../utils/assetUrl';
import { getFreshPublishAudit, hashArticleContent } from '../../utils/publishAuditSync';

interface WeChatDraftPushModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSwitchToManualCopy?: () => void;
}

interface WeChatServerStatus {
  configured: boolean;
  hasAppId: boolean;
  hasAppSecret: boolean;
  maskedAppId: string;
  maskedAppSecret?: string;
}

interface RemoteWeChatDraftItem {
  mediaId: string;
  updateTime: number;
  title: string;
  author: string;
  digest: string;
  articleCount: number;
}

interface PushResultState {
  action: 'created' | 'updated';
  mediaId: string;
  thumbMediaId: string;
  uploadedImages: number;
  warning?: string;
}

interface ScheduledDraftItem {
  id: string;
  projectId: string;
  title: string;
  author: string;
  digest: string;
  mode: 'create' | 'update';
  scheduledAtMs: number;
  createdAtMs: number;
  updatedAtMs: number;
  status: 'pending' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  executedAtMs?: number;
  mediaId?: string;
  thumbMediaId?: string;
  uploadedImages?: number;
  action?: 'created' | 'updated';
  warning?: string;
  errorMessage?: string;
  whitelistIp?: string | null;
}

function toDatetimeLocalValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDateTimeCn(ms?: number): string {
  if (!ms) return '--';
  return new Date(ms).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatCountdown(targetMs: number, nowMs: number): string {
  const diff = targetMs - nowMs;
  if (diff <= 0) return '即将执行';
  const mins = Math.ceil(diff / 60_000);
  if (mins < 60) return `${mins} 分钟后`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) return remMins > 0 ? `${hours} 小时 ${remMins} 分后` : `${hours} 小时后`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days} 天 ${remHours} 小时后` : `${days} 天后`;
}

async function parseJsonSafe(res: Response): Promise<any> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { success: false, error: `服务端返回非 JSON 响应 (HTTP ${res.status})` };
  }
}

const ENV_SNIPPET = `WECHAT_APP_ID=你的公众号AppID\nWECHAT_APP_SECRET=你的公众号AppSecret`;



const PUSH_STAGES = [
  '获取微信稳定凭证 (stable_token)',
  '上传封面至永久图片素材',
  '转存正文插图至微信图床',
  '写入微信公众号草稿箱',
];

export const WeChatDraftPushModal: React.FC<WeChatDraftPushModalProps> = ({
  isOpen,
  onClose,
  onSwitchToManualCopy,
}) => {
  const { currentProject, updateProject, flushPendingSave, getLatestCurrentProject } = useStory();
  const [activeTab, setActiveTab] = useState<'push' | 'schedules' | 'remote'>('push');

  // Server config & connectivity status
  const [serverStatus, setServerStatus] = useState<WeChatServerStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [connFeedback, setConnFeedback] = useState<{
    ok: boolean;
    message: string;
    draftCount?: number;
    errcode?: number;
    whitelistIp?: string;
  } | null>(null);

  // In-page WeChat AppID / AppSecret configuration form
  const [showConfigForm, setShowConfigForm] = useState(false);
  const [appIdInput, setAppIdInput] = useState('');
  const [appSecretInput, setAppSecretInput] = useState('');
  const [showSecretText, setShowSecretText] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configError, setConfigError] = useState('');
  const [confirmClearConfig, setConfirmClearConfig] = useState(false);

  // Remote drafts list
  const [remoteDrafts, setRemoteDrafts] = useState<RemoteWeChatDraftItem[]>([]);
  const [remoteTotal, setRemoteTotal] = useState(0);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [remoteError, setRemoteError] = useState('');

  // Editable article push metadata
  const coverItem = currentProject.illustrations.find((ill) => ill.type === 'cover');
  const freshInitialAudit = getFreshPublishAudit(currentProject);
  const defaultDigest =
    (freshInitialAudit?.digest || '').trim() ||
    buildAutoDigest(currentProject.storyDraft.content || '', 110);

  const [digestInput, setDigestInput] = useState(defaultDigest);
  const [sourceUrlInput, setSourceUrlInput] = useState(
    currentProject.wechatDraft?.contentSourceUrl || ''
  );
  const [needOpenComment, setNeedOpenComment] = useState(
    currentProject.wechatDraft?.needOpenComment ?? true
  );
  const [onlyFansCanComment, setOnlyFansCanComment] = useState(
    currentProject.wechatDraft?.onlyFansCanComment ?? false
  );
  const [coverFocusY, setCoverFocusY] = useState<CoverFocusY>(
    currentProject.wechatDraft?.coverFocusY || 'center'
  );
  const initialCrops = resolveActiveCoverCrops(
    currentProject.wechatDraft,
    coverItem?.generatedImageUrl
  );
  const [picCrop235, setPicCrop235] = useState<string | undefined>(initialCrops.picCrop235_1);
  const [picCrop11, setPicCrop11] = useState<string | undefined>(initialCrops.picCrop1_1);
  const [coverCropSourceUrl, setCoverCropSourceUrl] = useState<string | undefined>(
    coverItem?.generatedImageUrl
  );
  const [pushMode, setPushMode] = useState<'update' | 'create'>(
    currentProject.wechatDraft?.mediaId ? 'update' : 'create'
  );

  // Push execution state
  const [isPushing, setIsPushing] = useState(false);
  const [pushStageIdx, setPushStageIdx] = useState(0);
  const [pushError, setPushError] = useState<{
    message: string;
    errcode?: number;
    whitelistIp?: string;
  } | null>(null);
  const [pushResult, setPushResult] = useState<PushResultState | null>(null);
  const [generatingCover, setGeneratingCover] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Scheduled Push state
  const [schedules, setSchedules] = useState<ScheduledDraftItem[]>([]);
  const [pendingScheduleCount, setPendingScheduleCount] = useState(0);
  const [serverNowMs, setServerNowMs] = useState(() => Date.now());
  const [loadingSchedules, setLoadingSchedules] = useState(false);
  const [scheduleError, setScheduleError] = useState('');
  const [scheduleDateTime, setScheduleDateTime] = useState(() =>
    toDatetimeLocalValue(Date.now() + 30 * 60_000)
  );
  const [isScheduling, setIsScheduling] = useState(false);
  const [scheduleCreatedNotice, setScheduleCreatedNotice] = useState<ScheduledDraftItem | null>(null);
  const [rescheduleId, setRescheduleId] = useState<string | null>(null);
  const [rescheduleValue, setRescheduleValue] = useState('');
  const [runningScheduleId, setRunningScheduleId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Sync local form fields when modal opens or project switches, reading the freshest project ref
  useEffect(() => {
    if (!isOpen) return;
    void flushPendingSave();
    const latest = getLatestCurrentProject();
    const autoFromBody = buildAutoDigest(latest.storyDraft.content || '', 110);
    const freshAudit = getFreshPublishAudit(latest);
    const savedDigest = (freshAudit?.digest || '').trim();
    const latestCoverUrl = latest.illustrations.find((ill) => ill.type === 'cover')?.generatedImageUrl;
    const activeCrops = resolveActiveCoverCrops(latest.wechatDraft, latestCoverUrl);
    setDigestInput(savedDigest || autoFromBody);
    setSourceUrlInput(latest.wechatDraft?.contentSourceUrl || '');
    setNeedOpenComment(latest.wechatDraft?.needOpenComment ?? true);
    setOnlyFansCanComment(latest.wechatDraft?.onlyFansCanComment ?? false);
    setCoverFocusY(latest.wechatDraft?.coverFocusY || 'center');
    setPicCrop235(activeCrops.picCrop235_1);
    setPicCrop11(activeCrops.picCrop1_1);
    setCoverCropSourceUrl(latestCoverUrl);
    setPushMode(latest.wechatDraft?.mediaId ? 'update' : 'create');
    setPushError(null);
    setPushResult(null);
    setScheduleCreatedNotice(null);
    setScheduleError('');
    setScheduleDateTime(toDatetimeLocalValue(Date.now() + 30 * 60_000));
    setConnFeedback(null);
  }, [isOpen, currentProject.id, flushPendingSave, getLatestCurrentProject]);

  const fetchServerStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const res = await fetch('/api/wechat/status');
      const data = await parseJsonSafe(res);
      if (res.ok && data) {
        const nextStatus: WeChatServerStatus = {
          configured: Boolean(data.configured),
          hasAppId: Boolean(data.hasAppId),
          hasAppSecret: Boolean(data.hasAppSecret),
          maskedAppId: data.maskedAppId || '',
          maskedAppSecret: data.maskedAppSecret || '',
        };
        setServerStatus(nextStatus);
        if (!nextStatus.configured) {
          setShowConfigForm(true);
        }
      }
    } catch {
      setServerStatus({ configured: false, hasAppId: false, hasAppSecret: false, maskedAppId: '' });
      setShowConfigForm(true);
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setConfigError('');
      setConfirmClearConfig(false);
      setAppSecretInput('');
      setShowSecretText(false);
      fetchServerStatus();
    }
  }, [isOpen, fetchServerStatus]);

  const handleSaveWeChatConfig = async (andTest: boolean) => {
    setConfigError('');
    setConnFeedback(null);
    const trimmedId = appIdInput.trim();
    const trimmedSecret = appSecretInput.trim();

    if (!trimmedId && !serverStatus?.hasAppId) {
      setConfigError('请填写公众号 AppID（开发者 ID）');
      return;
    }
    if (!trimmedSecret && !serverStatus?.hasAppSecret) {
      setConfigError('请填写公众号 AppSecret（开发者密码）');
      return;
    }

    setSavingConfig(true);
    try {
      const res = await fetch('/api/wechat/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appId: trimmedId || undefined,
          appSecret: trimmedSecret || undefined,
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data?.success) {
        setConfigError(data?.error || '保存公众号凭证失败');
        return;
      }

      setServerStatus({
        configured: Boolean(data.configured),
        hasAppId: Boolean(data.hasAppId),
        hasAppSecret: Boolean(data.hasAppSecret),
        maskedAppId: data.maskedAppId || '',
        maskedAppSecret: data.maskedAppSecret || '',
      });
      // Immediately clear plaintext secret from UI state after server persists to local .env
      setAppSecretInput('');
      setShowSecretText(false);
      setShowConfigForm(false);

      if (andTest) {
        await handleTestConnection();
      } else {
        setConnFeedback({
          ok: true,
          message: '公众号凭证已保存至本地 .env 并立即生效，可点击「测试连接与 IP 白名单」验证接口权限。',
        });
      }
    } catch (err: any) {
      setConfigError(err?.message || '无法连接到本地服务端，请确认程序正常运行。');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleClearWeChatConfig = async () => {
    setConfigError('');
    setConnFeedback(null);
    try {
      const res = await fetch('/api/wechat/config', { method: 'DELETE' });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data?.success) {
        setConfigError(data?.error || '清除配置失败');
        return;
      }
      setServerStatus({
        configured: false,
        hasAppId: false,
        hasAppSecret: false,
        maskedAppId: '',
        maskedAppSecret: '',
      });
      setAppIdInput('');
      setAppSecretInput('');
      setConfirmClearConfig(false);
      setShowConfigForm(true);
    } catch (err: any) {
      setConfigError(err?.message || '清除配置失败');
    }
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    setConnFeedback(null);
    try {
      const res = await fetch('/api/wechat/test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      await fetchServerStatus();
      if (res.ok && data?.success) {
        setConnFeedback({
          ok: true,
          message: `连接正常，草稿箱接口已就绪（当前草稿箱共有 ${data.draftCount ?? 0} 篇草稿）`,
          draftCount: data.draftCount,
        });
      } else {
        setConnFeedback({
          ok: false,
          message: data?.error || '连接检测失败',
          errcode: data?.errcode,
          whitelistIp: data?.whitelistIp,
        });
      }
    } catch (err: any) {
      setConnFeedback({
        ok: false,
        message: err?.message || '无法连接到本地服务端',
      });
    } finally {
      setTestingConn(false);
    }
  };

  const fetchRemoteDrafts = useCallback(async () => {
    setLoadingRemote(true);
    setRemoteError('');
    try {
      const res = await fetch('/api/wechat/drafts?offset=0&count=15');
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || '读取草稿箱列表失败');
      }
      const list = Array.isArray(data.items) ? data.items : Array.isArray(data.drafts) ? data.drafts : [];
      setRemoteDrafts(list);
      setRemoteTotal(Number(data.totalCount) || list.length);
    } catch (err: any) {
      setRemoteError(err?.message || '无法拉取公众号草稿箱');
    } finally {
      setLoadingRemote(false);
    }
  }, []);

  const fetchSchedules = useCallback(async (silent = false) => {
    if (!silent) setLoadingSchedules(true);
    setScheduleError('');
    try {
      const res = await fetch('/api/wechat/schedules');
      const data = await parseJsonSafe(res);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || '读取定时推送队列失败');
      }
      setSchedules(Array.isArray(data.tasks) ? data.tasks : []);
      setPendingScheduleCount(Number(data.pendingCount) || 0);
      if (data.serverNowMs) setServerNowMs(Number(data.serverNowMs));
    } catch (err: any) {
      if (!silent) setScheduleError(err?.message || '读取定时队列失败');
    } finally {
      if (!silent) setLoadingSchedules(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    void fetchSchedules(false);
    const timer = window.setInterval(() => {
      void fetchSchedules(true);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [isOpen, fetchSchedules]);

  useEffect(() => {
    if (isOpen && activeTab === 'remote' && serverStatus?.configured) {
      fetchRemoteDrafts();
    }
  }, [isOpen, activeTab, serverStatus?.configured, fetchRemoteDrafts]);

  const title = (currentProject.storyDraft.title || currentProject.title || '').trim();
  const author = (currentProject.layoutSettings.authorName || '').trim();
  const activeLayoutFormatName = useMemo(() => {
    const fmtId = currentProject.layoutSettings.layoutFormat || 'classic-book';
    return WECHAT_LAYOUT_FORMATS.find((f) => f.id === fmtId)?.name || '经典刊物';
  }, [currentProject.layoutSettings.layoutFormat]);
  const liveBodyPreview = useMemo(
    () => buildAutoDigest(currentProject.storyDraft.content || '', 96),
    [currentProject.storyDraft.content]
  );
  const limitCheck = useMemo(
    () =>
      checkWeChatHardLimits({
        title,
        author,
        digest: digestInput,
        content: currentProject.storyDraft.content || '',
      }),
    [title, author, digestInput, currentProject.storyDraft.content]
  );

  const sensitiveHits = useMemo(
    () => scanWeChatSensitiveWords(`${title}\n${digestInput}\n${currentProject.storyDraft.content || ''}`),
    [title, digestInput, currentProject.storyDraft.content]
  );

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleQuickGenerateCover = async () => {
    setGeneratingCover(true);
    setPushError(null);
    try {
      const modeMeta = STYLE_MODES[currentProject.styleMode || 'urban_realism'];
      const imageUrl = await generateAndSaveTextCover({
        title: title || '未命名公众号文章',
        subtitle: digestInput.slice(0, 32),
        tag: modeMeta?.shortLabel || '公众号精选',
        author: author || currentProject.layoutSettings.accountName,
        templateId: 'warm_paper',
      });
      if (!imageUrl) throw new Error('生成本地规范封面失败');

      updateProject((prev) => {
        const hasCover = prev.illustrations.some((i) => i.type === 'cover');
        const nextIlls = hasCover
          ? prev.illustrations.map((i) =>
              i.type === 'cover' ? { ...i, aspectRatio: '2.35:1', generatedImageUrl: imageUrl } : i
            )
          : [
              {
                id: `cover-${Date.now()}`,
                type: 'cover' as const,
                placement: '头条封面图 (900×383)',
                sceneDescription: '本地生成的 2.35:1 公众号规范文字封面',
                promptZh: title,
                promptEn: '',
                stylePreset: '文字排版封面',
                aspectRatio: '2.35:1',
                generatedImageUrl: imageUrl,
              },
              ...prev.illustrations,
            ];
        return { ...prev, illustrations: nextIlls };
      });
    } catch (err: any) {
      setPushError({ message: err?.message || '生成封面失败' });
    } finally {
      setGeneratingCover(false);
    }
  };

  const persistMetaToProject = (extra?: Partial<NonNullable<typeof currentProject.wechatDraft>>) => {
    updateProject((prev) => {
      const freshPrevAudit = getFreshPublishAudit(prev);
      const latestTitle = (prev.storyDraft.title || prev.title || '').trim();
      const latestContentHash = hashArticleContent(prev.storyDraft.content || '');
      const latestCoverUrl = prev.illustrations.find((ill) => ill.type === 'cover')?.generatedImageUrl;
      const cropMatchesCover = !latestCoverUrl || coverCropSourceUrl === latestCoverUrl;

      return {
        ...prev,
        publishAudit: freshPrevAudit
          ? {
              ...freshPrevAudit,
              digest: digestInput.trim(),
              sourceTitle: latestTitle,
              sourceContentHash: latestContentHash,
            }
          : {
              titles: { narrative: '', emotional: '', suspense: '' },
              digest: digestInput.trim(),
              interactiveQuestion: '',
              complianceTips: [],
              sourceTitle: latestTitle,
              sourceContentHash: latestContentHash,
              isAutoGenerated: false,
            },
        wechatDraft: {
          ...(prev.wechatDraft || {}),
          contentSourceUrl: sourceUrlInput.trim(),
          needOpenComment,
          onlyFansCanComment,
          coverFocusY,
          picCrop235_1: cropMatchesCover ? picCrop235 : undefined,
          picCrop1_1: cropMatchesCover ? picCrop11 : undefined,
          coverCropSourceUrl: cropMatchesCover ? coverCropSourceUrl : undefined,
          ...(extra || {}),
        },
      };
    });
  };

  const handlePushToWeChat = async () => {
    setPushError(null);
    setPushResult(null);

    if (!serverStatus?.configured) {
      setPushError({ message: '服务端尚未配置 WECHAT_APP_ID 与 WECHAT_APP_SECRET，请先完成 .env 配置。' });
      return;
    }
    if (!title || !limitCheck.titleOk) {
      setPushError({ message: '文章标题不能为空且不能超过 64 字。' });
      return;
    }
    if (!coverItem?.generatedImageUrl) {
      setPushError({ message: '微信草稿箱强制要求封面图，请点击上方「一键生成 900×383 封面」或前往第 3 步配图。' });
      return;
    }
    if (sourceUrlInput.trim() && !/^https?:\/\//i.test(sourceUrlInput.trim())) {
      setPushError({ message: '阅读原文链接必须以 http:// 或 https:// 开头。' });
      return;
    }

    // Always read the absolute latest project snapshot (prevents any stale closure after recent edits)
    const latestProject = getLatestCurrentProject();
    const latestTitle = (latestProject.storyDraft.title || latestProject.title || '').trim();
    const latestAuthor = (latestProject.layoutSettings.authorName || '').trim();
    const latestCover = latestProject.illustrations.find((ill) => ill.type === 'cover');

    if (!latestTitle || latestTitle.length > 64) {
      setPushError({ message: '文章标题不能为空且不能超过 64 字。' });
      return;
    }
    if (!latestCover?.generatedImageUrl) {
      setPushError({ message: '微信草稿箱强制要求封面图，请点击上方「一键生成 900×383 封面」或前往第 3 步配图。' });
      return;
    }

    // Save edited digest/options and flush pending edits to local disk before pushing
    persistMetaToProject();
    void flushPendingSave();

    setIsPushing(true);
    setPushStageIdx(0);

    // Smooth visual stage progression while server performs the 4 sequential WeChat API calls
    const stageTimer = window.setInterval(() => {
      setPushStageIdx((prev) => (prev < PUSH_STAGES.length - 1 ? prev + 1 : prev));
    }, 900);

    try {
      const htmlContent = generateWeChatInlineHtml(latestProject, { forWeChatApi: true });
      const targetUpdateMediaId =
        pushMode === 'update' && latestProject.wechatDraft?.mediaId
          ? latestProject.wechatDraft.mediaId
          : undefined;

      const cropMatchesLatestCover = coverCropSourceUrl === latestCover.generatedImageUrl;
      const preparedCover = await prepareCoverForWeChatPush(
        latestCover.generatedImageUrl,
        withBasePath(latestCover.generatedImageUrl),
        {
          picCrop235_1: cropMatchesLatestCover ? picCrop235 : undefined,
          picCrop1_1: cropMatchesLatestCover ? picCrop11 : undefined,
          focusY: coverFocusY,
        }
      );

      const res = await fetch('/api/wechat/push-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: latestTitle.slice(0, 64),
          author: latestAuthor.slice(0, 16),
          digest: digestInput.trim().slice(0, 120),
          htmlContent,
          coverImageUrl: preparedCover.coverImageUrl,
          coverAspectRatio: latestCover.aspectRatio || '16:9',
          coverFocusY,
          picCrop235_1: preparedCover.picCrop235_1,
          picCrop1_1: preparedCover.picCrop1_1,
          contentSourceUrl: sourceUrlInput.trim() || undefined,
          needOpenComment: needOpenComment ? 1 : 0,
          onlyFansCanComment: onlyFansCanComment ? 1 : 0,
          updateMediaId: targetUpdateMediaId,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data?.success) {
        setPushError({
          message: data?.error || '推送微信草稿箱失败',
          errcode: data?.errcode,
          whitelistIp: data?.whitelistIp,
        });
        return;
      }

      setPushStageIdx(PUSH_STAGES.length - 1);
      const nowStr = new Date().toLocaleString('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });

      persistMetaToProject({
        mediaId: data.mediaId,
        thumbMediaId: data.thumbMediaId,
        lastPushedAt: nowStr,
        lastAction: data.action || 'created',
      });

      setPushMode('update');
      setPushResult({
        action: data.action || 'created',
        mediaId: data.mediaId,
        thumbMediaId: data.thumbMediaId,
        uploadedImages: Number(data.uploadedImages) || 0,
        warning: data.warning,
      });
    } catch (err: any) {
      setPushError({ message: err?.message || '网络异常，推送草稿箱失败' });
    } finally {
      window.clearInterval(stageTimer);
      setIsPushing(false);
    }
  };

  const notifyScheduleChanged = () => {
    window.dispatchEvent(new Event('wechat-schedules-changed'));
  };

  const applySchedulePreset = (preset: '30m' | '2h' | 'tonight20' | 'tomorrow8') => {
    const now = new Date();
    let target: Date;
    if (preset === '30m') {
      target = new Date(now.getTime() + 30 * 60_000);
    } else if (preset === '2h') {
      target = new Date(now.getTime() + 2 * 60 * 60_000);
    } else if (preset === 'tonight20') {
      target = new Date(now);
      target.setHours(20, 0, 0, 0);
      if (target.getTime() <= now.getTime() + 5 * 60_000) {
        target.setDate(target.getDate() + 1);
      }
    } else {
      target = new Date(now);
      target.setDate(target.getDate() + 1);
      target.setHours(8, 0, 0, 0);
    }
    setScheduleDateTime(toDatetimeLocalValue(target.getTime()));
  };

  const handleCreateSchedule = async () => {
    setPushError(null);
    setScheduleCreatedNotice(null);

    if (!title || !limitCheck.titleOk) {
      setPushError({ message: '文章标题不能为空且不能超过 64 字。' });
      return;
    }
    if (!coverItem?.generatedImageUrl) {
      setPushError({ message: '微信草稿箱强制要求封面图，请先点击「一键生成 900×383 封面」或前往第 3 步配图。' });
      return;
    }
    if (sourceUrlInput.trim() && !/^https?:\/\//i.test(sourceUrlInput.trim())) {
      setPushError({ message: '阅读原文链接必须以 http:// 或 https:// 开头。' });
      return;
    }

    const parsedMs = new Date(scheduleDateTime).getTime();
    if (!Number.isFinite(parsedMs) || parsedMs < Date.now() + 30_000) {
      setPushError({ message: '请选择晚于当前时间至少 1 分钟的预约推送时间。' });
      return;
    }

    const latestProject = getLatestCurrentProject();
    const latestTitle = (latestProject.storyDraft.title || latestProject.title || '').trim();
    const latestAuthor = (latestProject.layoutSettings.authorName || '').trim();
    const latestCover = latestProject.illustrations.find((ill) => ill.type === 'cover');
    if (!latestCover?.generatedImageUrl) {
      setPushError({ message: '微信草稿箱强制要求封面图，请先点击「一键生成 900×383 封面」或前往第 3 步配图。' });
      return;
    }

    persistMetaToProject();
    void flushPendingSave();
    setIsScheduling(true);

    try {
      const htmlContent = generateWeChatInlineHtml(latestProject, { forWeChatApi: true });
      const targetUpdateMediaId =
        pushMode === 'update' && latestProject.wechatDraft?.mediaId
          ? latestProject.wechatDraft.mediaId
          : undefined;

      const cropMatchesLatestCover = coverCropSourceUrl === latestCover.generatedImageUrl;
      const preparedCover = await prepareCoverForWeChatPush(
        latestCover.generatedImageUrl,
        withBasePath(latestCover.generatedImageUrl),
        {
          picCrop235_1: cropMatchesLatestCover ? picCrop235 : undefined,
          picCrop1_1: cropMatchesLatestCover ? picCrop11 : undefined,
          focusY: coverFocusY,
        }
      );

      const res = await fetch('/api/wechat/schedules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: latestProject.id,
          scheduledAtMs: parsedMs,
          title: latestTitle.slice(0, 64),
          author: latestAuthor.slice(0, 16),
          digest: digestInput.trim().slice(0, 120),
          htmlContent,
          coverImageUrl: preparedCover.coverImageUrl,
          coverAspectRatio: latestCover.aspectRatio || '16:9',
          coverFocusY,
          picCrop235_1: preparedCover.picCrop235_1,
          picCrop1_1: preparedCover.picCrop1_1,
          contentSourceUrl: sourceUrlInput.trim() || undefined,
          needOpenComment: needOpenComment ? 1 : 0,
          onlyFansCanComment: onlyFansCanComment ? 1 : 0,
          updateMediaId: targetUpdateMediaId,
        }),
      });

      const data = await parseJsonSafe(res);
      if (!res.ok || !data?.success) {
        setPushError({ message: data?.error || '创建定时推送任务失败' });
        return;
      }

      setScheduleCreatedNotice(data.task);
      await fetchSchedules(true);
      notifyScheduleChanged();
    } catch (err: any) {
      setPushError({ message: err?.message || '网络异常，预约定时推送失败' });
    } finally {
      setIsScheduling(false);
    }
  };

  const handleSaveReschedule = async (id: string) => {
    const parsedMs = new Date(rescheduleValue).getTime();
    if (!Number.isFinite(parsedMs)) {
      setScheduleError('请选择有效的预约日期与时间');
      return;
    }
    setScheduleError('');
    try {
      const res = await fetch(`/api/wechat/schedules/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scheduledAtMs: parsedMs }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data?.success) {
        setScheduleError(data?.error || '修改预约时间失败');
        return;
      }
      setRescheduleId(null);
      await fetchSchedules(true);
      notifyScheduleChanged();
    } catch (err: any) {
      setScheduleError(err?.message || '修改预约时间失败');
    }
  };

  const handleRunScheduleNow = async (id: string) => {
    setRunningScheduleId(id);
    setScheduleError('');
    try {
      const res = await fetch(`/api/wechat/schedules/${encodeURIComponent(id)}/run-now`, {
        method: 'POST',
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data?.success) {
        setScheduleError(data?.error || '立即推送执行失败');
      }
      await fetchSchedules(true);
      notifyScheduleChanged();
    } catch (err: any) {
      setScheduleError(err?.message || '执行定时任务失败');
    } finally {
      setRunningScheduleId(null);
    }
  };

  const handleDeleteSchedule = async (id: string) => {
    setScheduleError('');
    try {
      const res = await fetch(`/api/wechat/schedules/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data?.success) {
        setScheduleError(data?.error || '取消定时任务失败');
        return;
      }
      setConfirmDeleteId(null);
      await fetchSchedules(true);
      notifyScheduleChanged();
    } catch (err: any) {
      setScheduleError(err?.message || '取消定时任务失败');
    }
  };

  const handleBindRemoteDraft = (draft: RemoteWeChatDraftItem) => {
    updateProject((prev) => ({
      ...prev,
      wechatDraft: {
        ...(prev.wechatDraft || {}),
        mediaId: draft.mediaId,
      },
    }));
    setPushMode('update');
    setActiveTab('push');
  };

  const handleUnbindDraft = () => {
    updateProject((prev) => ({
      ...prev,
      wechatDraft: {
        ...(prev.wechatDraft || {}),
        mediaId: undefined,
      },
    }));
    setPushMode('create');
  };

  if (!isOpen) return null;

  const canPush =
    Boolean(serverStatus?.configured) &&
    limitCheck.titleOk &&
    limitCheck.authorOk &&
    limitCheck.digestOk &&
    Boolean(coverItem?.generatedImageUrl) &&
    Boolean(currentProject.storyDraft.content?.trim()) &&
    !isPushing;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 backdrop-blur-[2px] p-4">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-stone-200 dark:border-stone-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Send className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-stone-900 dark:text-stone-100 truncate">
                一键推送至微信公众号草稿箱
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                自动上传永久封面素材 · 转存正文插图至微信图床 · 同步 2.35:1 / 1:1 裁切坐标
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center bg-stone-100 dark:bg-stone-800 p-0.5 rounded-lg border border-stone-200 dark:border-stone-700">
              <button
                type="button"
                onClick={() => setActiveTab('push')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeTab === 'push'
                    ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                }`}
              >
                推送当前文章
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('schedules')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap font-mono tabular-nums ${
                  activeTab === 'schedules'
                    ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                }`}
              >
                定时队列{pendingScheduleCount > 0 ? ` (${pendingScheduleCount})` : ''}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('remote')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeTab === 'remote'
                    ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                }`}
              >
                草稿箱列表
              </button>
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
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* 1. Server Credential & Connection Card */}
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm">
                <ShieldCheck
                  className={`w-4 h-4 shrink-0 ${
                    serverStatus?.configured ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                  }`}
                />
                <span className="font-semibold text-stone-800 dark:text-stone-200">
                  服务端公众号凭证
                </span>
                <span className="text-stone-300 dark:text-stone-700">·</span>
                {loadingStatus ? (
                  <span className="text-xs text-stone-500">检测中...</span>
                ) : serverStatus?.configured ? (
                  <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
                    已配置 ({serverStatus.maskedAppId})
                  </span>
                ) : (
                  <span className="text-xs text-amber-700 dark:text-amber-400">
                    未检测到服务端 .env 配置
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setConfigError('');
                    setConfirmClearConfig(false);
                    setShowConfigForm((prev) => !prev);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 hover:border-amber-500/60 hover:text-amber-700 dark:hover:text-amber-400 transition-colors whitespace-nowrap"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  {showConfigForm ? '收起配置' : serverStatus?.configured ? '修改凭证' : '填写凭证'}
                </button>
                <button
                  type="button"
                  onClick={handleTestConnection}
                  disabled={testingConn || !serverStatus?.configured}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 hover:bg-stone-800 dark:hover:bg-white disabled:opacity-40 transition-colors whitespace-nowrap"
                >
                  {testingConn ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Wifi className="w-3.5 h-3.5" />
                  )}
                  测试连接与 IP 白名单
                </button>
              </div>
            </div>

            {showConfigForm && (
              <div className="rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      公众号 AppID（开发者 ID）
                    </label>
                    <input
                      type="text"
                      value={appIdInput}
                      onChange={(e) => setAppIdInput(e.target.value)}
                      autoComplete="off"
                      placeholder={
                        serverStatus?.maskedAppId
                          ? `当前：${serverStatus.maskedAppId}（留空保持不变）`
                          : '例如：wx1234567890abcdef'
                      }
                      className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50/50 dark:bg-stone-950 px-3 py-2 text-xs font-mono text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      公众号 AppSecret（开发者密码）
                    </label>
                    <div className="relative">
                      <input
                        type={showSecretText ? 'text' : 'password'}
                        value={appSecretInput}
                        onChange={(e) => setAppSecretInput(e.target.value)}
                        autoComplete="new-password"
                        placeholder={
                          serverStatus?.hasAppSecret
                            ? `已保存 (${serverStatus.maskedAppSecret || '••••'})，留空保持不变`
                            : '粘贴 32 位开发者密码 AppSecret'
                        }
                        className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50/50 dark:bg-stone-950 pl-3 pr-9 py-2 text-xs font-mono text-stone-900 dark:text-stone-100 focus:outline-none focus:border-amber-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSecretText((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                        aria-label={showSecretText ? '隐藏密码' : '显示密码'}
                      >
                        {showSecretText ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>

                {configError && (
                  <div className="text-xs text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{configError}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleSaveWeChatConfig(true)}
                      disabled={savingConfig || testingConn}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-40 transition-colors whitespace-nowrap"
                    >
                      {savingConfig ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      保存并测试连接
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveWeChatConfig(false)}
                      disabled={savingConfig || testingConn}
                      className="px-3 py-1.5 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40 transition-colors whitespace-nowrap"
                    >
                      仅保存配置
                    </button>
                  </div>

                  {serverStatus?.configured && (
                    confirmClearConfig ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleClearWeChatConfig()}
                          className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-700 text-white whitespace-nowrap"
                        >
                          确认清除本地凭证
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearConfig(false)}
                          className="text-xs text-stone-500 hover:text-stone-700 dark:hover:text-stone-300"
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmClearConfig(true)}
                        className="text-xs text-stone-400 hover:text-rose-600 transition-colors"
                      >
                        清除已保存凭证
                      </button>
                    )
                  )}
                </div>

                <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
                  填写后将直接写入本软件同目录下的本地 <code className="font-mono">.env</code> 文件并立即生效（无需重启），不会存入浏览器缓存。获取位置：微信公众平台 → 设置与开发 → 基本配置；若提示 40164，点击「测试连接」后一键复制出口 IP 填入公众号白名单即可。
                </p>
              </div>
            )}

            {connFeedback && (
              <div
                className={`rounded-lg border p-3 text-xs space-y-2 ${
                  connFeedback.ok
                    ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                    : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-300'
                }`}
              >
                <div className="flex items-start gap-2">
                  {connFeedback.ok ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span className="leading-relaxed">{connFeedback.message}</span>
                </div>
                {connFeedback.whitelistIp && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-amber-200/70 dark:border-amber-900/50">
                    <span>
                      当前服务器出口 IP：
                      <strong className="font-mono ml-1">{connFeedback.whitelistIp}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText(connFeedback.whitelistIp!, 'ip-conn')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-stone-900 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 hover:bg-amber-100/60"
                    >
                      {copiedKey === 'ip-conn' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedKey === 'ip-conn' ? '已复制 IP' : '复制 IP 去配置白名单'}
                    </button>
                  </div>
                )}
                {connFeedback.errcode === 48001 && onSwitchToManualCopy && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSwitchToManualCopy();
                      }}
                      className="underline font-medium hover:opacity-80"
                    >
                      改用个人订阅号 4 步极速粘贴发布流程 →
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {activeTab === 'push' ? (
            <>
              {/* 2. Pre-Push 5-Point Defensive Check */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                    推送前五项体检
                  </h3>
                  <span className="text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums">
                    正文 {limitCheck.contentLength.toLocaleString()} / 20,000 字
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <div className="rounded-lg border border-stone-200 dark:border-stone-800 p-2.5 bg-white dark:bg-stone-900">
                    <div className="text-[11px] text-stone-500 dark:text-stone-400">标题字数</div>
                    <div
                      className={`text-sm font-mono tabular-nums font-semibold mt-0.5 ${
                        limitCheck.titleOk
                          ? 'text-stone-900 dark:text-stone-100'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {limitCheck.titleLength} / 64
                    </div>
                  </div>
                  <div className="rounded-lg border border-stone-200 dark:border-stone-800 p-2.5 bg-white dark:bg-stone-900">
                    <div className="text-[11px] text-stone-500 dark:text-stone-400">作者署名</div>
                    <div
                      className={`text-sm font-mono tabular-nums font-semibold mt-0.5 ${
                        limitCheck.authorOk
                          ? 'text-stone-900 dark:text-stone-100'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {limitCheck.authorLength} / 16
                    </div>
                  </div>
                  <div className="rounded-lg border border-stone-200 dark:border-stone-800 p-2.5 bg-white dark:bg-stone-900">
                    <div className="text-[11px] text-stone-500 dark:text-stone-400">摘要长度</div>
                    <div
                      className={`text-sm font-mono tabular-nums font-semibold mt-0.5 ${
                        limitCheck.digestOk
                          ? 'text-stone-900 dark:text-stone-100'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {limitCheck.digestLength} / 120
                    </div>
                  </div>
                  <div className="rounded-lg border border-stone-200 dark:border-stone-800 p-2.5 bg-white dark:bg-stone-900">
                    <div className="text-[11px] text-stone-500 dark:text-stone-400">封面素材</div>
                    <div
                      className={`text-sm font-semibold mt-0.5 ${
                        coverItem?.generatedImageUrl
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {coverItem?.generatedImageUrl ? '已就绪' : '待生成'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-stone-200 dark:border-stone-800 p-2.5 bg-white dark:bg-stone-900 col-span-2 sm:col-span-1">
                    <div className="text-[11px] text-stone-500 dark:text-stone-400">合规词扫描</div>
                    <div
                      className={`text-sm font-mono tabular-nums font-semibold mt-0.5 ${
                        sensitiveHits.length === 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {sensitiveHits.length === 0 ? '0 风险' : `${sensitiveHits.length} 处提示`}
                    </div>
                  </div>
                </div>

                {/* Live Snapshot Confirmation of the Exact Content Being Pushed */}
                <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/40 px-3.5 py-2.5 space-y-1 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-stone-800 dark:text-stone-200 truncate">
                      本次推送内容核对：{title || '未命名文章'}
                    </span>
                    <span className="text-[11px] text-stone-500 dark:text-stone-400 shrink-0">
                      {activeLayoutFormatName} · 首行缩进 {currentProject.layoutSettings.indent ? '已开启' : '未开启'} · 更新于 {currentProject.updatedAt}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 line-clamp-2 leading-relaxed">
                    最新正文开头：{liveBodyPreview || '（当前正文为空）'}
                  </p>
                </div>
              </div>

              {/* 3. Cover Dual-Ratio Interactive Free Cropper */}
              <div className="rounded-xl border border-stone-200 dark:border-stone-800 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-stone-500" />
                    <span className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                      封面双比例自由裁切（2.35:1 头条 + 1:1 转发卡片）
                    </span>
                  </div>
                  <span className="text-[11px] text-stone-500 dark:text-stone-400">
                    支持自由拖动与缩放选区，推送时精确写入微信裁剪坐标
                  </span>
                </div>

                {coverItem?.generatedImageUrl ? (
                  <CoverCropStudio
                    imageUrl={coverItem.generatedImageUrl}
                    title={title || '未命名文章'}
                    picCrop235_1={
                      coverCropSourceUrl === coverItem.generatedImageUrl ? picCrop235 : undefined
                    }
                    picCrop1_1={
                      coverCropSourceUrl === coverItem.generatedImageUrl ? picCrop11 : undefined
                    }
                    focusY={coverFocusY}
                    defaultExpanded={false}
                    onChange={(next) => {
                      setPicCrop235(next.picCrop235_1);
                      setPicCrop11(next.picCrop1_1);
                      setCoverFocusY(next.coverFocusY);
                      setCoverCropSourceUrl(next.coverCropSourceUrl);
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
                  <div className="rounded-lg border border-dashed border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950/40 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-stone-600 dark:text-stone-400">
                      微信草稿箱必须携带永久封面素材。可直接免费生成一张 900×383 规范排版封面，无需调用生图 API。
                    </div>
                    <button
                      type="button"
                      onClick={handleQuickGenerateCover}
                      disabled={generatingCover}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50 whitespace-nowrap"
                    >
                      {generatingCover ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ImageIcon className="w-3.5 h-3.5" />
                      )}
                      一键生成 900×383 规范封面
                    </button>
                  </div>
                )}
              </div>

              {/* 4. Draft Metadata & Sync Mode */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-medium text-stone-700 dark:text-stone-300">
                      文章摘要（转发卡片第二行展示，限 120 字）
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const latest = getLatestCurrentProject();
                          setDigestInput(buildAutoDigest(latest.storyDraft.content || '', 110));
                        }}
                        className="text-[11px] text-amber-700 dark:text-amber-400 hover:underline font-medium"
                      >
                        按当前正文重新提取
                      </button>
                      <span
                        className={`text-xs font-mono tabular-nums ${
                          digestInput.trim().length > 120 ? 'text-rose-600' : 'text-stone-400'
                        }`}
                      >
                        {digestInput.trim().length}/120
                      </span>
                    </div>
                  </div>
                  <textarea
                    value={digestInput}
                    onChange={(e) => setDigestInput(e.target.value)}
                    rows={2}
                    placeholder="用一两句话概括核心看点，吸引好友点击打开..."
                    className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm text-stone-800 dark:text-stone-200 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-stone-700 dark:text-stone-300">
                    阅读原文链接（可选）
                  </label>
                  <input
                    type="url"
                    value={sourceUrlInput}
                    onChange={(e) => setSourceUrlInput(e.target.value)}
                    placeholder="https://example.com/article"
                    className="w-full rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm text-stone-800 dark:text-stone-200 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                  />
                </div>

                <div className="space-y-2 flex flex-col justify-end">
                  <label className="flex items-center gap-2 text-xs text-stone-700 dark:text-stone-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={needOpenComment}
                      onChange={(e) => setNeedOpenComment(e.target.checked)}
                      className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    开启文末留言互动区
                  </label>
                  <label
                    className={`flex items-center gap-2 text-xs cursor-pointer select-none ${
                      needOpenComment
                        ? 'text-stone-700 dark:text-stone-300'
                        : 'text-stone-400 dark:text-stone-600'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={onlyFansCanComment}
                      disabled={!needOpenComment}
                      onChange={(e) => setOnlyFansCanComment(e.target.checked)}
                      className="rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    仅关注粉丝可留言
                  </label>
                </div>
              </div>

              {/* Existing Draft Binding (Create vs Update) */}
              {currentProject.wechatDraft?.mediaId && (
                <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/40 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-stone-700 dark:text-stone-300 min-w-0">
                      <Link2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>已关联微信草稿：</span>
                      <code className="font-mono text-[11px] bg-stone-200/70 dark:bg-stone-800 px-1.5 py-0.5 rounded truncate max-w-[200px]">
                        {currentProject.wechatDraft.mediaId}
                      </code>
                      {currentProject.wechatDraft.lastPushedAt && (
                        <span className="text-stone-400 font-mono">
                          · {currentProject.wechatDraft.lastPushedAt}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={handleUnbindDraft}
                      className="inline-flex items-center gap-1 text-stone-500 hover:text-rose-600 transition-colors"
                    >
                      <Unlink className="w-3.5 h-3.5" />
                      解除关联
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setPushMode('update')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                        pushMode === 'update'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                      }`}
                    >
                      覆盖更新原草稿（推荐，避免产生重复草稿）
                    </button>
                    <button
                      type="button"
                      onClick={() => setPushMode('create')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                        pushMode === 'create'
                          ? 'bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 border-stone-900 dark:border-stone-100'
                          : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700'
                      }`}
                    >
                      新建一篇独立草稿
                    </button>
                  </div>
                </div>
              )}

              {/* 5. Live 4-Stage Push Progress */}
              {isPushing && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    正在执行微信公众号草稿箱推送流水线...
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {PUSH_STAGES.map((stage, idx) => {
                      const done = idx < pushStageIdx;
                      const current = idx === pushStageIdx;
                      return (
                        <div
                          key={stage}
                          className={`flex items-center gap-2 text-xs ${
                            done
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : current
                              ? 'text-stone-900 dark:text-stone-100 font-medium'
                              : 'text-stone-400 dark:text-stone-500'
                          }`}
                        >
                          {done ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ) : current ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600 shrink-0" />
                          ) : (
                            <span className="w-3.5 h-3.5 rounded-full border border-stone-300 dark:border-stone-600 shrink-0" />
                          )}
                          <span>{stage}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Push Error */}
              {pushError && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 p-4 text-xs text-rose-800 dark:text-rose-300 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{pushError.message}</span>
                  </div>
                  {pushError.whitelistIp && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-rose-200/70 dark:border-rose-900/50">
                      <span>
                        待添加白名单 IP：<strong className="font-mono">{pushError.whitelistIp}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText(pushError.whitelistIp!, 'ip-err')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-stone-900 border border-rose-300 dark:border-rose-800"
                      >
                        {copiedKey === 'ip-err' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedKey === 'ip-err' ? '已复制' : '复制 IP'}
                      </button>
                    </div>
                  )}
                  {pushError.errcode === 48001 && onSwitchToManualCopy && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSwitchToManualCopy();
                      }}
                      className="underline font-medium"
                    >
                      切换为个人订阅号 4 步极速复制粘贴发布 →
                    </button>
                  )}
                </div>
              )}

              {/* Push Success */}
              {pushResult && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      {pushResult.action === 'updated'
                        ? '已成功覆盖更新微信草稿箱！'
                        : '已成功推送至微信公众号草稿箱！'}
                    </div>
                    <a
                      href="https://mp.weixin.qq.com/"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium whitespace-nowrap"
                    >
                      打开微信公众平台预览
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-emerald-800/90 dark:text-emerald-300/90 font-mono">
                    <span>media_id: {pushResult.mediaId}</span>
                    <span>已转存正文插图: {pushResult.uploadedImages} 张</span>
                    <button
                      type="button"
                      onClick={() => copyText(pushResult.mediaId, 'mediaId')}
                      className="inline-flex items-center gap-1 underline font-sans"
                    >
                      {copiedKey === 'mediaId' ? '已复制' : '复制 media_id'}
                    </button>
                  </div>
                  {pushResult.warning && (
                    <p className="text-xs text-amber-800 dark:text-amber-300">{pushResult.warning}</p>
                  )}
                  <p className="text-xs text-emerald-800/80 dark:text-emerald-300/80">
                    下一步建议：登录微信公众平台 → 内容管理 → 草稿箱 → 发送手机预览确认排版与原创声明，随后选择黄金时段群发。
                  </p>
                </div>
              )}

              {/* Scheduled Push Panel */}
              <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-stone-900 dark:text-stone-100">
                    <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>预约定时推送至草稿箱</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-2xs">
                    {(
                      [
                        { id: '30m', label: '30 分钟后' },
                        { id: '2h', label: '2 小时后' },
                        { id: 'tonight20', label: '今晚 20:00' },
                        { id: 'tomorrow8', label: '明早 08:00' },
                      ] as const
                    ).map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applySchedulePreset(preset.id)}
                        className="px-2 py-1 rounded-md border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-300 hover:border-amber-500 hover:text-amber-700 dark:hover:text-amber-400 transition-colors whitespace-nowrap"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <div className="flex-1 flex items-center gap-2 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-1.5">
                    <Calendar className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                    <input
                      type="datetime-local"
                      value={scheduleDateTime}
                      min={toDatetimeLocalValue(Date.now() + 60_000)}
                      onChange={(e) => setScheduleDateTime(e.target.value)}
                      className="w-full bg-transparent text-xs font-mono tabular-nums text-stone-900 dark:text-stone-100 focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleCreateSchedule}
                    disabled={
                      isScheduling ||
                      !limitCheck.titleOk ||
                      !limitCheck.authorOk ||
                      !limitCheck.digestOk ||
                      !coverItem?.generatedImageUrl ||
                      !currentProject.storyDraft.content?.trim()
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-amber-600 text-amber-800 dark:text-amber-300 bg-amber-50/80 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-950/60 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                  >
                    {isScheduling ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Clock className="w-3.5 h-3.5" />
                    )}
                    加入定时队列
                  </button>
                </div>

                {scheduleCreatedNotice && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-200 dark:border-stone-800 text-xs text-emerald-700 dark:text-emerald-400">
                    <span className="flex items-center gap-1.5 font-mono tabular-nums">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      已预约于 {formatDateTimeCn(scheduleCreatedNotice.scheduledAtMs)} 自动推送至微信草稿箱
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('schedules')}
                      className="underline font-sans font-medium"
                    >
                      查看定时队列 →
                    </button>
                  </div>
                )}

                <p className="text-2xs text-stone-500 dark:text-stone-400 leading-relaxed">
                  任务保存在本地后台队列，请保持本软件运行至预约时间；若到期时未开启，下次打开软件将自动补推（支持随时在「定时队列」改期或取消）。
                </p>
              </div>
            </>
          ) : activeTab === 'schedules' ? (
            /* Scheduled WeChat Push Queue Tab */
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-stone-600 dark:text-stone-400 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>
                    待推送 <strong className="font-mono tabular-nums text-stone-900 dark:text-stone-100">{pendingScheduleCount}</strong> 篇
                  </span>
                  <span className="text-stone-300 dark:text-stone-700">·</span>
                  <span>
                    历史与队列共 <strong className="font-mono tabular-nums text-stone-900 dark:text-stone-100">{schedules.length}</strong> 条
                  </span>
                  <span className="text-stone-300 dark:text-stone-700">·</span>
                  <span className="font-mono tabular-nums">本地服务时间 {formatDateTimeCn(serverNowMs)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void fetchSchedules(false)}
                  disabled={loadingSchedules}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingSchedules ? 'animate-spin' : ''}`} />
                  刷新队列
                </button>
              </div>

              {scheduleError && (
                <div className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 p-3 text-xs text-rose-800 dark:text-rose-300">
                  {scheduleError}
                </div>
              )}

              {loadingSchedules ? (
                <div className="py-10 flex items-center justify-center gap-2 text-sm text-stone-500">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  正在加载定时推送队列...
                </div>
              ) : schedules.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-3 border border-dashed border-stone-200 dark:border-stone-800 rounded-xl">
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    当前暂无预约定时推送任务。你可以先排版好文章，再预约任意未来时间自动写入微信草稿箱。
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('push')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-amber-600 hover:bg-amber-500 text-white transition-colors"
                  >
                    <Clock className="w-3.5 h-3.5" />
                    去预约第一篇定时推送
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-stone-200 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
                  {schedules.map((task) => {
                    const isPending = task.status === 'pending';
                    const isRunning = task.status === 'running' || runningScheduleId === task.id;
                    const isSucceeded = task.status === 'succeeded';
                    const isFailed = task.status === 'failed';
                    const isEditingTime = rescheduleId === task.id;

                    const statusText = isRunning
                      ? '正在推送'
                      : isPending
                      ? `待推送 · ${formatCountdown(task.scheduledAtMs, serverNowMs)}`
                      : isSucceeded
                      ? `已推送 · ${formatDateTimeCn(task.executedAtMs)}`
                      : isFailed
                      ? '推送失败'
                      : '已取消';

                    const statusColor = isRunning
                      ? 'text-blue-600 dark:text-blue-400'
                      : isPending
                      ? 'text-amber-700 dark:text-amber-400'
                      : isSucceeded
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400';

                    return (
                      <div
                        key={task.id}
                        className="p-3.5 bg-white dark:bg-stone-900 space-y-2 hover:bg-stone-50/70 dark:hover:bg-stone-800/30 transition-colors"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                                {task.title}
                              </span>
                              <span className="text-stone-300 dark:text-stone-700">·</span>
                              <span className={`text-xs font-medium font-mono tabular-nums ${statusColor}`}>
                                {statusText}
                              </span>
                            </div>

                            <div className="text-xs text-stone-500 dark:text-stone-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono tabular-nums">
                              <span>预约：{formatDateTimeCn(task.scheduledAtMs)}</span>
                              <span>·</span>
                              <span className="font-sans">
                                {task.mode === 'update' ? '覆盖更新原草稿' : '新增草稿'}
                              </span>
                              {task.mediaId && (
                                <>
                                  <span>·</span>
                                  <button
                                    type="button"
                                    onClick={() => copyText(task.mediaId!, `sched-${task.id}`)}
                                    className="underline text-emerald-700 dark:text-emerald-400"
                                  >
                                    {copiedKey === `sched-${task.id}` ? '已复制 media_id' : `media_id: ${task.mediaId.slice(0, 14)}…`}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {(isPending || isFailed) && !isEditingTime && (
                              <>
                                <button
                                  type="button"
                                  disabled={isRunning}
                                  onClick={() => void handleRunScheduleNow(task.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 disabled:opacity-40 whitespace-nowrap"
                                >
                                  {isRunning ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Play className="w-3 h-3" />
                                  )}
                                  立即执行
                                </button>
                                <button
                                  type="button"
                                  disabled={isRunning}
                                  onClick={() => {
                                    setRescheduleId(task.id);
                                    setRescheduleValue(
                                      toDatetimeLocalValue(
                                        Math.max(task.scheduledAtMs, Date.now() + 15 * 60_000)
                                      )
                                    );
                                  }}
                                  className="px-2.5 py-1 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 whitespace-nowrap"
                                >
                                  改期
                                </button>
                              </>
                            )}

                            {!isRunning && (
                              confirmDeleteId === task.id ? (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteSchedule(task.id)}
                                  className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-700 text-white whitespace-nowrap"
                                >
                                  确认删除
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(task.id)}
                                  className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                                  title={isPending ? '取消该定时任务' : '删除记录'}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )
                            )}
                          </div>
                        </div>

                        {isEditingTime && (
                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                            <input
                              type="datetime-local"
                              value={rescheduleValue}
                              min={toDatetimeLocalValue(Date.now() + 60_000)}
                              onChange={(e) => setRescheduleValue(e.target.value)}
                              className="rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-2.5 py-1 text-xs font-mono tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() => void handleSaveReschedule(task.id)}
                              className="px-3 py-1 text-xs font-medium rounded-lg bg-amber-600 hover:bg-amber-500 text-white"
                            >
                              保存新时间
                            </button>
                            <button
                              type="button"
                              onClick={() => setRescheduleId(null)}
                              className="px-2.5 py-1 text-xs text-stone-500 hover:text-stone-800 dark:hover:text-stone-200"
                            >
                              取消
                            </button>
                          </div>
                        )}

                        {isFailed && task.errorMessage && (
                          <div className="rounded-lg bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-900/50 px-3 py-2 text-xs text-rose-800 dark:text-rose-300 flex flex-wrap items-center justify-between gap-2">
                            <span>{task.errorMessage}</span>
                            {task.whitelistIp && (
                              <button
                                type="button"
                                onClick={() => copyText(task.whitelistIp!, `ip-${task.id}`)}
                                className="underline font-mono shrink-0"
                              >
                                {copiedKey === `ip-${task.id}` ? '已复制 IP' : `复制白名单 IP: ${task.whitelistIp}`}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* Remote WeChat Draft Box List Tab */
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs text-stone-600 dark:text-stone-400">
                  远程草稿箱共 <strong className="font-mono text-stone-900 dark:text-stone-100">{remoteTotal}</strong> 篇（展示最近 15 篇，可点击绑定以便覆盖更新）
                </div>
                <button
                  type="button"
                  onClick={fetchRemoteDrafts}
                  disabled={loadingRemote || !serverStatus?.configured}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-40"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingRemote ? 'animate-spin' : ''}`} />
                  刷新草稿箱
                </button>
              </div>

              {remoteError && (
                <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-300">
                  {remoteError}
                </div>
              )}

              {loadingRemote ? (
                <div className="py-10 flex items-center justify-center gap-2 text-sm text-stone-500">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  正在拉取微信草稿箱列表...
                </div>
              ) : remoteDrafts.length === 0 ? (
                <div className="py-10 text-center text-xs text-stone-500 dark:text-stone-400 border border-dashed border-stone-200 dark:border-stone-800 rounded-xl">
                  {serverStatus?.configured
                    ? '当前微信草稿箱暂无记录，或可点击上方「刷新草稿箱」重试。'
                    : '请先在本地 .env 配置公众号凭证后查看远程草稿箱。'}
                </div>
              ) : (
                <div className="divide-y divide-stone-200 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
                  {remoteDrafts.map((item) => {
                    const isBound = currentProject.wechatDraft?.mediaId === item.mediaId;
                    const updatedStr = item.updateTime
                      ? new Date(item.updateTime * 1000).toLocaleString('zh-CN', {
                          month: '2-digit',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '--';
                    return (
                      <div
                        key={item.mediaId}
                        className="p-3.5 bg-white dark:bg-stone-900 flex items-center justify-between gap-3 hover:bg-stone-50 dark:hover:bg-stone-800/40 transition-colors"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2">
                            <FileText className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                            <span className="text-sm font-medium text-stone-900 dark:text-stone-100 truncate">
                              {item.title}
                            </span>
                          </div>
                          <div className="text-xs text-stone-500 dark:text-stone-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            {item.author && <span>作者：{item.author}</span>}
                            <span>·</span>
                            <span className="font-mono">{updatedStr}</span>
                            <span>·</span>
                            <span className="font-mono truncate max-w-[160px]">{item.mediaId}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleBindRemoteDraft(item)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg border shrink-0 whitespace-nowrap transition-colors ${
                            isBound
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800'
                              : 'bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800'
                          }`}
                        >
                          {isBound ? '已关联当前稿件' : '关联并覆盖更新'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/60 shrink-0">
          <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>
              正文自动去除重复大标题 · 仅调用微信官方 <code className="font-mono">draft/{pushMode === 'update' && currentProject.wechatDraft?.mediaId ? 'update' : 'add'}</code>
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
            >
              关闭
            </button>
            {activeTab === 'push' && (
              <button
                type="button"
                onClick={handlePushToWeChat}
                disabled={!canPush}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                {isPushing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                {pushMode === 'update' && currentProject.wechatDraft?.mediaId
                  ? '覆盖更新微信草稿'
                  : '一键推送至微信草稿箱'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
