import React, { useState, useEffect, useMemo } from 'react';
import { useStory } from '../../context/StoryContext';
import { DEFAULT_API_CONFIG } from '../../data/defaultData';
import { UniversalApiConfig, WebSearchProvider } from '../../types/story';
import {
  X,
  CheckCircle2,
  AlertCircle,
  RotateCw,
  RotateCcw,
  Eye,
  EyeOff,
  Sparkles,
  Search,
  Image as ImageIcon,
  Sliders,
  Plug,
  ExternalLink,
} from 'lucide-react';

interface EnvStatus {
  hasGeminiKey: boolean;
  hasUniversalKey: boolean;
  defaultUniversalBaseUrl: string;
  defaultUniversalModel: string;
  hasUniversalImageEndpoint: boolean;
  defaultSearchProvider?: WebSearchProvider;
  hasSearchKey?: boolean;
}

interface DiscoveredModel {
  id: string;
  label: string;
  category: 'text' | 'image' | 'other';
  ownedBy?: string;
}

interface DiscoveryState {
  providerHint: string;
  detectedProvider: 'universal' | 'gemini';
  totalCount: number;
  textModels: DiscoveredModel[];
  imageModels: DiscoveredModel[];
  models: DiscoveredModel[];
}

type ModalTab = 'model' | 'media_search' | 'advanced';

async function parseApiJsonSafe(res: Response): Promise<any> {
  const text = await res.text();
  if (!text.trim()) {
    return { success: false, error: `服务端返回空响应 (${res.status})` };
  }
  try {
    return JSON.parse(text);
  } catch {
    if (/^\s*<!doctype|^\s*<html/i.test(text)) {
      return {
        success: false,
        error: '服务端返回了 HTML 网页而非 JSON，请确认本地后端服务已启动（如刚更新代码请重启服务或刷新页面）。',
      };
    }
    return { success: false, error: `返回内容解析失败 (${res.status})：${text.slice(0, 120)}` };
  }
}

const PLATFORM_QUICK_FILLS: {
  label: string;
  provider: 'universal' | 'gemini';
  baseUrl: string;
  textModel: string;
  imageEndpoint?: string;
  imageModel?: string;
  keyUrl?: string;
}[] = [
  {
    label: 'DeepSeek',
    provider: 'universal',
    baseUrl: 'https://api.deepseek.com/v1',
    textModel: 'deepseek-chat',
    keyUrl: 'https://platform.deepseek.com/api_keys',
  },
  {
    label: '硅基流动',
    provider: 'universal',
    baseUrl: 'https://api.siliconflow.cn/v1',
    textModel: 'deepseek-ai/DeepSeek-V3',
    imageEndpoint: 'https://api.siliconflow.cn/v1/images/generations',
    imageModel: 'Kwai-Kolors/Kolors',
    keyUrl: 'https://cloud.siliconflow.cn/account/ak',
  },
  {
    label: '通义千问',
    provider: 'universal',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    textModel: 'qwen-plus',
  },
  {
    label: 'Kimi',
    provider: 'universal',
    baseUrl: 'https://api.moonshot.cn/v1',
    textModel: 'moonshot-v1-8k',
  },
  {
    label: '智谱 GLM',
    provider: 'universal',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    textModel: 'glm-4-flash',
  },
  {
    label: 'OpenAI',
    provider: 'universal',
    baseUrl: 'https://api.openai.com/v1',
    textModel: 'gpt-4o-mini',
    imageEndpoint: 'https://api.openai.com/v1/images/generations',
    imageModel: 'dall-e-3',
  },
  {
    label: 'Gemini',
    provider: 'universal',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    textModel: 'gemini-2.5-flash',
  },
  {
    label: 'OpenRouter',
    provider: 'universal',
    baseUrl: 'https://openrouter.ai/api/v1',
    textModel: 'google/gemini-2.5-flash',
  },
  {
    label: '本地 Ollama',
    provider: 'universal',
    baseUrl: 'http://localhost:11434/v1',
    textModel: 'qwen2.5:14b',
  },
];

const SEARCH_PROVIDER_OPTIONS: {
  id: WebSearchProvider;
  label: string;
  desc: string;
  needsKey?: boolean;
  needsUrl?: boolean;
  keyHint?: string;
  urlPlaceholder?: string;
}[] = [
  {
    id: 'builtin',
    label: '内置免费聚合（免 Key）',
    desc: 'Bing 实时中文资讯 + DuckDuckGo + 国内热榜自动聚合，零配置开箱即用。',
  },
  {
    id: 'bocha',
    label: '博查 AI 搜索（国内推荐）',
    desc: '国内直连、专为中文 AI 联网优化，摘要精准（bochaai.com）。',
    needsKey: true,
    keyHint: '输入博查 API Key（sk-...），或留空读取 .env 的 BOCHA_API_KEY',
  },
  {
    id: 'tavily',
    label: 'Tavily AI',
    desc: '专为 AI 检索优化的实时搜索 API，提供免费额度（tavily.com）。',
    needsKey: true,
    keyHint: '输入 Tavily API Key（tvly-...），或留空读取 .env 的 TAVILY_API_KEY',
  },
  {
    id: 'serper',
    label: 'Serper 资讯',
    desc: '高速度实时新闻与网页检索 API（serper.dev）。',
    needsKey: true,
    keyHint: '输入 Serper X-API-KEY，或留空读取 .env 的 SERPER_API_KEY',
  },
  {
    id: 'searxng',
    label: 'SearXNG 自托管',
    desc: '对接你自己部署的开源 SearXNG 实例（需开启 JSON 输出）。',
    needsUrl: true,
    urlPlaceholder: 'https://searx.your-domain.com',
  },
  {
    id: 'custom',
    label: '自定义搜索 Webhook',
    desc: '对接任意自建搜索接口（POST { query, limit } 返回 { results: [...] }）。',
    needsUrl: true,
    needsKey: true,
    keyHint: '可选 Bearer Token（留空则不带鉴权头）',
    urlPlaceholder: 'https://your-search-api.com/search',
  },
  {
    id: 'none',
    label: '关闭联网搜索（纯离线）',
    desc: '不发起联网检索，仅依赖大模型自身知识库或手工粘贴素材创作。',
  },
];

export const ApiConfigModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  const { apiConfig, setApiConfig } = useStory();
  const [activeTab, setActiveTab] = useState<ModalTab>('model');
  const [draftConfig, setDraftConfig] = useState<UniversalApiConfig>(apiConfig);
  const [envStatus, setEnvStatus] = useState<EnvStatus | null>(null);

  const [showKey, setShowKey] = useState(false);
  const [showImageKey, setShowImageKey] = useState(false);
  const [showSearchKey, setShowSearchKey] = useState(false);

  const [isDetecting, setIsDetecting] = useState(false);
  const [detectError, setDetectError] = useState<string | null>(null);
  const [discovery, setDiscovery] = useState<DiscoveryState | null>(null);
  const [modelFilter, setModelFilter] = useState('');
  const [showAllDetected, setShowAllDetected] = useState(false);

  const [isDetectingImage, setIsDetectingImage] = useState(false);
  const [detectedImageModels, setDetectedImageModels] = useState<DiscoveredModel[]>([]);
  const [imageDetectMsg, setImageDetectMsg] = useState<{ ok: boolean; msg: string } | null>(null);

  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const [isTestingSearch, setIsTestingSearch] = useState(false);
  const [searchTestResult, setSearchTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDraftConfig({ ...DEFAULT_API_CONFIG, ...apiConfig });
      setTestResult(null);
      setDetectError(null);
      setSearchTestResult(null);
      setImageDetectMsg(null);
      setModelFilter('');
      fetch('/api/config/env-status')
        .then((r) => r.json())
        .then((data) => setEnvStatus(data))
        .catch(() => {});
    }
  }, [isOpen, apiConfig]);

  const visibleDetectedModels = useMemo(() => {
    if (!discovery) return [];
    const pool = showAllDetected
      ? discovery.models
      : discovery.textModels.length > 0
      ? discovery.textModels
      : discovery.models;
    const q = modelFilter.trim().toLowerCase();
    if (!q) return pool;
    return pool.filter((m) => m.id.toLowerCase().includes(q) || m.label.toLowerCase().includes(q));
  }, [discovery, modelFilter, showAllDetected]);

  if (!isOpen) return null;

  const activeSearchMeta =
    SEARCH_PROVIDER_OPTIONS.find((opt) => opt.id === (draftConfig.searchProvider || 'builtin')) ||
    SEARCH_PROVIDER_OPTIONS[0];

  const handleApplyPreset = (preset: (typeof PLATFORM_QUICK_FILLS)[number]) => {
    setDraftConfig((prev) => ({
      ...prev,
      provider: preset.provider,
      baseUrl: preset.baseUrl,
      textModel: preset.textModel,
      ...(preset.imageEndpoint ? { imageEndpoint: preset.imageEndpoint } : {}),
      ...(preset.imageModel ? { imageModel: preset.imageModel } : {}),
    }));
    setDiscovery(null);
    setDetectError(null);
    setTestResult(null);
  };

  const handleDetectModels = async () => {
    setIsDetecting(true);
    setDetectError(null);
    setTestResult(null);
    try {
      const res = await fetch('/api/config/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl: draftConfig.baseUrl,
          apiKey: draftConfig.apiKey,
          provider: draftConfig.provider,
          timeoutMs: 15000,
        }),
      });
      const data = await parseApiJsonSafe(res);
      if (!res.ok || !data?.success) {
        setDetectError(data?.error || '未能拉取模型列表，请检查接口地址与 API Key');
        return;
      }

      const nextDiscovery: DiscoveryState = {
        providerHint: data.providerHint || '通用接口',
        detectedProvider: data.detectedProvider || 'universal',
        totalCount: Number(data.totalCount) || 0,
        textModels: Array.isArray(data.textModels) ? data.textModels : [],
        imageModels: Array.isArray(data.imageModels) ? data.imageModels : [],
        models: Array.isArray(data.models) ? data.models : [],
      };
      setDiscovery(nextDiscovery);
      if (nextDiscovery.imageModels.length > 0) {
        setDetectedImageModels(nextDiscovery.imageModels);
      }

      setDraftConfig((prev) => {
        const next: UniversalApiConfig = {
          ...prev,
          provider: nextDiscovery.detectedProvider,
          baseUrl: data.normalizedBaseUrl || prev.baseUrl,
        };
        const candidates =
          nextDiscovery.textModels.length > 0 ? nextDiscovery.textModels : nextDiscovery.models;
        if (candidates.length > 0 && !candidates.some((m) => m.id === prev.textModel)) {
          next.textModel = candidates[0].id;
        }
        if (
          nextDiscovery.imageModels.length > 0 &&
          (!prev.imageModel || prev.imageModel === 'dall-e-3') &&
          !nextDiscovery.imageModels.some((m) => m.id === prev.imageModel)
        ) {
          next.imageModel = nextDiscovery.imageModels[0].id;
        }
        return next;
      });
    } catch (err: any) {
      setDetectError(err?.message || '自动检测请求失败，请检查网络连接');
    } finally {
      setIsDetecting(false);
    }
  };

  const handleDetectImageModels = async () => {
    setIsDetectingImage(true);
    setImageDetectMsg(null);
    try {
      const targetBase = (draftConfig.imageEndpoint || draftConfig.baseUrl || '').trim();
      const targetKey = (draftConfig.imageApiKey || draftConfig.apiKey || '').trim();
      const res = await fetch('/api/config/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl: targetBase,
          apiKey: targetKey,
          provider: draftConfig.provider,
          timeoutMs: 15000,
        }),
      });
      const data = await parseApiJsonSafe(res);
      if (!res.ok || !data?.success) {
        setImageDetectMsg({ ok: false, msg: data?.error || '检测生图模型失败' });
        return;
      }
      const imgs: DiscoveredModel[] = Array.isArray(data.imageModels) ? data.imageModels : [];
      const fallbackAll: DiscoveredModel[] = Array.isArray(data.models) ? data.models : [];
      const list = imgs.length > 0 ? imgs : fallbackAll.slice(0, 20);
      setDetectedImageModels(list);
      if (imgs.length > 0) {
        setDraftConfig((prev) => ({
          ...prev,
          imageModel: imgs.some((m) => m.id === prev.imageModel) ? prev.imageModel : imgs[0].id,
        }));
        setImageDetectMsg({ ok: true, msg: `检测到 ${imgs.length} 个生图模型，点击下方即可选用` });
      } else {
        setImageDetectMsg({
          ok: true,
          msg: `该接口返回 ${fallbackAll.length} 个模型，未自动识别出专用生图 ID，可从列表或手动填写`,
        });
      }
    } catch (err: any) {
      setImageDetectMsg({ ok: false, msg: err?.message || '网络请求失败' });
    } finally {
      setIsDetectingImage(false);
    }
  };

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/config/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiConfig: draftConfig }),
      });
      const data = await parseApiJsonSafe(res);
      if (data.success) {
        setTestResult({ ok: true, msg: data.message || '接口连通正常' });
      } else {
        setTestResult({ ok: false, msg: data.error || '连接失败' });
      }
    } catch (err: any) {
      setTestResult({ ok: false, msg: err?.message || '网络请求失败' });
    } finally {
      setIsTesting(false);
    }
  };

  const handleTestSearch = async () => {
    setIsTestingSearch(true);
    setSearchTestResult(null);
    try {
      const res = await fetch('/api/search/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: 'AI 工具 最新趋势',
          searchConfig: {
            searchProvider: draftConfig.searchProvider || 'builtin',
            searchApiKey: draftConfig.searchApiKey,
            searchEndpoint: draftConfig.searchEndpoint,
          },
        }),
      });
      const data = await parseApiJsonSafe(res);
      if (data.success) {
        setSearchTestResult({ ok: true, msg: data.message || '搜索工具连通正常' });
      } else {
        setSearchTestResult({ ok: false, msg: data.error || '搜索测试失败' });
      }
    } catch (err: any) {
      setSearchTestResult({ ok: false, msg: err?.message || '搜索请求失败' });
    } finally {
      setIsTestingSearch(false);
    }
  };

  const handleSave = () => {
    setApiConfig(draftConfig);
    onClose();
  };

  const handleReset = () => {
    setDraftConfig(DEFAULT_API_CONFIG);
    setDiscovery(null);
    setDetectError(null);
    setTestResult(null);
    setSearchTestResult(null);
  };

  const hasEnvFallback =
    draftConfig.provider === 'gemini' ? envStatus?.hasGeminiKey : envStatus?.hasUniversalKey;

  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl max-w-xl w-full shadow-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 pt-5 pb-4 border-b border-stone-100 dark:border-stone-800">
          <div>
            <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 font-editorial-serif flex items-center gap-2">
              <Plug className="w-4 h-4 text-amber-600 shrink-0" />
              <span>通用 AI 接口配置</span>
            </h3>
            <p className="text-xs text-stone-500 mt-1">
              填写任意兼容 OpenAI / Gemini 协议的地址与 Key，点击检测即可自动加载可用模型。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭窗口"
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Clean 3-Tab Segmented Bar */}
        <div className="px-6 pt-3.5">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-stone-100 dark:bg-stone-800/80">
            <button
              type="button"
              onClick={() => setActiveTab('model')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 ${
                activeTab === 'model'
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs font-semibold'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>模型接口</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('media_search')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 ${
                activeTab === 'media_search'
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs font-semibold'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              <Search className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>生图与联网</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('advanced')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 ${
                activeTab === 'advanced'
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-xs font-semibold'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              <Sliders className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>高级参数</span>
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="px-6 py-4 space-y-5 overflow-y-auto flex-1">
          {activeTab === 'model' && (
            <>
              {/* Quick-fill platform bar */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-stone-600 dark:text-stone-400">常用服务商快填</span>
                  <div className="flex items-center gap-3 text-2xs text-stone-500">
                    <a
                      href="https://platform.deepseek.com/api_keys"
                      target="_blank"
                      rel="noreferrer"
                      className="text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-0.5"
                    >
                      DeepSeek Key <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href="https://cloud.siliconflow.cn/account/ak"
                      target="_blank"
                      rel="noreferrer"
                      className="text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-0.5"
                    >
                      硅基流动 Key <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {PLATFORM_QUICK_FILLS.map((preset) => {
                    const isActive =
                      draftConfig.baseUrl.replace(/\/+$/, '') === preset.baseUrl.replace(/\/+$/, '');
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => handleApplyPreset(preset)}
                        className={`px-2.5 py-1.5 text-xs rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                          isActive
                            ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 font-semibold'
                            : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 hover:border-stone-400'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Base URL & API Key */}
              <div className="space-y-3.5 pt-1 border-t border-stone-100 dark:border-stone-800">
                <div>
                  <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 flex items-center justify-between mb-1.5">
                    <span>接口地址（Base URL）</span>
                    <span className="text-2xs font-normal text-stone-400">
                      支持任意 OpenAI 兼容中转 / 官方 / Ollama
                    </span>
                  </label>
                  <input
                    type="text"
                    value={draftConfig.baseUrl || ''}
                    onChange={(e) => {
                      setDraftConfig((prev) => ({ ...prev, baseUrl: e.target.value }));
                      setDiscovery(null);
                    }}
                    placeholder="https://api.deepseek.com/v1"
                    className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 focus:bg-white dark:focus:bg-stone-900"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 flex items-center justify-between mb-1.5">
                    <span>API Key</span>
                    <span className="text-2xs font-normal text-stone-400">
                      {hasEnvFallback ? '留空将使用本地 .env 默认密钥' : '本地 Ollama 可留空'}
                    </span>
                  </label>
                  <div className="relative">
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={draftConfig.apiKey || ''}
                      onChange={(e) => setDraftConfig((prev) => ({ ...prev, apiKey: e.target.value }))}
                      placeholder="输入 sk-... 或服务商 API Key"
                      className="w-full pl-3 pr-9 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 focus:bg-white dark:focus:bg-stone-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 dark:hover:text-stone-200"
                      title={showKey ? '隐藏密钥' : '显示密钥'}
                    >
                      {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Model ID + Auto-Detect Button */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                      对话模型
                    </label>
                    {discovery && (
                      <div className="flex items-center gap-2 text-2xs text-stone-500 tabular-nums">
                        <span>{discovery.providerHint}</span>
                        <span aria-hidden="true">·</span>
                        <span>共 {discovery.totalCount} 个模型</span>
                        {discovery.imageModels.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>生图 {discovery.imageModels.length}</span>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={draftConfig.textModel || ''}
                      onChange={(e) => setDraftConfig((prev) => ({ ...prev, textModel: e.target.value }))}
                      placeholder="填写模型 ID，或点击右侧自动检测"
                      className="flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 focus:bg-white dark:focus:bg-stone-900"
                    />
                    <button
                      type="button"
                      onClick={handleDetectModels}
                      disabled={isDetecting}
                      className="px-3.5 py-2 text-xs font-semibold bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 hover:opacity-90 rounded-lg transition-opacity flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      <RotateCw className={`w-3.5 h-3.5 ${isDetecting ? 'animate-spin' : ''}`} />
                      <span>{isDetecting ? '检测中...' : '自动检测模型'}</span>
                    </button>
                  </div>

                  {detectError && (
                    <div className="px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/25 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-2xs flex items-start gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{detectError}</span>
                    </div>
                  )}

                  {/* Discovered Models Selector */}
                  {discovery && discovery.models.length > 0 && (
                    <div className="pt-2 space-y-2 border-t border-stone-100 dark:border-stone-800">
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={modelFilter}
                          onChange={(e) => setModelFilter(e.target.value)}
                          placeholder="搜索筛选检测到的模型..."
                          className="flex-1 px-2.5 py-1.5 text-xs bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 rounded-md focus:outline-none focus:ring-1 focus:ring-amber-500"
                        />
                        {discovery.models.length > discovery.textModels.length && (
                          <button
                            type="button"
                            onClick={() => setShowAllDetected((v) => !v)}
                            className="text-2xs text-stone-500 hover:text-stone-900 dark:hover:text-stone-200 whitespace-nowrap shrink-0 px-2 py-1"
                          >
                            {showAllDetected
                              ? `仅看对话模型 (${discovery.textModels.length})`
                              : `显示全部 (${discovery.models.length})`}
                          </button>
                        )}
                      </div>

                      <div className="max-h-40 overflow-y-auto border border-stone-200 dark:border-stone-800 rounded-lg divide-y divide-stone-100 dark:divide-stone-800/80">
                        {visibleDetectedModels.length === 0 ? (
                          <div className="px-3 py-3 text-center text-2xs text-stone-400">
                            未匹配到模型，可清空筛选或在上方手动输入
                          </div>
                        ) : (
                          visibleDetectedModels.map((m) => {
                            const selected = draftConfig.textModel === m.id;
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => setDraftConfig((prev) => ({ ...prev, textModel: m.id }))}
                                className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                                  selected
                                    ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 font-semibold'
                                    : 'hover:bg-stone-50 dark:hover:bg-stone-800/50 text-stone-700 dark:text-stone-300'
                                }`}
                              >
                                <span className="font-mono truncate">{m.id}</span>
                                <span className="text-2xs text-stone-400 whitespace-nowrap shrink-0">
                                  {selected
                                    ? '已选中'
                                    : m.category === 'image'
                                    ? '生图'
                                    : m.category === 'other'
                                    ? '其他'
                                    : '文本'}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {activeTab === 'media_search' && (
            <div className="space-y-5">
              {/* Image Generation Section */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-800 dark:text-stone-200">
                    <ImageIcon className="w-3.5 h-3.5 text-amber-600" />
                    <span>AI 配图接口（独立配置或复用主接口）</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleDetectImageModels}
                    disabled={isDetectingImage}
                    className="text-2xs font-medium text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <RotateCw className={`w-3 h-3 ${isDetectingImage ? 'animate-spin' : ''}`} />
                    <span>{isDetectingImage ? '检测中...' : '检测生图模型'}</span>
                  </button>
                </div>

                {!draftConfig.imageEndpoint &&
                  /(deepseek\.com|moonshot\.|11434|1234|groq\.com)/i.test(draftConfig.baseUrl || '') && (
                    <div className="px-3 py-2 rounded-lg bg-amber-50/80 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-900/70 text-2xs text-amber-900 dark:text-amber-200 flex items-start gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                      <span>
                        当前主接口仅提供文本模型，无法直接 AI 生图。请点下方快捷填入独立生图服务（如硅基流动 / OpenAI / Gemini），或在配图页使用免费文字封面。
                      </span>
                    </div>
                  )}

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-2xs text-stone-400 mr-0.5">快捷填入生图：</span>
                  {[
                    {
                      label: '硅基流动 Kolors',
                      imageEndpoint: 'https://api.siliconflow.cn/v1/images/generations',
                      imageModel: 'Kwai-Kolors/Kolors',
                    },
                    {
                      label: 'OpenAI DALL-E 3',
                      imageEndpoint: 'https://api.openai.com/v1/images/generations',
                      imageModel: 'dall-e-3',
                    },
                    {
                      label: 'Gemini 原生生图',
                      imageEndpoint: 'https://generativelanguage.googleapis.com',
                      imageModel: 'gemini-2.5-flash-image-preview',
                    },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        setDraftConfig((prev) => ({
                          ...prev,
                          imageEndpoint: preset.imageEndpoint,
                          imageModel: preset.imageModel,
                        }))
                      }
                      className="px-2 py-1 text-2xs rounded-md border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-300 hover:border-amber-500 transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-2xs font-medium text-stone-600 dark:text-stone-400 block mb-1">
                      生图接口地址（留空自动复用主中转站）
                    </label>
                    <input
                      type="text"
                      value={draftConfig.imageEndpoint || ''}
                      onChange={(e) =>
                        setDraftConfig((prev) => ({ ...prev, imageEndpoint: e.target.value }))
                      }
                      placeholder="留空复用主接口，或填中转站 Base URL / 完整路径"
                      className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />
                  </div>

                  <div>
                    <label className="text-2xs font-medium text-stone-600 dark:text-stone-400 block mb-1">
                      生图模型 ID
                    </label>
                    <input
                      type="text"
                      value={draftConfig.imageModel || ''}
                      onChange={(e) => setDraftConfig((prev) => ({ ...prev, imageModel: e.target.value }))}
                      placeholder="如 dall-e-3 / flux / gpt-4o-image / gemini-2.5-flash-image"
                      className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />
                  </div>
                </div>
                <p className="text-2xs text-stone-400">
                  已自动兼容第三方中转站的 /v1/images/generations、对话生图（/v1/chat/completions）与 Gemini 中转协议。
                </p>

                <div>
                  <label className="text-2xs font-medium text-stone-600 dark:text-stone-400 block mb-1">
                    独立生图 API Key（留空则复用主接口 Key）
                  </label>
                  <div className="relative">
                    <input
                      type={showImageKey ? 'text' : 'password'}
                      value={draftConfig.imageApiKey || ''}
                      onChange={(e) => setDraftConfig((prev) => ({ ...prev, imageApiKey: e.target.value }))}
                      placeholder="例如：文本用 DeepSeek、配图用硅基流动时在此单独填写"
                      className="w-full pl-3 pr-9 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowImageKey((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600"
                    >
                      {showImageKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {imageDetectMsg && (
                  <div
                    className={`px-3 py-2 rounded-lg text-2xs border ${
                      imageDetectMsg.ok
                        ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300'
                        : 'bg-rose-50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {imageDetectMsg.msg}
                  </div>
                )}

                {detectedImageModels.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {detectedImageModels.slice(0, 12).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setDraftConfig((prev) => ({ ...prev, imageModel: m.id }))}
                        className={`px-2.5 py-1 text-2xs font-mono rounded-md border transition-colors ${
                          draftConfig.imageModel === m.id
                            ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 font-semibold'
                            : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:border-stone-400'
                        }`}
                      >
                        {m.id}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Web Search Engine Section */}
              <div className="space-y-3 pt-4 border-t border-stone-100 dark:border-stone-800">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                    <Search className="w-3.5 h-3.5 text-amber-600" />
                    <span>联网搜索工具（全模型通用）</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleTestSearch}
                    disabled={isTestingSearch}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-2xs font-medium rounded-md border border-stone-200 dark:border-stone-700 hover:border-amber-500 text-stone-700 dark:text-stone-300 whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <RotateCw className={`w-3 h-3 ${isTestingSearch ? 'animate-spin' : ''}`} />
                    <span>{isTestingSearch ? '测试中...' : '测试搜索'}</span>
                  </button>
                </div>

                <div>
                  <select
                    value={draftConfig.searchProvider || 'builtin'}
                    onChange={(e) => {
                      setDraftConfig((prev) => ({
                        ...prev,
                        searchProvider: e.target.value as WebSearchProvider,
                      }));
                      setSearchTestResult(null);
                    }}
                    className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 text-stone-800 dark:text-stone-200"
                  >
                    {SEARCH_PROVIDER_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-2xs text-stone-500 mt-1.5">{activeSearchMeta.desc}</p>
                </div>

                {(activeSearchMeta.needsKey || activeSearchMeta.needsUrl) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {activeSearchMeta.needsUrl && (
                      <div className={activeSearchMeta.needsKey ? '' : 'sm:col-span-2'}>
                        <label className="text-2xs font-medium text-stone-600 dark:text-stone-400 block mb-1">
                          {activeSearchMeta.id === 'searxng' ? 'SearXNG 地址' : '自定义搜索接口地址'}
                        </label>
                        <input
                          type="text"
                          value={draftConfig.searchEndpoint || ''}
                          onChange={(e) =>
                            setDraftConfig((prev) => ({ ...prev, searchEndpoint: e.target.value }))
                          }
                          placeholder={activeSearchMeta.urlPlaceholder || 'https://...'}
                          className="w-full px-3 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                        />
                      </div>
                    )}

                    {activeSearchMeta.needsKey && (
                      <div className={activeSearchMeta.needsUrl ? '' : 'sm:col-span-2'}>
                        <label className="text-2xs font-medium text-stone-600 dark:text-stone-400 block mb-1">
                          搜索 API Key
                        </label>
                        <div className="relative">
                          <input
                            type={showSearchKey ? 'text' : 'password'}
                            value={draftConfig.searchApiKey || ''}
                            onChange={(e) =>
                              setDraftConfig((prev) => ({ ...prev, searchApiKey: e.target.value }))
                            }
                            placeholder={activeSearchMeta.keyHint || '输入搜索 API Key'}
                            className="w-full pl-3 pr-9 py-2 text-xs font-mono bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                          />
                          <button
                            type="button"
                            onClick={() => setShowSearchKey((v) => !v)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600"
                          >
                            {showSearchKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {searchTestResult && (
                  <div
                    className={`px-3 py-2 rounded-lg text-2xs flex items-start gap-1.5 border ${
                      searchTestResult.ok
                        ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300'
                        : 'bg-rose-50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {searchTestResult.ok ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    )}
                    <span>{searchTestResult.msg}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'advanced' && (
            <div className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1.5">
                  协议兼容模式
                </label>
                <select
                  value={draftConfig.provider}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({
                      ...prev,
                      provider: e.target.value as 'universal' | 'gemini',
                    }))
                  }
                  className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 text-stone-800 dark:text-stone-200"
                >
                  <option value="universal">通用 OpenAI 兼容协议（默认，支持绝大多数平台与 Gemini OpenAI 端点）</option>
                  <option value="gemini">Google Gemini 原生 SDK 协议（需要 Gemini 原生生图时选用）</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1.5">
                    采样温度 (0.0 - 1.2)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="1.2"
                    value={draftConfig.universalTemperature}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({
                        ...prev,
                        universalTemperature: parseFloat(e.target.value) || 0.7,
                      }))
                    }
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1.5">
                    请求超时 (ms)
                  </label>
                  <input
                    type="number"
                    step="5000"
                    min="5000"
                    max="120000"
                    value={draftConfig.timeoutMs}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({
                        ...prev,
                        timeoutMs: parseInt(e.target.value, 10) || 60000,
                      }))
                    }
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-stone-100 dark:border-stone-800 text-2xs text-stone-500 space-y-1">
                <div className="font-medium text-stone-700 dark:text-stone-300">服务端 .env 兜底状态</div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>通用 Key：{envStatus?.hasUniversalKey ? '已配置' : '未配置'}</span>
                  <span aria-hidden="true">·</span>
                  <span>Gemini Key：{envStatus?.hasGeminiKey ? '已配置' : '未配置'}</span>
                  <span aria-hidden="true">·</span>
                  <span>搜索 Key：{envStatus?.hasSearchKey ? '已配置' : '未配置'}</span>
                </div>
              </div>
            </div>
          )}

          {/* Connection Test Feedback */}
          {testResult && (
            <div
              className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-start gap-2 ${
                testResult.ok
                  ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300'
                  : 'bg-rose-50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-300'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span className="leading-relaxed">{testResult.msg}</span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-stone-100 dark:border-stone-800">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={isTesting}
              className="px-3.5 py-2 text-xs font-medium bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <RotateCw className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />
              <span>{isTesting ? '测试中...' : '测试连通性'}</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="px-2.5 py-2 text-xs text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>恢复默认</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-100 whitespace-nowrap shrink-0"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-5 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-500 rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0"
            >
              保存配置
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
