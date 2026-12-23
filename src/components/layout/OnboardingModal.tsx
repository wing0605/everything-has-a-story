import React from 'react';
import { X, KeyRound, Zap, Send, Sparkles, ExternalLink } from 'lucide-react';

export const OnboardingModal: React.FC<{
  isOpen: boolean;
  onClose: (dontShowAgain?: boolean) => void;
  onOpenApiConfig: () => void;
  onOpenQuickDraft: () => void;
}> = ({ isOpen, onClose, onOpenApiConfig, onOpenQuickDraft }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-2xl space-y-5">
        <div className="flex items-start justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-2xs font-semibold mb-2">
              <Sparkles className="w-3 h-3" />
              <span>零基础新手 3 步发公众号</span>
            </div>
            <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100 font-editorial-serif">
              欢迎来到「万物皆可故事」
            </h3>
            <p className="text-xs text-stone-500 mt-1">
              不用懂排版、不用记语法、不用学代码，照着下面 3 步就能写出第一篇像样的公众号文章。
            </p>
          </div>
          <button
            type="button"
            onClick={() => onClose(false)}
            className="p-1 text-stone-400 hover:text-stone-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3">
          <div className="p-3.5 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-900/50 flex items-start gap-3">
            <div className="w-7 h-7 rounded-lg bg-amber-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
              1
            </div>
            <div className="flex-1 space-y-1.5">
              <div className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-amber-600" />
                <span>填入一个 AI 密钥（约 1 分钟，几块钱能写几百篇）</span>
              </div>
              <p className="text-2xs text-stone-600 dark:text-stone-400 leading-relaxed">
                推荐国内直连的 DeepSeek 或硅基流动（注册即送免费额度），密钥只存在你自己浏览器里。
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-0.5 text-2xs">
                <a
                  href="https://platform.deepseek.com/api_keys"
                  target="_blank"
                  rel="noreferrer"
                  className="text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-0.5 font-medium"
                >
                  去领 DeepSeek Key <ExternalLink className="w-3 h-3" />
                </a>
                <a
                  href="https://cloud.siliconflow.cn/account/ak"
                  target="_blank"
                  rel="noreferrer"
                  className="text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-0.5 font-medium"
                >
                  去领硅基流动 Key <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-800 flex items-start gap-3">
            <div className="w-7 h-7 rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 flex items-center justify-center font-bold text-xs shrink-0">
              2
            </div>
            <div className="space-y-1">
              <div className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-amber-600" />
                <span>点「一句话出稿」，或挑一条今日真实热榜</span>
              </div>
              <p className="text-2xs text-stone-500 leading-relaxed">
                只要说一句你想写的内容，AI 自动写完正文、免费生成 900×383 杂志风文字封面并排好微信版式。
              </p>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-800 flex items-start gap-3">
            <div className="w-7 h-7 rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 flex items-center justify-center font-bold text-xs shrink-0">
              3
            </div>
            <div className="space-y-1">
              <div className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                <Send className="w-3.5 h-3.5 text-emerald-600" />
                <span>照着模块 05「4 步发布清单」粘贴发公众号</span>
              </div>
              <p className="text-2xs text-stone-500 leading-relaxed">
                依次点复制标题、下载封面、复制排版正文、复制摘要，粘贴到微信公众平台即可发布！
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
          <button
            type="button"
            onClick={() => onClose(true)}
            className="text-2xs text-stone-400 hover:text-stone-600"
          >
            先逛逛范例，不再弹出
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose(true);
                onOpenApiConfig();
              }}
              className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold shadow-xs"
            >
              第一步：去填 AI 密钥
            </button>
            <button
              type="button"
              onClick={() => {
                onClose(true);
                onOpenQuickDraft();
              }}
              className="px-3.5 py-2 bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 rounded-xl text-xs font-semibold"
            >
              直接一句话出稿
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
