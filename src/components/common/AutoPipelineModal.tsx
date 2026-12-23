import React, { useState, useRef } from 'react';
import { useStory } from '../../context/StoryContext';
import { STYLE_MODES } from '../../data/defaultData';
import {
  AdaptationAngle,
  IllustrationItem,
  PublishAudit,
  StoryOutlineBeat,
  StoryStyleMode,
  TrendItem,
} from '../../types/story';
import {
  Play,
  Square,
  CheckCircle2,
  AlertCircle,
  Zap,
  ArrowRight,
  X,
  Loader2,
} from 'lucide-react';

interface PipelineStageStatus {
  id: string;
  label: string;
  status: 'pending' | 'running' | 'done' | 'error' | 'skipped';
  detail?: string;
}

export const AutoPipelineModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  const { createNewProject, apiConfig, persona } = useStory();

  const [topic, setTopic] = useState('35岁程序员转行在老小区旁开了间深夜洗车铺');
  const [styleMode, setStyleMode] = useState<StoryStyleMode>('urban_realism');
  const [customNotes, setCustomNotes] = useState('');
  const [enableTrendSearch, setEnableTrendSearch] = useState(false);
  const [enableCoverImage, setEnableCoverImage] = useState(false);
  const [angleChoiceIdx, setAngleChoiceIdx] = useState(0);

  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [resultSummary, setResultSummary] = useState<{ title: string; wordCount: number; images: number } | null>(null);

  const [stages, setStages] = useState<PipelineStageStatus[]>([
    { id: 'trend', label: '1. 热点/主题素材解析', status: 'pending' },
    { id: 'adapt', label: '2. 生成三视角改编方案', status: 'pending' },
    { id: 'outline', label: '3. 拆解四幕写作细纲', status: 'pending' },
    { id: 'write', label: '4. 去AI味正文创作', status: 'pending' },
    { id: 'package', label: '5. 配图规划与发布体检', status: 'pending' },
  ]);

  const abortRef = useRef<AbortController | null>(null);

  if (!isOpen) return null;

  const updateStage = (id: string, status: PipelineStageStatus['status'], detail?: string) => {
    setStages((prev) => prev.map((s) => (s.id === id ? { ...s, status, detail } : s)));
  };

  const appendLog = (line: string) => {
    setLogs((prev) => [...prev, `[${new Date().toLocaleTimeString('zh-CN')}] ${line}`]);
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setRunning(false);
    appendLog('已手动中止自动化流水线。');
  };

  const handleRunPipeline = async () => {
    if (!topic.trim() && !enableTrendSearch) {
      setErrorMsg('请输入故事主题或勾选“先由 AI 检索热点”。');
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    const signal = controller.signal;

    setRunning(true);
    setDone(false);
    setErrorMsg(null);
    setResultSummary(null);
    setLogs([]);
    setStages([
      { id: 'trend', label: '1. 热点/主题素材解析', status: 'pending' },
      { id: 'adapt', label: '2. 生成三视角改编方案', status: 'pending' },
      { id: 'outline', label: '3. 拆解四幕写作细纲', status: 'pending' },
      { id: 'write', label: '4. 去AI味正文创作', status: 'pending' },
      { id: 'package', label: '5. 配图规划与发布体检', status: 'pending' },
    ]);

    const modeMeta = STYLE_MODES[styleMode];
    const engineLabel = apiConfig.provider === 'universal' ? `Open API (${apiConfig.textModel})` : `Gemini (${apiConfig.textModel})`;
    appendLog(`启动真实流水线引擎：${engineLabel} · 体裁【${modeMeta.shortLabel}】`);

    try {
      // Stage 1: Trend Search or Direct Topic Material
      updateStage('trend', 'running');
      let selectedTrend: TrendItem | undefined;
      let userMaterialText = topic.trim();

      if (enableTrendSearch) {
        appendLog('正在调用 /api/search-trends 检索实时热点素材...');
        const trRes = await fetch('/api/search-trends', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({
            category: modeMeta.categories[0]?.id || 'social',
            keyword: topic.trim(),
            styleMode,
            apiConfig,
          }),
        });
        const trData = await trRes.json();
        if (!trRes.ok || !trData.success || !Array.isArray(trData.trends) || trData.trends.length === 0) {
          throw new Error(trData.error || '实时热点检索未能返回可用素材');
        }
        const firstTrend = trData.trends[0] as TrendItem | undefined;
        if (!firstTrend) {
          throw new Error('实时热点检索未能返回可用素材');
        }
        selectedTrend = firstTrend;
        userMaterialText = '';
        appendLog(`已选定热点素材：「${firstTrend.title}」`);
        updateStage('trend', 'done', firstTrend.title);
      } else {
        appendLog(`已装载主题素材：「${userMaterialText.slice(0, 32)}」`);
        updateStage('trend', 'done', '手动主题直投');
      }

      // Stage 2: Adapt into 3 Angles
      updateStage('adapt', 'running');
      appendLog('正在调用 /api/adapt-story 生成 3 种差异化切入角度...');
      const adaptRes = await fetch('/api/adapt-story', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          trendTitle: selectedTrend?.title || topic.trim(),
          trendSummary: selectedTrend?.summary || topic.trim(),
          userMaterial: userMaterialText || undefined,
          styleMode,
          persona,
          apiConfig,
        }),
      });
      const adaptData = await adaptRes.json();
      if (!adaptRes.ok || !adaptData.success || !Array.isArray(adaptData.angles) || adaptData.angles.length === 0) {
        throw new Error(adaptData.error || '三视角改编方案生成失败');
      }
      const allAngles: AdaptationAngle[] = adaptData.angles;
      const selectedAngle = allAngles[Math.min(angleChoiceIdx, allAngles.length - 1)] || allAngles[0];
      appendLog(`已选定视角【${selectedAngle.angleType}】：《${selectedAngle.title}》`);
      updateStage('adapt', 'done', selectedAngle.title);

      // Stage 3: Outline Breakdown
      updateStage('outline', 'running');
      appendLog('正在调用 /api/generate-outline 生成四幕写作细纲...');
      const outRes = await fetch('/api/generate-outline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          selectedAngle,
          userMaterial: userMaterialText || undefined,
          trendSummary: selectedTrend?.summary || undefined,
          styleMode,
          persona,
          apiConfig,
        }),
      });
      const outData = await outRes.json();
      if (!outRes.ok || !outData.success) {
        throw new Error(outData.error || '写作细纲生成失败');
      }
      const outline: StoryOutlineBeat[] = Array.isArray(outData.outline) ? outData.outline : [];
      appendLog(`四幕细纲完成（共 ${outline.length} 节）。`);
      updateStage('outline', 'done', `${outline.length} 幕细纲`);

      // Stage 4: Full Story Writing
      updateStage('write', 'running');
      appendLog('正在调用 /api/write-story 执行去AI味正文创作（预计需要 15-35 秒）...');
      const writeRes = await fetch('/api/write-story', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          title: selectedAngle.title,
          protagonist: selectedAngle.protagonist,
          angleType: selectedAngle.angleType,
          prototypeConnection: selectedAngle.prototypeConnection,
          coreAtmosphere: selectedAngle.coreAtmosphere,
          beats: selectedAngle.threeActBeats,
          outline,
          customNotes: customNotes.trim(),
          userMaterial: userMaterialText || undefined,
          trendSummary: selectedTrend?.summary || undefined,
          styleMode,
          persona,
          apiConfig,
        }),
      });
      const writeData = await writeRes.json();
      if (!writeRes.ok || !writeData.success || !writeData.content) {
        throw new Error(writeData.error || '正文创作失败');
      }
      const content = String(writeData.content).trim();
      const wordCount = content.replace(/\s+/g, '').length;
      const readingTimeMinutes = Math.max(1, Math.ceil(wordCount / 380));
      appendLog(`正文成稿完成！总计约 ${wordCount} 字。`);
      updateStage('write', 'done', `${wordCount} 字`);

      // Stage 5: Plan Illustrations + Pre-Publish Audit (+ optional Cover Gen)
      updateStage('package', 'running');
      appendLog('正在并行执行配图规划与发布合规体检...');

      const [illRes, auditRes] = await Promise.all([
        fetch('/api/plan-illustrations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({
            storyTitle: selectedAngle.title,
            storyContent: content,
            stylePreference: modeMeta.defaultStylePreset,
            styleMode,
            apiConfig,
          }),
        }),
        fetch('/api/pre-publish-audit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({
            storyTitle: selectedAngle.title,
            storyContent: content,
            prototypeIncident: selectedTrend?.summary || userMaterialText,
            styleMode,
            apiConfig,
          }),
        }),
      ]);

      const illData = await illRes.json().catch(() => ({}));
      const auditData = await auditRes.json().catch(() => ({}));

      let illustrations: IllustrationItem[] = Array.isArray(illData?.illustrations)
        ? illData.illustrations
        : [];
      const publishAudit: PublishAudit | undefined = auditData?.audit || undefined;

      if (enableCoverImage && illustrations.length > 0) {
        const cover = illustrations[0];
        appendLog('正在为封面首图调用生图接口（可随时点击“中止流水线”取消）...');
        try {
          const imgRes = await fetch('/api/generate-image-ai-stream', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal,
            body: JSON.stringify({
              promptEn: cover.promptEn,
              promptZh: cover.promptZh,
              aspectRatio: cover.aspectRatio || '16:9',
              apiConfig,
            }),
          });
          let finalImgUrl = '';
          let imgErrMsg = '';
          const ct = (imgRes.headers.get('content-type') || '').toLowerCase();
          if (ct.includes('text/event-stream') && imgRes.body) {
            const reader = imgRes.body.getReader();
            const decoder = new TextDecoder('utf-8');
            let buf = '';
            while (true) {
              const { done: streamDone, value } = await reader.read();
              if (streamDone) break;
              buf += decoder.decode(value, { stream: true });
              const lines = buf.split('\n');
              buf = lines.pop() || '';
              for (const rawLine of lines) {
                const line = rawLine.trim();
                if (!line.startsWith('data:')) continue;
                try {
                  const ev = JSON.parse(line.slice(5).trim());
                  if (ev.type === 'progress' && ev.message) {
                    appendLog(`封面生图：${ev.message}`);
                  } else if (ev.type === 'done' && ev.imageUrl) {
                    finalImgUrl = ev.imageUrl;
                  } else if (ev.type === 'error') {
                    imgErrMsg = ev.error || '生图未成功';
                  }
                } catch {
                  // ignore partial chunk
                }
              }
            }
          } else {
            const imgData = await imgRes.json().catch(() => ({}));
            if (imgData?.success && imgData?.imageUrl) {
              finalImgUrl = imgData.imageUrl;
            } else {
              imgErrMsg = imgData?.error || '未返回图片数据';
            }
          }

          if (finalImgUrl) {
            illustrations = illustrations.map((item, idx) =>
              idx === 0 ? { ...item, generatedImageUrl: finalImgUrl } : item
            );
            appendLog('封面首图生成成功！');
          } else {
            appendLog(`封面生图跳过：${imgErrMsg || '未返回图片数据'}`);
          }
        } catch (imgErr: any) {
          if (imgErr?.name === 'AbortError' || signal.aborted) {
            throw imgErr;
          }
          appendLog(`封面生图跳过：${imgErr?.message || '请求未完成'}`);
        }
      }

      updateStage('package', 'done', `${illustrations.length} 组配图方案`);

      // Atomic project creation directly into Step 4 (WeChat Styler)
      createNewProject(
        selectedAngle.title,
        styleMode,
        {
          trendSource: {
            mode: enableTrendSearch ? 'search' : 'manual',
            category: modeMeta.categories[0]?.id || 'social',
            selectedTrend,
            manualText: userMaterialText,
          },
          adaptation: {
            selectedAngle,
            allAngles,
          },
          storyDraft: {
            title: selectedAngle.title,
            protagonist: selectedAngle.protagonist,
            outline,
            content,
            wordCount,
            readingTimeMinutes,
          },
          illustrations,
          publishAudit,
        },
        4
      );

      setResultSummary({
        title: selectedAngle.title,
        wordCount,
        images: illustrations.filter((i) => i.generatedImageUrl).length,
      });
      setDone(true);
      appendLog('全流程自动成文完成，已写入本地草稿库并跳转微信排版预览。');
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setErrorMsg('流水线已取消');
      } else {
        const msg = err?.message || '自动化流水线执行失败';
        setErrorMsg(msg);
        appendLog(`流水线错误：${msg}`);
        setStages((prev) =>
          prev.map((s) => (s.status === 'running' ? { ...s, status: 'error' } : s))
        );
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
          <div>
            <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100 font-editorial-serif flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-600" />
              <span>自动化流水线成文系统</span>
            </h3>
            <p className="text-xs text-stone-500 mt-1">
              调用当前引擎（{apiConfig.provider === 'universal' ? `Open API · ${apiConfig.textModel}` : `Gemini · ${apiConfig.textModel}`}）串联执行全流程真实 AI 创作与微信排版。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={running}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
              故事主题 / 真实见闻 / AI实操需求
            </label>
            <textarea
              rows={2}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              disabled={running}
              placeholder="输入你想写的真实事件、一句话脑洞或热点关键词..."
              className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500 resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                创作体裁模式
              </label>
              <select
                value={styleMode}
                onChange={(e) => setStyleMode(e.target.value as StoryStyleMode)}
                disabled={running}
                className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
              >
                {Object.values(STYLE_MODES).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                视角自动选定偏好
              </label>
              <select
                value={angleChoiceIdx}
                onChange={(e) => setAngleChoiceIdx(Number(e.target.value))}
                disabled={running}
                className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
              >
                <option value={0}>方案 1（原声顺写 / 贴近生活第一视角）</option>
                <option value={1}>方案 2（事件切面 / 对照展开视角）</option>
                <option value={2}>方案 3（直白观察 / 反差吐槽视角）</option>
              </select>
            </div>
          </div>

          <div>
            <input
              type="text"
              value={customNotes}
              onChange={(e) => setCustomNotes(e.target.value)}
              disabled={running}
              placeholder="附加写作要求（可选，如：控制2000字、加入具体账目数字或对话细节）"
              className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
          </div>

          <div className="flex flex-wrap gap-4 text-2xs text-stone-600 dark:text-stone-400">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={enableTrendSearch}
                onChange={(e) => setEnableTrendSearch(e.target.checked)}
                disabled={running}
                className="accent-amber-600 rounded"
              />
              <span>先按关键词检索实时热点再改编</span>
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={enableCoverImage}
                onChange={(e) => setEnableCoverImage(e.target.checked)}
                disabled={running}
                className="accent-amber-600 rounded"
              />
              <span>自动为封面首图生成 AI 配图</span>
            </label>
          </div>

          {/* Action button */}
          <div className="flex items-center gap-2 pt-1">
            {!running ? (
              <button
                type="button"
                onClick={handleRunPipeline}
                className="flex-1 py-2.5 px-4 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-2 shadow-xs transition-colors"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{done ? '重新执行全流程自动成文' : '启动 5 步真实 AI 自动流水线'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStop}
                className="flex-1 py-2.5 px-4 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-2 shadow-xs transition-colors"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>中止流水线</span>
              </button>
            )}
          </div>
        </div>

        {/* 5-Stage Progress List */}
        <div className="space-y-1.5 p-3 rounded-xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200 dark:border-stone-800">
          {stages.map((st) => (
            <div key={st.id} className="flex items-center justify-between text-xs py-1">
              <div className="flex items-center gap-2">
                {st.status === 'done' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : st.status === 'running' ? (
                  <Loader2 className="w-3.5 h-3.5 text-amber-600 animate-spin shrink-0" />
                ) : st.status === 'error' ? (
                  <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                ) : (
                  <span className="w-3.5 h-3.5 rounded-full border border-stone-300 dark:border-stone-600 inline-block shrink-0" />
                )}
                <span
                  className={
                    st.status === 'running'
                      ? 'font-semibold text-amber-700 dark:text-amber-400'
                      : st.status === 'done'
                      ? 'text-stone-800 dark:text-stone-200'
                      : 'text-stone-400'
                  }
                >
                  {st.label}
                </span>
              </div>
              {st.detail && (
                <span className="text-2xs text-stone-500 font-mono truncate max-w-[200px]">
                  {st.detail}
                </span>
              )}
            </div>
          ))}
        </div>

        {/* Execution Log */}
        {logs.length > 0 && (
          <div className="p-3 rounded-xl bg-stone-950 text-stone-300 font-mono text-2xs space-y-1 max-h-32 overflow-y-auto">
            {logs.map((lg, i) => (
              <div key={i} className="leading-relaxed">
                {lg}
              </div>
            ))}
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl border bg-rose-50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-300 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {done && resultSummary && (
          <div className="p-3 rounded-xl border bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900 flex items-center justify-between gap-3">
            <div className="text-xs text-emerald-900 dark:text-emerald-200 min-w-0">
              <div className="font-bold truncate">《{resultSummary.title}》已完成</div>
              <div className="text-2xs opacity-80">
                共 {resultSummary.wordCount} 字 · 已跳转微信排版预览
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-semibold rounded-lg flex items-center gap-1 shrink-0"
            >
              <span>查看排版</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
