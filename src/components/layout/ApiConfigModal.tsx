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
} from 'lucide-react';

interface EnvStatus {
  hasGeminiKey: boolean;
  hasUniversalKey: boolean;
  defaultUniversalBaseUrl: string;
  defaultUniversalModel: string;
  hasUniversalImageEndpoint: boolean;
}

export const ApiConfigModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  const { apiConfig, setApiConfig } = useStory();
  const [draftConfig, setDraftConfig] = useState<UniversalApiConfig>(apiConfig);
  const [envStatus, setEnvStatus] = useState<EnvStatus | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDraftConfig(apiConfig);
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

  const applyPreset = (preset: { baseUrl: string; model: string }) => {
    setDraftConfig((prev) => ({
      ...prev,
      provider: 'universal',
      baseUrl: preset.baseUrl,
      textModel: preset.model,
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
              <span>通用 API 接口与模型引擎配置</span>
            </h3>
            <p className="text-xs text-stone-500 mt-1">
              支持切换内置 Gemini 联网引擎或任意 OpenAI 兼容格式服务端接口（密钥由服务端 Secrets 环境变量安全托管）。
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
            接口引擎协议模式
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              onClick={() =>
                setDraftConfig((prev) => ({
                  ...prev,
                  provider: 'gemini',
                  textModel: prev.textModel.startsWith('gemini-') ? prev.textModel : 'gemini-4-hydrogen',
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
                  内置 Gemini + Google 搜索
                </span>
              </div>
              <p className="text-2xs text-stone-500 mt-1">
                原生支持 Google Search 实时热点接地检索与 Gemini 图像生成。
              </p>
            </button>

            <button
              onClick={() =>
                setDraftConfig((prev) => ({
                  ...prev,
                  provider: 'universal',
                  baseUrl:
                    prev.baseUrl ||
                    envStatus?.defaultUniversalBaseUrl ||
                    'https://api.openai.com/v1',
                  textModel:
                    prev.textModel.startsWith('gemini-')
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
                  通用 OpenAI 兼容接口
                </span>
              </div>
              <p className="text-2xs text-stone-500 mt-1">
                转发至自定义 `/chat/completions` 接口（支持 DeepSeek、Qwen、Ollama、OneAPI 等）。
              </p>
            </button>
          </div>
        </div>

        {/* Built-in Gemini Options */}
        {draftConfig.provider === 'gemini' ? (
          <div className="space-y-4 p-4 bg-stone-50 dark:bg-stone-800/40 rounded-xl border border-stone-200 dark:border-stone-800">
            <div>
              <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1.5">
                Gemini 文本模型选择
              </label>
              <select
                value={draftConfig.textModel}
                onChange={(e) => setDraftConfig((prev) => ({ ...prev, textModel: e.target.value }))}
                className="w-full px-3 py-2 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
              >
                <option value="gemini-4-hydrogen">gemini-4-hydrogen（极速均衡 · 推荐）</option>
                <option value="gemini-4-neon">gemini-4-neon（复杂推理与深度长文）</option>
                <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite（轻量低配额消耗）</option>
              </select>
            </div>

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

            <div className="text-2xs text-stone-500 pt-1">
              {envStatus?.hasGeminiKey
                ? '已检测到服务端环境变量 GEMINI_API_KEY。'
                : '服务端未检测到有效 GEMINI_API_KEY，请在 AI Studio 右侧「Settings > Secrets」中设置。'}
            </div>
          </div>
        ) : (
          /* Universal OpenAI-Compatible Options */
          <div className="space-y-4 p-4 bg-stone-50 dark:bg-stone-800/40 rounded-xl border border-stone-200 dark:border-stone-800">
            {/* Quick presets */}
            <div className="space-y-1.5">
              <span className="text-2xs text-stone-500 block">常用兼容端点快速填入：</span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    applyPreset({ baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' })
                  }
                  className="px-2.5 py-1 text-2xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-md hover:border-amber-500"
                >
                  DeepSeek V3
                </button>
                <button
                  type="button"
                  onClick={() =>
                    applyPreset({
                      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
                      model: 'qwen-plus',
                    })
                  }
                  className="px-2.5 py-1 text-2xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-md hover:border-amber-500"
                >
                  通义千问 Qwen
                </button>
                <button
                  type="button"
                  onClick={() =>
                    applyPreset({ baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' })
                  }
                  className="px-2.5 py-1 text-2xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-md hover:border-amber-500"
                >
                  OpenAI 官方
                </button>
                <button
                  type="button"
                  onClick={() =>
                    applyPreset({ baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5:14b' })
                  }
                  className="px-2.5 py-1 text-2xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-md hover:border-amber-500"
                >
                  本地 Ollama
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                  接口 Base URL
                </label>
                <input
                  type="text"
                  value={draftConfig.baseUrl}
                  onChange={(e) => setDraftConfig((prev) => ({ ...prev, baseUrl: e.target.value }))}
                  placeholder="https://api.openai.com/v1"
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                  文本模型 ID
                </label>
                <input
                  type="text"
                  value={draftConfig.textModel}
                  onChange={(e) => setDraftConfig((prev) => ({ ...prev, textModel: e.target.value }))}
                  placeholder="gpt-4o-mini / deepseek-chat"
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                  自定义生图接口路径（可选）
                </label>
                <input
                  type="text"
                  value={draftConfig.imageEndpoint}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({ ...prev, imageEndpoint: e.target.value }))
                  }
                  placeholder="留空则默认使用内置 Gemini 生图"
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                  自定义生图模型（可选）
                </label>
                <input
                  type="text"
                  value={draftConfig.imageModel}
                  onChange={(e) => setDraftConfig((prev) => ({ ...prev, imageModel: e.target.value }))}
                  placeholder="dall-e-3 / flux-schnell"
                  className="w-full px-3 py-2 text-xs font-mono bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                  外部检索 Webhook（可选）
                </label>
                <input
                  type="text"
                  value={draftConfig.searchEndpoint}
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
                      timeoutMs: parseInt(e.target.value, 10) || 30000,
                    }))
                  }
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none"
                />
              </div>
            </div>

            <div className="text-2xs text-stone-500 pt-1">
              {envStatus?.hasUniversalKey
                ? '已检测到服务端 UNIVERSAL_API_KEY 密钥，将由服务端代理安全附带鉴权头。'
                : '提示：如需对接鉴权云端接口，请在 AI Studio「Settings > Secrets」中配置 UNIVERSAL_API_KEY（本地无鉴权模型如 Ollama 可留空）。'}
            </div>
          </div>
        )}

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
