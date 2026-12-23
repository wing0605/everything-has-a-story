import React, { useState, useEffect } from 'react';
import { useStory } from '../../context/StoryContext';
import { X, Sparkles, Check } from 'lucide-react';

const TONE_PRESETS = [
  '真诚、平实、像朋友聊天，不说教',
  '温柔治愈、细腻有画面感',
  '干脆利落、大白话讲干货，零废话',
  '带点幽默自嘲的成年人清醒视角',
  '冷静理性、用数据和事实说话',
];

export const PersonaModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  const { persona, setPersona } = useStory();
  const [identity, setIdentity] = useState(persona.identity);
  const [audience, setAudience] = useState(persona.audience);
  const [tone, setTone] = useState(persona.tone);
  const [enabled, setEnabled] = useState(persona.enabled);

  useEffect(() => {
    if (isOpen) {
      setIdentity(persona.identity);
      setAudience(persona.audience);
      setTone(persona.tone);
      setEnabled(persona.enabled);
    }
  }, [isOpen, persona]);

  if (!isOpen) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setPersona({
      identity: identity.trim(),
      audience: audience.trim(),
      tone: tone.trim(),
      enabled,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
          <div>
            <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 font-editorial-serif flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600" />
              <span>我的公众号写作人设</span>
            </h3>
            <p className="text-2xs text-stone-500 mt-1">
              填好这 3 句话后会自动保存到本地硬盘，AI 每次写文章都会记住你的身份与口吻，让整本公众号像“同一个人写的”。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-stone-400 hover:text-stone-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-3.5">
          <label className="flex items-center justify-between p-3 rounded-xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-800 text-xs cursor-pointer">
            <span className="font-semibold text-stone-800 dark:text-stone-200">
              写作时自动带入我的个人人设
            </span>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="accent-amber-600 w-4 h-4 rounded"
            />
          </label>

          <div>
            <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
              1. 你是谁？（作者身份）
            </label>
            <input
              type="text"
              value={identity}
              onChange={(e) => setIdentity(e.target.value)}
              placeholder="例如：32岁二线城市普通上班族、全职宝妈、爱读书的自由职业者"
              className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
              2. 你主要写给谁看？（目标读者）
            </label>
            <input
              type="text"
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
              placeholder="例如：同样为生活努力的25-40岁打工人、新手父母、想攒钱的年轻人"
              className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block">
              3. 你喜欢什么样的表达口吻？
            </label>
            <input
              type="text"
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              placeholder="例如：真诚、平实、像朋友聊天，不说教"
              className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {TONE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTone(preset)}
                  className="px-2 py-0.5 text-2xs rounded bg-stone-100 dark:bg-stone-800 hover:bg-amber-50 dark:hover:bg-amber-950/30 text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-700"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
            <button type="button" onClick={onClose} className="px-4 py-2 text-xs text-stone-500">
              取消
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              <span>保存我的人设</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
