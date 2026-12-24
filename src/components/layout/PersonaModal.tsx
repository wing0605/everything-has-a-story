import React, { useState, useEffect, useRef } from 'react';
import { useStory } from '../../context/StoryContext';
import { StyleSampleItem } from '../../types/story';
import { X, Sparkles, Check, Plus, Trash2, Upload, FileText, BookMarked } from 'lucide-react';

const TONE_PRESETS = [
  '真诚、平实、像朋友聊天，不说教',
  '克制白描、多写动作与原话，零煽情',
  '干脆利落、大白话讲干货，零废话',
  '带点幽默自嘲的成年人清醒视角',
  '冷静理性、用数据和事实说话',
];

const MAX_SAMPLES = 3;
const MAX_SAMPLE_CHARS = 1200;

function stripMarkdownImagesForSample(raw: string): string {
  return (raw || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[插图\d+\]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const PersonaModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  const { persona, setPersona, currentProject } = useStory();
  const [identity, setIdentity] = useState(persona.identity);
  const [audience, setAudience] = useState(persona.audience);
  const [tone, setTone] = useState(persona.tone);
  const [enabled, setEnabled] = useState(persona.enabled);
  const [samples, setSamples] = useState<StyleSampleItem[]>(persona.styleSamples || []);
  const [importHint, setImportHint] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setIdentity(persona.identity);
      setAudience(persona.audience);
      setTone(persona.tone);
      setEnabled(persona.enabled);
      setSamples(Array.isArray(persona.styleSamples) ? persona.styleSamples : []);
      setImportHint(null);
    }
  }, [isOpen, persona]);

  if (!isOpen) return null;

  const currentDraftClean = stripMarkdownImagesForSample(currentProject?.storyDraft?.content || '');
  const canPullCurrentDraft = currentDraftClean.length >= 60 && samples.length < MAX_SAMPLES;

  const handleAddEmptySample = () => {
    if (samples.length >= MAX_SAMPLES) return;
    setSamples((prev) => [
      ...prev,
      { id: `dna-${Date.now()}-${prev.length + 1}`, title: '', excerpt: '' },
    ]);
    if (!enabled) setEnabled(true);
  };

  const handleUpdateSample = (idx: number, field: 'title' | 'excerpt', value: string) => {
    setSamples((prev) =>
      prev.map((item, i) =>
        i === idx
          ? {
              ...item,
              [field]: field === 'excerpt' ? value.slice(0, MAX_SAMPLE_CHARS) : value.slice(0, 60),
            }
          : item
      )
    );
  };

  const handleRemoveSample = (idx: number) => {
    setSamples((prev) => prev.filter((_, i) => i !== idx));
  };

  const handlePullFromCurrentDraft = () => {
    if (!canPullCurrentDraft) return;
    const title = (currentProject.storyDraft.title || currentProject.title || '当前文章节选').trim().slice(0, 60);
    const excerpt = currentDraftClean.slice(0, 800);
    setSamples((prev) => [
      ...prev,
      { id: `dna-${Date.now()}`, title, excerpt },
    ]);
    if (!enabled) setEnabled(true);
    setImportHint('已从当前正文提取片段，可按需删减，只保留最有你个人语感的段落。');
  };

  const handleImportSampleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || samples.length >= MAX_SAMPLES) return;
    try {
      const text = await file.text();
      const cleaned = stripMarkdownImagesForSample(text);
      if (cleaned.length < 20) {
        setImportHint('文件内容过短（至少需要 20 字有效正文）。');
        return;
      }
      const baseTitle = file.name.replace(/\.[^.]+$/, '').slice(0, 60);
      setSamples((prev) => [
        ...prev,
        { id: `dna-${Date.now()}`, title: baseTitle, excerpt: cleaned.slice(0, MAX_SAMPLE_CHARS) },
      ]);
      if (!enabled) setEnabled(true);
      setImportHint(
        cleaned.length > MAX_SAMPLE_CHARS
          ? `已导入「${baseTitle}」前 ${MAX_SAMPLE_CHARS} 字，建议挑出最能代表你文风的核心段落。`
          : `已导入范文「${baseTitle}」。`
      );
    } catch {
      setImportHint('读取文件失败，请直接复制文本粘贴到输入框中。');
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedSamples = samples
      .map((s, idx) => ({
        id: s.id || `dna-${idx + 1}`,
        title: s.title.trim().slice(0, 60),
        excerpt: s.excerpt.trim().slice(0, MAX_SAMPLE_CHARS),
      }))
      .filter((s) => s.excerpt.length >= 20)
      .slice(0, MAX_SAMPLES);

    setPersona({
      identity: identity.trim(),
      audience: audience.trim(),
      tone: tone.trim(),
      enabled,
      styleSamples: cleanedSamples,
    });
    onClose();
  };

  const validSampleCount = samples.filter((s) => s.excerpt.trim().length >= 20).length;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
          <div>
            <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 font-editorial-serif flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600" />
              <span>我的公众号写作人设 &amp; 范文 DNA</span>
            </h3>
            <p className="text-2xs text-stone-500 mt-1">
              保存到本地硬盘后，每次选题改编、起稿、润色与洗稿都会自动带入你的身份口吻与真实范文语感。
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

        <form onSubmit={handleSave} className="space-y-4">
          <label className="flex items-center justify-between p-3 rounded-xl bg-stone-50 dark:bg-stone-800/50 border border-stone-200 dark:border-stone-800 text-xs cursor-pointer">
            <span className="font-semibold text-stone-800 dark:text-stone-200">
              写作与洗稿时自动带入我的人设与范文 DNA
            </span>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="accent-amber-600 w-4 h-4 rounded"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                1. 你是谁？（作者身份）
              </label>
              <input
                type="text"
                value={identity}
                onChange={(e) => setIdentity(e.target.value)}
                placeholder="例如：32岁二线城市普通上班族、自由职业者"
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
                placeholder="例如：25-40岁打工人、新手父母、想攒钱的年轻人"
                className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            </div>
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

          {/* Section 4: Personal Style DNA Samples (Few-Shot Anchors) */}
          <div className="pt-3 border-t border-stone-100 dark:border-stone-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                  <BookMarked className="w-3.5 h-3.5 text-amber-600" />
                  <span>4. 个人范文 DNA 投喂（{validSampleCount}/{MAX_SAMPLES} 段）</span>
                </div>
                <p className="text-2xs text-stone-500 mt-0.5">
                  贴 1～3 段你自己写过或最喜欢的真文章片段（每段建议 200～800 字）。AI 会照着样文的句式长短、断句节奏与说话味道写，绝不照抄样文故事。
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.md,.markdown"
                  onChange={handleImportSampleFile}
                  className="hidden"
                />
                {canPullCurrentDraft && (
                  <button
                    type="button"
                    onClick={handlePullFromCurrentDraft}
                    className="px-2.5 py-1 text-2xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 hover:border-amber-500 text-stone-700 dark:text-stone-200 inline-flex items-center gap-1"
                  >
                    <FileText className="w-3 h-3 text-amber-600" />
                    <span>提取当前正文</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={samples.length >= MAX_SAMPLES}
                  className="px-2.5 py-1 text-2xs font-medium rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 hover:border-amber-500 text-stone-700 dark:text-stone-200 inline-flex items-center gap-1 disabled:opacity-40"
                >
                  <Upload className="w-3 h-3" />
                  <span>导入 txt/md</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddEmptySample}
                  disabled={samples.length >= MAX_SAMPLES}
                  className="px-2.5 py-1 text-2xs font-semibold rounded-lg bg-amber-600 hover:bg-amber-500 text-white inline-flex items-center gap-1 disabled:opacity-40"
                >
                  <Plus className="w-3 h-3" />
                  <span>添加范文</span>
                </button>
              </div>
            </div>

            {importHint && (
              <p className="text-2xs text-amber-700 dark:text-amber-400">{importHint}</p>
            )}

            {samples.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-stone-200 dark:border-stone-700 bg-stone-50/60 dark:bg-stone-800/30 text-center space-y-1.5">
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  还没添加范文样段。贴 1～2 段你自己写顺手的大白话文章，是去除 AI 味最管用的一招。
                </p>
                <button
                  type="button"
                  onClick={handleAddEmptySample}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>粘贴我的第一段范文</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {samples.map((sample, idx) => (
                  <div
                    key={sample.id || idx}
                    className="p-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50/70 dark:bg-stone-800/40 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-2xs font-mono font-semibold shrink-0">
                          DNA #{idx + 1}
                        </span>
                        <input
                          type="text"
                          value={sample.title}
                          onChange={(e) => handleUpdateSample(idx, 'title', e.target.value)}
                          placeholder="样文备注（选填，如：我的随笔口吻 / 喜欢的一篇专栏节选）"
                          className="flex-1 min-w-0 bg-transparent text-xs font-medium text-stone-800 dark:text-stone-200 placeholder:text-stone-400 focus:outline-none"
                        />
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-2xs font-mono text-stone-400">
                          {sample.excerpt.length}/{MAX_SAMPLE_CHARS}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveSample(idx)}
                          className="p-1 text-stone-400 hover:text-rose-600 transition-colors"
                          title="删除这段范文"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={4}
                      value={sample.excerpt}
                      onChange={(e) => handleUpdateSample(idx, 'excerpt', e.target.value)}
                      placeholder="在这里粘贴 200～800 字你觉得最像“真人说话”的文章片段（至少 20 字生效）..."
                      className="w-full px-2.5 py-2 text-xs leading-relaxed bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg text-stone-800 dark:text-stone-200 placeholder:text-stone-400 focus:outline-none focus:ring-1 focus:ring-amber-500 resize-y"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-stone-100 dark:border-stone-800">
            <button type="button" onClick={onClose} className="px-4 py-2 text-xs text-stone-500">
              取消
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" />
              <span>保存人设与范文 DNA</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
