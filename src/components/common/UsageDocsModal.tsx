import React, { useState } from 'react';
import {
  BookOpen,
  Server,
  GitBranch,
  Terminal,
  HardDrive,
  Sparkles,
  Zap,
  Globe,
  Check,
  Copy,
} from 'lucide-react';

type DocTab = 'openapi' | 'git' | 'pipeline' | 'local' | 'deploy';

const TABS: { id: DocTab; label: string; icon: React.ReactNode }[] = [
  { id: 'openapi', label: 'Open API 通用配置', icon: <Globe className="w-3.5 h-3.5" /> },
  { id: 'git', label: 'Git 命令同步', icon: <GitBranch className="w-3.5 h-3.5" /> },
  { id: 'pipeline', label: '灵感与流水线', icon: <Zap className="w-3.5 h-3.5" /> },
  { id: 'local', label: '本地账号存储', icon: <HardDrive className="w-3.5 h-3.5" /> },
  { id: 'deploy', label: '部署指南', icon: <Server className="w-3.5 h-3.5" /> },
];

const ENV_SNIPPET = `PORT=3000
SESSION_SECRET="replace-with-random-secret"

# Open API 通用标准配置 (OpenAI / DeepSeek / Qwen / Ollama 等)
UNIVERSAL_API_BASE_URL="https://api.deepseek.com/v1"
UNIVERSAL_API_KEY="sk-your-key-here"
UNIVERSAL_API_MODEL="deepseek-chat"

# 可选：Gemini 内置引擎
GEMINI_API_KEY="your-gemini-key"

# 可选：Git 命令行同步私有仓库 (PAT，无 OAuth)
GITHUB_TOKEN="github_pat_your-token"`;

const DEPLOY_SNIPPET = `# 1. 安装依赖
npm install

# 2. 开发模式启动（端口 3000）
npm run dev

# 3. 生产环境校验、构建与启动
npm run lint
npm run build
NODE_ENV=production npm start`;

const GIT_CLI_SNIPPET = `# 在终端使用 GitHub CLI 快速创建空私有仓库
gh repo create wechat-stories-private --private

# 或者在工作台「Git 同步」弹窗直接填入远端地址：
# HTTPS: https://github.com/<你的用户名>/wechat-stories-private.git
# SSH:   git@github.com:<你的用户名>/wechat-stories-private.git`;

export const UsageDocsModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<DocTab>('openapi');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // Clipboard fallback ignored inside sandboxed contexts
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl max-w-3xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between pb-3 border-b border-stone-100 dark:border-stone-800 shrink-0">
          <div>
            <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100 font-editorial-serif flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-amber-600" />
              <span>使用说明与私有化部署文档</span>
            </h3>
            <p className="text-xs text-stone-500 mt-1">
              覆盖 Open API 通用配置、Git 命令同步、每日灵感、自动化流水线与完整本地/服务器部署方案（详情另见根目录 README.md 与 DEPLOY.md）。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
          >
            ✕
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-1.5 pb-1 shrink-0">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                activeTab === tab.id
                  ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                  : 'bg-stone-50 dark:bg-stone-800/60 text-stone-600 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:border-amber-500'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto space-y-4 text-xs text-stone-700 dark:text-stone-300 leading-relaxed pr-1">
          {activeTab === 'openapi' && (
            <div className="space-y-3">
              <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 space-y-2">
                <h4 className="font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                  <Globe className="w-4 h-4 text-amber-600" />
                  <span>Open API 通用标准协议接入</span>
                </h4>
                <p className="text-stone-600 dark:text-stone-400">
                  工作台优先支持标准 OpenAI Compatible 协议（<code className="font-mono text-stone-900 dark:text-stone-100">/v1/chat/completions</code>、<code className="font-mono text-stone-900 dark:text-stone-100">/v1/models</code> 与 <code className="font-mono text-stone-900 dark:text-stone-100">/v1/images/generations</code>）。
                  点击右上角「接口配置」即可一键切换 <strong>OpenAI、DeepSeek、通义千问、OpenRouter、硅基流动</strong> 或自建 OneAPI / Ollama 服务。
                </p>
              </div>

              <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200 dark:border-stone-800 space-y-2">
                <h5 className="font-bold text-stone-900 dark:text-stone-100">配置步骤</h5>
                <ol className="list-decimal pl-4 space-y-1.5 text-stone-600 dark:text-stone-400">
                  <li>
                    在服务端 <code className="font-mono text-stone-900 dark:text-stone-100">.env</code> 文件或系统环境变量中配置 <code className="font-mono text-stone-900 dark:text-stone-100">UNIVERSAL_API_KEY</code>（密钥仅存服务端，前端不输入不留存明文）。
                  </li>
                  <li>
                    打开「接口配置」选择通用 Open API 引擎，填写或点击预设填充 Base URL（例如 <code className="font-mono">https://api.deepseek.com/v1</code>）。
                  </li>
                  <li>
                    点击 <strong>「从 /models 拉取」</strong> 自动查询该端点的全部可用模型并点击选中，或手动填写模型 ID（如 <code className="font-mono">deepseek-chat</code>、<code className="font-mono">gpt-4o</code>、<code className="font-mono">qwen-plus</code>）。
                  </li>
                  <li>
                    生图支持配置兼容的 <code className="font-mono">/images/generations</code> 地址，或留空自动回退到服务端备用图像能力。
                  </li>
                </ol>
              </div>
            </div>
          )}

          {activeTab === 'git' && (
            <div className="space-y-3">
              <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200 dark:border-stone-800 space-y-2">
                <h4 className="font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                  <GitBranch className="w-4 h-4 text-amber-600" />
                  <span>Git 命令行同步仓库（无 OAuth）</span>
                </h4>
                <p className="text-stone-600 dark:text-stone-400">
                  工作台完全不依赖 GitHub OAuth 授权回调，而是直接在服务器本地的 <code className="font-mono text-stone-900 dark:text-stone-100">.local-data/git-repo</code> 中调用系统 <code className="font-mono text-stone-900 dark:text-stone-100">git</code> 命令（<code className="font-mono">init / remote / ls-remote / add / commit / push / pull --rebase</code>）同步你的私有仓库。
                </p>
              </div>

              <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200 dark:border-stone-800 space-y-2">
                <h5 className="font-bold text-stone-900 dark:text-stone-100">同步目录结构</h5>
                <ul className="list-disc pl-4 space-y-1 font-mono text-2xs text-stone-600 dark:text-stone-400">
                  <li>README.md（自动生成的仓库作品索引）</li>
                  <li>stories/&lt;故事标题-ID&gt;/正文.md（纯正文与标题摘要）</li>
                  <li>stories/&lt;故事标题-ID&gt;/公众号排版.html（已排版完成可直接粘贴到微信后台）</li>
                  <li>stories/&lt;故事标题-ID&gt;/project.json（完整工程数据快照，支持 pull 恢复）</li>
                </ul>
              </div>

              <div className="p-4 rounded-xl bg-stone-900 text-stone-100 space-y-2 relative">
                <div className="flex items-center justify-between text-2xs text-stone-400">
                  <span className="flex items-center gap-1.5">
                    <Terminal className="w-3.5 h-3.5 text-amber-400" />
                    终端快速建库参考命令
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy('git-cli', GIT_CLI_SNIPPET)}
                    className="px-2 py-0.5 rounded bg-stone-800 hover:bg-stone-700 text-stone-200 flex items-center gap-1"
                  >
                    {copiedId === 'git-cli' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedId === 'git-cli' ? '已复制' : '复制'}</span>
                  </button>
                </div>
                <pre className="font-mono text-2xs whitespace-pre-wrap leading-relaxed text-stone-200">
                  {GIT_CLI_SNIPPET}
                </pre>
              </div>
            </div>
          )}

          {activeTab === 'pipeline' && (
            <div className="space-y-3">
              <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200 dark:border-stone-800 space-y-2">
                <h4 className="font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-600" />
                  <span>每日随机灵感盲盒 + AI 实时生成</span>
                </h4>
                <p className="text-stone-600 dark:text-stone-400">
                  支持按「现实特稿 / 修仙长生 / 微奇幻 / 理财财商 / AI 实操教程」5 大风格筛选，也可输入自定义关键词种子点击 <strong>「AI 实时生成今日灵感」</strong>，调用后端通用模型实时产出 4 条当日新切角。选定后自动新建草稿并填入背景设定与标题切角。
                </p>
              </div>

              <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200 dark:border-stone-800 space-y-2">
                <h4 className="font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                  <Zap className="w-4 h-4 text-amber-600" />
                  <span>5 步全自动成文流水线</span>
                </h4>
                <p className="text-stone-600 dark:text-stone-400">
                  点击顶部「自动成文流水线」输入创作主题，系统将依次调用真实后端 AI 接口执行：
                </p>
                <ol className="list-decimal pl-4 space-y-1 text-stone-600 dark:text-stone-400">
                  <li>（可选）实时联网热点背景检索与切入角度提炼</li>
                  <li>深度故事切角改编与风格基调锁定</li>
                  <li>结构化章节大纲规划（含情绪曲线与反转点）</li>
                  <li>长篇正文全量撰写</li>
                  <li>插画方案、发布前自检建议（可选同时生成封面图）与自动跳转「04 微信排版」</li>
                </ol>
              </div>
            </div>
          )}

          {activeTab === 'local' && (
            <div className="space-y-3">
              <div className="p-4 rounded-xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200 dark:border-stone-800 space-y-2">
                <h4 className="font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-amber-600" />
                  <span>纯本地账号认证与硬盘持久化</span>
                </h4>
                <p className="text-stone-600 dark:text-stone-400">
                  工作台不依赖任何外部账号系统或云端托管数据库。所有本地注册用户的密码均使用 Node.js <code className="font-mono text-stone-900 dark:text-stone-100">crypto.scrypt</code> 加盐哈希，登录后通过 HMAC-SHA256 签名的 <code className="font-mono text-stone-900 dark:text-stone-100">HttpOnly</code> Cookie 维持会话。
                </p>
                <ul className="list-disc pl-4 space-y-1 text-stone-600 dark:text-stone-400">
                  <li>账号与工程同步数据保存在服务器 <code className="font-mono text-stone-900 dark:text-stone-100">.local-data/workbench-db.json</code></li>
                  <li>浏览器端实时持久化所有草稿，并支持一键导出 / 导入整库 JSON 备份</li>
                  <li>配合 Git 命令同步功能，可实现「本地硬盘 + 私有 Git 仓库」双保险</li>
                </ul>
              </div>
            </div>
          )}

          {activeTab === 'deploy' && (
            <div className="space-y-3">
              <div className="p-4 rounded-xl bg-stone-900 text-stone-100 space-y-2">
                <div className="flex items-center justify-between text-2xs text-stone-400">
                  <span>1. 环境变量配置 (.env)</span>
                  <button
                    type="button"
                    onClick={() => handleCopy('env', ENV_SNIPPET)}
                    className="px-2 py-0.5 rounded bg-stone-800 hover:bg-stone-700 text-stone-200 flex items-center gap-1"
                  >
                    {copiedId === 'env' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedId === 'env' ? '已复制' : '复制'}</span>
                  </button>
                </div>
                <pre className="font-mono text-2xs whitespace-pre-wrap leading-relaxed text-stone-200">
                  {ENV_SNIPPET}
                </pre>
              </div>

              <div className="p-4 rounded-xl bg-stone-900 text-stone-100 space-y-2">
                <div className="flex items-center justify-between text-2xs text-stone-400">
                  <span>2. 安装、开发与生产部署命令（Node 20+ / Git 2.30+）</span>
                  <button
                    type="button"
                    onClick={() => handleCopy('deploy', DEPLOY_SNIPPET)}
                    className="px-2 py-0.5 rounded bg-stone-800 hover:bg-stone-700 text-stone-200 flex items-center gap-1"
                  >
                    {copiedId === 'deploy' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedId === 'deploy' ? '已复制' : '复制'}</span>
                  </button>
                </div>
                <pre className="font-mono text-2xs whitespace-pre-wrap leading-relaxed text-stone-200">
                  {DEPLOY_SNIPPET}
                </pre>
              </div>

              <p className="text-2xs text-stone-500">
                更多生产环境配置（PM2 守护进程、Nginx 反向代理超时设置、SSH 免密同步与备份恢复）请直接查阅项目根目录的 <code className="font-mono">DEPLOY.md</code>。
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
