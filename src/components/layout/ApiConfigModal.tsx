import React, { useState, useEffect } from 'react';
import { useStory } from '../../context/StoryContext';
import { DEFAULT_API_CONFIG } from '../../data/defaultData';
import { UniversalApiConfig } from '../../types/story';
import {
  X,
  Server,
  Globe,
  CheckCircle2,
  AlertCircle,
  RotateCw,
  RotateCcw,
  Sliders,
  KeyRound,
  Eye,
  EyeOff,
  ChevronDown,
  ChevronUp,
  ExternalLink,
} from 'lucide-react';

interface EnvStatus {
  hasGeminiKey: boolean;
  hasUniversalKey: boolean;
  defaultUniversalBaseUrl: string;
  defaultUniversalModel: string;
  hasUniversalImageEndpoint: boolean;
}

const OPEN_API_PRESETS = [
  {
    label: 'DeepSeek',
    provider: 'universal' as const,
    baseUrl: 'https://api.deepseek.com/v1',
    textModel: 'deepseek-chat',
  },
  {
    label: '通义千问 Qwen',
    provider: 'universal' as const,
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    textModel: 'qwen-plus',
  },
  {
    label: '硅基流动 SiliconFlow',
    provider: 'universal' as const,
    baseUrl: 'https://api.siliconflow.cn/v1',
    textModel: 'deepseek-ai/DeepSeek-V3',
    imageEndpoint: 'https://api.siliconflow.cn/v1/images/generations',
    imageModel: 'Kwai-Kolors/Kolors',
  },
  {
    label: 'Kimi (Moonshot)',
    provider: 'universal' as const,
    baseUrl: 'https://api.moonshot.cn/v1',
    textModel: 'moonshot-v1-8k',
  },
  {
    label: '智谱 GLM',
    provider: 'universal' as const,
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    textModel: 'glm-4-flash',
  },
  {
    label: 'OpenAI 官方',
    provider: 'universal' as const,
    baseUrl: 'https://api.openai.com/v1',
    textModel: 'gpt-4o-mini',
    imageEndpoint: 'https://api.openai.com/v1/images/generations',
    imageModel: 'dall-e-3',
  },
  {
    label: 'OpenRouter',
    provider: 'universal' as const,
    baseUrl: 'https://openrouter.ai/api/v1',
    textModel: 'google/gemini-2.5-flash',
  },
  {
    label: '本地 Ollama',
    provider: 'universal' as const,
    baseUrl: 'http://localhost:11434/v1',
    textModel: 'qwen2.5:14b',
  },
];

export const ApiConfigModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  const { apiConfig, setApiConfig } = useStory();
  const [draftConfig, setDraftConfig] = useState<UniversalApiConfig>(apiConfig);
  const [envStatus, setEnvStatus] = useState<EnvStatus | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [showImageKey, setShowImageKey] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDraftConfig({ ...DEFAULT_API_CONFIG, ...apiConfig });
      setTestResult(null);
      fetch('/api/config/env-status')
        .then((r) => r.json())
        .then((data) => setEnvStatus(data))
        .catch(() => {});
    }
  }, [isOpen, apiConfig]);

  if (!isOpen) return null;

  const handleSave = () => {
    setApiConfig(draftConfig);
    onClose();
  };

  const handleReset = () => {
    setDraftConfig(DEFAULT_API_CONFIG);
    setTestResult(null);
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
      const data = await res.json();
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

  const applyPreset = (preset: (typeof OPEN_API_PRESETS)[number]) => {
    setDraftConfig((prev) => ({
      ...prev,
      provider: 'universal',
      baseUrl: preset.baseUrl,
      textModel: preset.textModel,
      ...(preset.imageEndpoint ? { imageEndpoint: preset.imageEndpoint } : {}),
      ...(preset.imageModel ? { imageModel: preset.imageModel } : {}),
    }));
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-start justify-between pb-4 border-b border-stone-100 dark:border-stone-800">
          <div>
            <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100 font-editorial-serif flex items-center gap-2">
              <Server className="w-4 h-4 text-amber-600" />
              <span>开放 AI 接口配置（自填 API Key 即开即用）</span>
            </h3>
            <p className="text-xs text-stone-500 mt-1">
              所有 AI 能力均支持自填 API Key：兼容 OpenAI 协议（DeepSeek / 通义千问 / 硅基流动 / Kimi / 智谱 / Ollama）及 Google Gemini。密钥仅存于当前浏览器本地。
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Provider Switch */}
        <div className="space-y-2">
          <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block">
            开放接口协议类型
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() =>
                setDraftConfig((prev) => ({
                  ...prev,
                  provider: 'universal',
                  baseUrl:
                    prev.baseUrl && !prev.baseUrl.includes('googleapis')
                      ? prev.baseUrl
                      : envStatus?.defaultUniversalBaseUrl || 'https://api.deepseek.com/v1',
                  textModel: prev.textModel.startsWith('gemini-')
                    ? envStatus?.defaultUniversalModel || 'deepseek-chat'
                    : prev.textModel,
                }))
              }
              className={`p-3.5 rounded-xl border text-left transition-all ${
                draftConfig.provider === 'universal'
                  ? 'border-amber-600 bg-amber-50/50 dark:bg-amber-950/20 ring-1 ring-amber-600/20'
                  : 'border-stone-200 dark:border-stone-800 hover:border-stone-300'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-bold text-stone-900 dark:text-stone-100">
                <span className="flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-amber-600" />
                  OpenAI 兼容开放接口（推荐）
                </span>
              </div>
              <p className="text-2xs text-stone-500 mt-1">
                直连任意 `/chat/completions` 与 `/images/generations` 接口（DeepSeek、Qwen、硅基流动、OneAPI、Ollama 等）。
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                setDraftConfig((prev) => ({
                  ...prev,
                  provider: 'gemini',
                  textModel: prev.textModel.startsWith('gemini-') ? prev.textModel : 'gemini-2.5-flash',
                  imageModel: prev.imageModel.includes('gemini')
                    ? prev.imageModel
                    : 'gemini-2.5-flash-image-preview',
                }))
              }
              className={`p-3.5 rounded-xl border text-left transition-all ${
                draftConfig.provider === 'gemini'
                  ? 'border-amber-600 bg-amber-50/50 dark:bg-amber-950/20 ring-1 ring-amber-600/20'
                  : 'border-stone-200 dark:border-stone-800 hover:border-stone-300'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-bold text-stone-900 dark:text-stone-100">
                <span className="flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-amber-600" />
                  Google Gemini 开放 API
                </span>
              </div>
              <p className="text-2xs text-stone-500 mt-1">
                自填 Gemini API Key（可选代理地址），原生支持 Google Search 联网热点检索与 Gemini 生图。
              </p>
            </button>
          </div>
        </div>

        {/* Common API Key Input */}
        <div className="p-4 bg-stone-50 dark:bg-stone-800/40 rounded-xl border border-stone-200 dark:border-stone-800 space-y-4">
          {/* Quick Presets when Universal */}
          {draftConfig.provider === 'universal' && (
            <div className="space-y-1.5">
              <span className="text-2xs text-stone-500 block">一键填入常用开放平台：</span>
              <div className="flex flex-wrap gap-1.5">
                {OPEN_API_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className="px-2.5 py-1 text-2xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-md hover:border-amber-500 text-stone-700 dark:text-stone-300"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* API Key */}
          <div>
            <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 flex items-center justify-between mb-1">
              <span className="flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-amber-600" />
                <span>
                  {draftConfig.provider === 'gemini' ? 'Gemini API Key' : '开放接口 API Key'}
                </span>
              </span>
              <span className="text-2xs font-normal text-stone-400">
                {draftConfig.provider === 'gemini'
                  ? envStatus?.hasGeminiKey
                    ? '留空将回退服务端 .env 密钥'
                    : '仅保存在本地浏览器'
                  : envStatus?.hasUniversalKey
                  ? '留空将回退服务端 .env 密钥'
                  : '本地 Ollama 可留空'}
              </span>
            </label>
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={draftConfig.apiKey || ''}
                onChange={(e) => setDraftConfig((prev) => ({ ...prev, apiKey: e.target.value }))}
                placeholder={
                  draftConfig.provider === 'gemini'
                    ? '输入 AIza... 开头的 Gemini API Key'
                    : '输入 sk-... API Key（本地 Ollama 可留空）'
                }
                className="w-full pl-3 pr-9 py-2 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600"
                title={showKey ? '隐藏密钥' : '显示密钥'}
              >
                {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {/* Quick Help for Beginners */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-2xs text-stone-500">
            <span>没有密钥？1 分钟即可申请（充几元能写几百篇）：</span>
            <div className="flex items-center gap-3">
              <a
                href="https://platform.deepseek.com/api_keys"
                target="_blank"
                rel="noreferrer"
                className="text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-0.5 font-medium"
              >
                DeepSeek 官网 <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href="https://cloud.siliconflow.cn/account/ak"
                target="_blank"
                rel="noreferrer"
                className="text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-0.5 font-medium"
              >
                硅基流动（送额度） <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          {/* Collapsible Advanced Settings */}
          <div className="pt-2 border-t border-stone-200/70 dark:border-stone-700/70">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-semibold text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200 py-1"
            >
              <span>高级参数（Base URL、自定义模型 ID、生图接口、温度与超时）</span>
              {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>

          {showAdvanced && (
            <div className="space-y-4 pt-1">
              {/* Base URL + Text Model */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                {draftConfig.provider === 'gemini'
                  ? 'Gemini 代理地址（可选，留空走官方）'
                  : '接口 Base URL'}
              </label>
              <input
                type="text"
                value={draftConfig.baseUrl || ''}
                onChange={(e) => setDraftConfig((prev) => ({ ...prev, baseUrl: e.target.value }))}
                placeholder={
                  draftConfig.provider === 'gemini'
                    ? '留空默认官方地址，可填反代 URL'
                    : 'https://api.deepseek.com/v1'
                }
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                文本模型 ID（可自由输入）
              </label>
              <input
                type="text"
                list={draftConfig.provider === 'gemini' ? 'gemini-text-models' : 'universal-text-models'}
                value={draftConfig.textModel}
                onChange={(e) => setDraftConfig((prev) => ({ ...prev, textModel: e.target.value }))}
                placeholder={draftConfig.provider === 'gemini' ? 'gemini-2.5-flash' : 'deepseek-chat'}
                className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
              <datalist id="gemini-text-models">
                <option value="gemini-2.5-flash" />
                <option value="gemini-2.5-pro" />
                <option value="gemini-2.0-flash" />
              </datalist>
              <datalist id="universal-text-models">
                <option value="deepseek-chat" />
                <option value="qwen-plus" />
                <option value="gpt-4o-mini" />
                <option value="deepseek-ai/DeepSeek-V3" />
                <option value="moonshot-v1-8k" />
                <option value="glm-4-flash" />
              </datalist>
            </div>
          </div>

          {/* Image Endpoint & Model */}
          <div className="pt-2 border-t border-stone-200/70 dark:border-stone-700/70 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                  生图接口地址（可选，留空自动推导）
                </label>
                <input
                  type="text"
                  value={draftConfig.imageEndpoint || ''}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({ ...prev, imageEndpoint: e.target.value }))
                  }
                  placeholder={
                    draftConfig.provider === 'gemini'
                      ? '留空使用 Gemini 原生生图'
                      : '如 https://api.siliconflow.cn/v1/images/generations'
                  }
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                  生图模型 ID
                </label>
                <input
                  type="text"
                  value={draftConfig.imageModel || ''}
                  onChange={(e) => setDraftConfig((prev) => ({ ...prev, imageModel: e.target.value }))}
                  placeholder={
                    draftConfig.provider === 'gemini'
                      ? 'gemini-2.5-flash-image-preview'
                      : 'dall-e-3 / Kwai-Kolors/Kolors'
                  }
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                独立生图 API Key（可选，如文本用 DeepSeek、生图用硅基流动时填写；留空复用上方 Key）
              </label>
              <div className="relative">
                <input
                  type={showImageKey ? 'text' : 'password'}
                  value={draftConfig.imageApiKey || ''}
                  onChange={(e) => setDraftConfig((prev) => ({ ...prev, imageApiKey: e.target.value }))}
                  placeholder="留空则默认复用上方文本 API Key"
                  className="w-full pl-3 pr-9 py-2 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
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
          </div>

          {/* Search / Temperature / Timeout */}
          {draftConfig.provider === 'gemini' ? (
            <label className="flex items-center justify-between text-xs cursor-pointer pt-1">
              <span className="text-stone-700 dark:text-stone-300">
                模块 1 启用 Google Search 实时联网搜索接地
              </span>
              <input
                type="checkbox"
                checked={draftConfig.enableGoogleSearch}
                onChange={(e) =>
                  setDraftConfig((prev) => ({ ...prev, enableGoogleSearch: e.target.checked }))
                }
                className="rounded text-amber-600 focus:ring-amber-500 w-4 h-4"
              />
            </label>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div>
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                  外部检索 Webhook（可选）
                </label>
                <input
                  type="text"
                  value={draftConfig.searchEndpoint || ''}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({ ...prev, searchEndpoint: e.target.value }))
                  }
                  placeholder="https://.../search"
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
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
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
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
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none"
                />
              </div>
            </div>
          )}
            </div>
          )}
        </div>

        {/* Test Result Feedback */}
        {testResult && (
          <div
            className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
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

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100 dark:border-stone-800">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={isTesting}
              className="px-3.5 py-2 text-xs font-medium bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-800 dark:text-stone-200 rounded-lg transition-colors flex items-center gap-1.5 disabled:opacity-50"
            >
              <RotateCw className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />
              <span>{isTesting ? '测试中...' : '测试接口连通性'}</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="px-3 py-2 text-xs text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>恢复默认</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-stone-600 dark:text-stone-400 hover:text-stone-900"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-5 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-500 rounded-lg shadow-xs transition-colors"
            >
              保存接口配置
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
