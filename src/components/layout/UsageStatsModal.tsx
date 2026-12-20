import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  BarChart3,
  RefreshCw,
  Wallet,
  Trash2,
  Check,
  AlertCircle,
  Plus,
  RotateCcw,
  Coins,
  Image as ImageIcon,
  FileText,
  Sliders,
} from 'lucide-react';
import { useStory } from '../../context/StoryContext';

interface UsageRecord {
  id: string;
  timestampMs: number;
  action: string;
  actionLabel: string;
  kind: 'text' | 'image';
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  imageCount: number;
  usageSource: 'api' | 'estimated';
  reportedCostUsd?: number;
  estimatedCostCny: number;
}

interface ModelPriceRule {
  pattern: string;
  label: string;
  inputPer1MCny: number;
  outputPer1MCny: number;
  perImageCny: number;
}

interface UsagePricingConfig {
  usdToCnyRate: number;
  defaultInputPer1MCny: number;
  defaultOutputPer1MCny: number;
  defaultPerImageCny: number;
  modelRules: ModelPriceRule[];
}

interface UsageAggregateBucket {
  calls: number;
  textCalls: number;
  imageCalls: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  imageCount: number;
  estimatedCostCny: number;
  apiVerifiedCalls: number;
}

interface ModelUsageBreakdown {
  model: string;
  provider: string;
  kind: 'text' | 'image';
  calls: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  imageCount: number;
  estimatedCostCny: number;
}

interface UsageSummaryResponse {
  today: UsageAggregateBucket;
  month: UsageAggregateBucket;
  allTime: UsageAggregateBucket;
  byModel: ModelUsageBreakdown[];
  recent: UsageRecord[];
  pricing: UsagePricingConfig;
}

interface ProviderBalanceResult {
  supported: boolean;
  providerHint: string;
  currency?: string;
  availableBalance?: number;
  detailText?: string;
  rawBreakdown?: { label: string; value: string }[];
  message: string;
}

async function parseApiJsonSafe<T = any>(
  res: Response
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const raw = await res.text();
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: `服务返回空响应 (HTTP ${res.status})` };
  }
  try {
    return { ok: true, data: JSON.parse(trimmed) as T };
  } catch {
    if (/^<!doctype\s+html|^<html/i.test(trimmed)) {
      return { ok: false, error: `接口返回了 HTML 页面 (HTTP ${res.status})，请刷新或重启本地服务后重试` };
    }
    return { ok: false, error: `响应解析失败 (HTTP ${res.status})` };
  }
}

function formatTokens(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString('zh-CN');
}

function formatCny(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '¥0.00';
  if (n < 0.01) return `¥${n.toFixed(4)}`;
  if (n < 1) return `¥${n.toFixed(3)}`;
  return `¥${n.toFixed(2)}`;
}

function formatShortTime(ts: number): string {
  const d = new Date(ts);
  const pad = (v: number) => String(v).padStart(2, '0');
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isToday) {
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const UsageStatsModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onOpenApiConfig?: () => void;
}> = ({ isOpen, onClose, onOpenApiConfig }) => {
  const { apiConfig } = useStory();
  const [activeTab, setActiveTab] = useState<'overview' | 'models' | 'pricing'>('overview');
  const [summary, setSummary] = useState<UsageSummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Balance query state
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [balanceResult, setBalanceResult] = useState<ProviderBalanceResult | null>(null);
  const [balanceError, setBalanceError] = useState('');

  // Pricing edit state
  const [draftPricing, setDraftPricing] = useState<UsagePricingConfig | null>(null);
  const [savingPricing, setSavingPricing] = useState(false);
  const [pricingToast, setPricingToast] = useState('');

  // Two-step inline clear confirmation (no window.confirm)
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/usage');
      const parsed = await parseApiJsonSafe<UsageSummaryResponse & { success?: boolean; error?: string }>(res);
      if (!parsed.ok) {
        setErrorMsg(parsed.error);
        return;
      }
      if (!res.ok || parsed.data.success === false) {
        setErrorMsg(parsed.data.error || '读取本地用量记录失败');
        return;
      }
      setSummary(parsed.data);
      setDraftPricing(parsed.data.pricing);
    } catch (e: any) {
      setErrorMsg(e?.message || '网络连接异常，无法获取用量统计');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setConfirmClear(false);
      setPricingToast('');
      setBalanceError('');
      void loadSummary();
    }
  }, [isOpen, loadSummary]);

  const handleQueryBalance = async () => {
    setBalanceLoading(true);
    setBalanceError('');
    try {
      const res = await fetch('/api/config/balance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl: apiConfig.baseUrl,
          apiKey: apiConfig.apiKey,
          provider: apiConfig.provider,
        }),
      });
      const parsed = await parseApiJsonSafe<{ success?: boolean; balance?: ProviderBalanceResult; error?: string }>(res);
      if (!parsed.ok) {
        setBalanceError(parsed.error);
        return;
      }
      if (!res.ok || !parsed.data.success || !parsed.data.balance) {
        setBalanceError(parsed.data.error || '余额查询失败，请检查接口配置');
        return;
      }
      setBalanceResult(parsed.data.balance);
    } catch (e: any) {
      setBalanceError(e?.message || '查询余额请求失败');
    } finally {
      setBalanceLoading(false);
    }
  };

  const handleSavePricing = async () => {
    if (!draftPricing) return;
    setSavingPricing(true);
    setPricingToast('');
    setErrorMsg('');
    try {
      const res = await fetch('/api/usage/pricing', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draftPricing),
      });
      const parsed = await parseApiJsonSafe<UsageSummaryResponse & { success?: boolean; error?: string }>(res);
      if (!parsed.ok || !res.ok || parsed.data.success === false) {
        setErrorMsg(!parsed.ok ? parsed.error : parsed.data.error || '保存单价失败');
        return;
      }
      setSummary(parsed.data);
      setDraftPricing(parsed.data.pricing);
      setPricingToast('已保存单价并重算全部历史估算费用');
      setTimeout(() => setPricingToast(''), 3000);
    } catch (e: any) {
      setErrorMsg(e?.message || '保存单价失败');
    } finally {
      setSavingPricing(false);
    }
  };

  const handleResetPricing = async () => {
    setSavingPricing(true);
    setPricingToast('');
    setErrorMsg('');
    try {
      const res = await fetch('/api/usage/pricing/reset', { method: 'POST' });
      const parsed = await parseApiJsonSafe<UsageSummaryResponse & { success?: boolean; error?: string }>(res);
      if (!parsed.ok || !res.ok || parsed.data.success === false) {
        setErrorMsg(!parsed.ok ? parsed.error : parsed.data.error || '恢复默认单价失败');
        return;
      }
      setSummary(parsed.data);
      setDraftPricing(parsed.data.pricing);
      setPricingToast('已恢复默认参考单价');
      setTimeout(() => setPricingToast(''), 3000);
    } catch (e: any) {
      setErrorMsg(e?.message || '恢复默认单价失败');
    } finally {
      setSavingPricing(false);
    }
  };

  const handleClearRecords = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setClearing(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/usage', { method: 'DELETE' });
      const parsed = await parseApiJsonSafe<UsageSummaryResponse & { success?: boolean; error?: string }>(res);
      if (parsed.ok && res.ok && parsed.data.success !== false) {
        setSummary(parsed.data);
      }
      setConfirmClear(false);
    } catch (e: any) {
      setErrorMsg(e?.message || '清空记录失败');
    } finally {
      setClearing(false);
    }
  };

  const handleAddRule = () => {
    if (!draftPricing) return;
    setDraftPricing({
      ...draftPricing,
      modelRules: [
        { pattern: '', label: '自定义模型', inputPer1MCny: 2, outputPer1MCny: 8, perImageCny: 0 },
        ...draftPricing.modelRules,
      ],
    });
  };

  const handleUpdateRule = (index: number, patch: Partial<ModelPriceRule>) => {
    if (!draftPricing) return;
    const next = draftPricing.modelRules.map((rule, i) => (i === index ? { ...rule, ...patch } : rule));
    setDraftPricing({ ...draftPricing, modelRules: next });
  };

  const handleRemoveRule = (index: number) => {
    if (!draftPricing) return;
    setDraftPricing({
      ...draftPricing,
      modelRules: draftPricing.modelRules.filter((_, i) => i !== index),
    });
  };

  if (!isOpen) return null;

  const kpiBuckets: { key: string; title: string; bucket?: UsageAggregateBucket }[] = [
    { key: 'today', title: '今日消耗', bucket: summary?.today },
    { key: 'month', title: '本月累计', bucket: summary?.month },
    { key: 'allTime', title: '历史总计（近 500 次）', bucket: summary?.allTime },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-stone-950/60 backdrop-blur-xs">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden shadow-xl">
        {/* Top Modal Header */}
        <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900 flex items-center justify-center shrink-0">
              <BarChart3 className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                AI 用量与费用明细
              </h2>
              <p className="text-2xs text-stone-500 dark:text-stone-400 truncate">
                自动记录接口返回的真实 Token 与生图次数 · 费用按模型参考单价实时折算
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadSummary()}
              disabled={loading}
              className="px-2.5 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-700 rounded-lg hover:bg-stone-50 dark:hover:bg-stone-800 transition-colors flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>刷新</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
              aria-label="关闭用量面板"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live Balance Strip */}
        <div className="px-5 py-3 bg-stone-50/80 dark:bg-stone-950/50 border-b border-stone-200 dark:border-stone-800 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Wallet className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <div className="text-xs text-stone-700 dark:text-stone-300 min-w-0">
                <span className="font-semibold text-stone-900 dark:text-stone-100">账号实时余额查询</span>
                <span className="mx-1.5 text-stone-300 dark:text-stone-700">|</span>
                <span className="text-stone-500 dark:text-stone-400">
                  当前模型：<span className="font-mono text-stone-700 dark:text-stone-300">{apiConfig.textModel || '未配置'}</span>
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {onOpenApiConfig && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenApiConfig();
                  }}
                  className="px-2.5 py-1.5 text-xs text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 border border-stone-200 dark:border-stone-700 rounded-lg transition-colors"
                >
                  切换接口
                </button>
              )}
              <button
                type="button"
                onClick={handleQueryBalance}
                disabled={balanceLoading}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-stone-900 dark:bg-stone-100 dark:text-stone-900 hover:bg-stone-800 dark:hover:bg-stone-200 rounded-lg transition-colors flex items-center gap-1.5 disabled:opacity-50"
              >
                <Coins className="w-3.5 h-3.5" />
                <span>{balanceLoading ? '查询中...' : '查询服务商余额'}</span>
              </button>
            </div>
          </div>

          {balanceError && (
            <div className="mt-2.5 text-xs text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{balanceError}</span>
            </div>
          )}

          {balanceResult && !balanceError && (
            <div className="mt-2.5 pt-2.5 border-t border-stone-200/80 dark:border-stone-800 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-stone-600 dark:text-stone-300">
                <span className="font-semibold text-stone-900 dark:text-stone-100 mr-1.5">
                  {balanceResult.providerHint}
                </span>
                <span>{balanceResult.message}</span>
              </div>
              {balanceResult.rawBreakdown && balanceResult.rawBreakdown.length > 0 && (
                <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
                  {balanceResult.rawBreakdown.map((item) => (
                    <div key={item.label} className="flex items-baseline gap-1.5">
                      <span className="text-2xs text-stone-500">{item.label}</span>
                      <span className="font-mono font-bold text-stone-900 dark:text-stone-100">
                        {item.value}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Segmented Tab Bar */}
        <div className="px-5 pt-3 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1">
            {[
              { id: 'overview' as const, label: '概览与调用明细', icon: FileText },
              { id: 'models' as const, label: '按模型汇总', icon: BarChart3 },
              { id: 'pricing' as const, label: '单价设置', icon: Sliders },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 -mb-px ${
                    active
                      ? 'border-amber-600 text-amber-800 dark:text-amber-400 font-semibold'
                      : 'border-transparent text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <span className="hidden sm:inline text-2xs text-stone-400">
            余额查询支持：DeepSeek / 硅基流动 / Kimi / OpenRouter
          </span>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {errorMsg && (
            <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {activeTab === 'overview' && (
            <>
              {/* 3-Column Flat KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 border border-stone-200 dark:border-stone-800 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-stone-200 dark:divide-stone-800 bg-white dark:bg-stone-900">
                {kpiBuckets.map(({ key, title, bucket }) => (
                  <div key={key} className="p-4 space-y-2">
                    <div className="flex items-center justify-between text-2xs text-stone-500 dark:text-stone-400">
                      <span>{title}</span>
                      <span className="font-mono tabular-nums">{bucket?.calls || 0} 次调用</span>
                    </div>
                    <div className="text-2xl font-bold font-mono tabular-nums tracking-tight text-stone-900 dark:text-stone-100">
                      {formatCny(bucket?.estimatedCostCny || 0)}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-stone-500 dark:text-stone-400 font-mono tabular-nums">
                      <span>Token {formatTokens(bucket?.totalTokens || 0)}</span>
                      <span>生图 {bucket?.imageCount || 0} 张</span>
                      {bucket && bucket.calls > 0 && (
                        <span className="text-emerald-700 dark:text-emerald-400">
                          实测 {bucket.apiVerifiedCalls}/{bucket.calls}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Recent Records Table */}
              <div className="border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-stone-50/80 dark:bg-stone-950/40 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                    最近调用流水（最多展示 60 条）
                  </span>
                  <span className="text-2xs text-stone-400">
                    绿色标注表示由服务商接口直接返回真实用量
                  </span>
                </div>

                {!summary || summary.recent.length === 0 ? (
                  <div className="p-10 text-center space-y-1.5">
                    <div className="text-xs font-medium text-stone-600 dark:text-stone-300">
                      暂无 AI 调用记录
                    </div>
                    <div className="text-2xs text-stone-400">
                      当你使用「一句话出稿」「正文写作」「AI 插图生成」或「接口连通测试」后，真实 Token 与生图费用会自动记录在这里。
                    </div>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-stone-200 dark:border-stone-800 text-2xs text-stone-500 dark:text-stone-400 bg-white dark:bg-stone-900">
                          <th className="py-2.5 px-3 font-medium whitespace-nowrap">时间</th>
                          <th className="py-2.5 px-3 font-medium whitespace-nowrap">操作</th>
                          <th className="py-2.5 px-3 font-medium">模型 / 服务商</th>
                          <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">输入 / 输出</th>
                          <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">费用折算</th>
                          <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">数据来源</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80">
                        {summary.recent.map((rec) => (
                          <tr
                            key={rec.id}
                            className="hover:bg-stone-50/80 dark:hover:bg-stone-800/40 transition-colors"
                          >
                            <td className="py-2.5 px-3 font-mono tabular-nums text-2xs text-stone-500 whitespace-nowrap">
                              {formatShortTime(rec.timestampMs)}
                            </td>
                            <td className="py-2.5 px-3 text-stone-800 dark:text-stone-200 font-medium whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5">
                                {rec.kind === 'image' ? (
                                  <ImageIcon className="w-3 h-3 text-amber-600 shrink-0" />
                                ) : (
                                  <FileText className="w-3 h-3 text-stone-400 shrink-0" />
                                )}
                                <span>{rec.actionLabel}</span>
                              </span>
                            </td>
                            <td className="py-2.5 px-3 max-w-[220px]">
                              <div className="font-mono text-2xs text-stone-900 dark:text-stone-100 truncate">
                                {rec.model}
                              </div>
                              <div className="text-2xs text-stone-400 truncate">{rec.provider}</div>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-2xs text-stone-700 dark:text-stone-300 whitespace-nowrap">
                              {rec.kind === 'image' ? (
                                <span>
                                  {rec.imageCount} 张
                                  {rec.totalTokens > 0 ? ` · ${formatTokens(rec.totalTokens)} tok` : ''}
                                </span>
                              ) : (
                                <span>
                                  {formatTokens(rec.promptTokens)} / {formatTokens(rec.completionTokens)}
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                              {formatCny(rec.estimatedCostCny)}
                            </td>
                            <td className="py-2.5 px-3 text-right text-2xs whitespace-nowrap">
                              {typeof rec.reportedCostUsd === 'number' ? (
                                <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                                  官方实账
                                </span>
                              ) : rec.usageSource === 'api' ? (
                                <span className="text-emerald-700 dark:text-emerald-400">接口实测</span>
                              ) : (
                                <span className="text-amber-700 dark:text-amber-400">字符估算</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab === 'models' && (
            <div className="border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-stone-50/80 dark:bg-stone-950/40 border-b border-stone-200 dark:border-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-200">
                按模型与服务商汇总
              </div>
              {!summary || summary.byModel.length === 0 ? (
                <div className="p-10 text-center text-xs text-stone-500">
                  暂无模型消耗统计，产生 AI 调用后会自动归类汇总。
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-stone-200 dark:border-stone-800 text-2xs text-stone-500 dark:text-stone-400">
                        <th className="py-2.5 px-3 font-medium">模型名称</th>
                        <th className="py-2.5 px-3 font-medium">服务商</th>
                        <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">调用次数</th>
                        <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">输入 Token</th>
                        <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">输出 Token</th>
                        <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">生图张数</th>
                        <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">累计折算</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80">
                      {summary.byModel.map((row) => (
                        <tr
                          key={`${row.kind}-${row.provider}-${row.model}`}
                          className="hover:bg-stone-50/80 dark:hover:bg-stone-800/40"
                        >
                          <td className="py-2.5 px-3 font-mono text-2xs font-semibold text-stone-900 dark:text-stone-100">
                            {row.model}
                          </td>
                          <td className="py-2.5 px-3 text-2xs text-stone-500">{row.provider}</td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-stone-700 dark:text-stone-300">
                            {row.calls}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-stone-600 dark:text-stone-400">
                            {formatTokens(row.promptTokens)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-stone-600 dark:text-stone-400">
                            {formatTokens(row.completionTokens)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-stone-600 dark:text-stone-400">
                            {row.imageCount}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-stone-900 dark:text-stone-100">
                            {formatCny(row.estimatedCostCny)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeTab === 'pricing' && draftPricing && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="space-y-1">
                  <span className="block text-2xs font-medium text-stone-600 dark:text-stone-400">
                    美元兑人民币汇率
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={draftPricing.usdToCnyRate}
                    onChange={(e) =>
                      setDraftPricing({ ...draftPricing, usdToCnyRate: Number(e.target.value) || 0 })
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:border-amber-500"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-2xs font-medium text-stone-600 dark:text-stone-400">
                    默认输入 (元/百万tok)
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={draftPricing.defaultInputPer1MCny}
                    onChange={(e) =>
                      setDraftPricing({ ...draftPricing, defaultInputPer1MCny: Number(e.target.value) || 0 })
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:border-amber-500"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-2xs font-medium text-stone-600 dark:text-stone-400">
                    默认输出 (元/百万tok)
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={draftPricing.defaultOutputPer1MCny}
                    onChange={(e) =>
                      setDraftPricing({ ...draftPricing, defaultOutputPer1MCny: Number(e.target.value) || 0 })
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:border-amber-500"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-2xs font-medium text-stone-600 dark:text-stone-400">
                    默认生图 (元/张)
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={draftPricing.defaultPerImageCny}
                    onChange={(e) =>
                      setDraftPricing({ ...draftPricing, defaultPerImageCny: Number(e.target.value) || 0 })
                    }
                    className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:border-amber-500"
                  />
                </label>
              </div>

              <div className="border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-stone-50/80 dark:bg-stone-950/40 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                    按模型关键词匹配单价（人民币 CNY，从上到下优先匹配）
                  </span>
                  <button
                    type="button"
                    onClick={handleAddRule}
                    className="px-2.5 py-1 text-2xs font-medium text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 rounded-md hover:bg-amber-50 dark:hover:bg-amber-950/40 flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>新增规则</span>
                  </button>
                </div>

                <div className="overflow-x-auto max-h-64 overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-white dark:bg-stone-900 z-10">
                      <tr className="border-b border-stone-200 dark:border-stone-800 text-2xs text-stone-500">
                        <th className="py-2 px-2.5 font-medium">模型关键词</th>
                        <th className="py-2 px-2.5 font-medium">说明</th>
                        <th className="py-2 px-2.5 font-medium text-right">输入/百万</th>
                        <th className="py-2 px-2.5 font-medium text-right">输出/百万</th>
                        <th className="py-2 px-2.5 font-medium text-right">生图/张</th>
                        <th className="py-2 px-2.5 font-medium text-right">操作</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80">
                      {draftPricing.modelRules.map((rule, idx) => (
                        <tr key={idx}>
                          <td className="py-1.5 px-2.5">
                            <input
                              type="text"
                              value={rule.pattern}
                              placeholder="如 deepseek-chat"
                              onChange={(e) => handleUpdateRule(idx, { pattern: e.target.value })}
                              className="w-36 px-2 py-1 text-2xs font-mono bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md focus:outline-none focus:border-amber-500"
                            />
                          </td>
                          <td className="py-1.5 px-2.5">
                            <input
                              type="text"
                              value={rule.label}
                              onChange={(e) => handleUpdateRule(idx, { label: e.target.value })}
                              className="w-36 px-2 py-1 text-2xs bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md focus:outline-none focus:border-amber-500"
                            />
                          </td>
                          <td className="py-1.5 px-2.5 text-right">
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              value={rule.inputPer1MCny}
                              onChange={(e) =>
                                handleUpdateRule(idx, { inputPer1MCny: Number(e.target.value) || 0 })
                              }
                              className="w-20 px-2 py-1 text-2xs text-right font-mono tabular-nums bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md focus:outline-none focus:border-amber-500"
                            />
                          </td>
                          <td className="py-1.5 px-2.5 text-right">
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              value={rule.outputPer1MCny}
                              onChange={(e) =>
                                handleUpdateRule(idx, { outputPer1MCny: Number(e.target.value) || 0 })
                              }
                              className="w-20 px-2 py-1 text-2xs text-right font-mono tabular-nums bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md focus:outline-none focus:border-amber-500"
                            />
                          </td>
                          <td className="py-1.5 px-2.5 text-right">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={rule.perImageCny}
                              onChange={(e) =>
                                handleUpdateRule(idx, { perImageCny: Number(e.target.value) || 0 })
                              }
                              className="w-20 px-2 py-1 text-2xs text-right font-mono tabular-nums bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-700 rounded-md focus:outline-none focus:border-amber-500"
                            />
                          </td>
                          <td className="py-1.5 px-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => handleRemoveRule(idx)}
                              className="text-2xs text-stone-400 hover:text-rose-600 transition-colors"
                            >
                              删除
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-2xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  {pricingToast && (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>{pricingToast}</span>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetPricing}
                    disabled={savingPricing}
                    className="px-3 py-1.5 text-xs text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-700 rounded-lg hover:bg-stone-50 dark:hover:bg-stone-800 flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>恢复默认参考单价</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSavePricing}
                    disabled={savingPricing}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-500 rounded-lg transition-colors disabled:opacity-50"
                  >
                    {savingPricing ? '保存中...' : '保存并重算历史费用'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-950/40 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClearRecords}
              disabled={clearing || !summary || summary.allTime.calls === 0}
              className={`px-2.5 py-1.5 text-xs rounded-lg border transition-colors flex items-center gap-1.5 disabled:opacity-40 ${
                confirmClear
                  ? 'border-rose-500 bg-rose-600 text-white font-semibold'
                  : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:text-rose-700 dark:hover:text-rose-400'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{confirmClear ? '再次点击确认清空全部记录' : '清空用量记录'}</span>
            </button>
            {confirmClear && (
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="text-xs text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 px-2 py-1"
              >
                取消
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-700 rounded-lg transition-colors"
          >
            完成关闭
          </button>
        </div>
      </div>
    </div>
  );
};
