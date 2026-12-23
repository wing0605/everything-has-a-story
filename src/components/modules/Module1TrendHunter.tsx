import React, { useState, useEffect } from 'react';
import { useStory } from '../../context/StoryContext';
import { SAMPLE_TRENDS_BY_MODE, STYLE_MODES } from '../../data/defaultData';
import { StoryStyleMode, TrendItem, AdaptationAngle } from '../../types/story';
import {
  Search,
  Sparkles,
  Globe,
  PenTool,
  ArrowRight,
  ExternalLink,
  RotateCw,
  BookmarkCheck,
  CheckCircle2,
  FileText,
  AlertCircle,
  Flame,
} from 'lucide-react';

export const Module1TrendHunter: React.FC<{ onOpenApiConfig?: () => void }> = ({
  onOpenApiConfig,
}) => {
  const { currentProject, updateProject, setActiveStep, setStyleMode, apiConfig, persona } = useStory();

  const currentMode: StoryStyleMode = currentProject.styleMode || 'urban_realism';
  const modeMeta = STYLE_MODES[currentMode];

  const [mode, setMode] = useState<'search' | 'manual'>(currentProject.trendSource.mode || 'search');
  const [category, setCategory] = useState<string>(
    currentProject.trendSource.category || modeMeta.categories[0]?.id || 'social'
  );
  const [keyword, setKeyword] = useState<string>('');
  const [trends, setTrends] = useState<TrendItem[]>(
    SAMPLE_TRENDS_BY_MODE[currentMode] || SAMPLE_TRENDS_BY_MODE.urban_realism
  );
  const [selectedTrend, setSelectedTrend] = useState<TrendItem | undefined>(
    currentProject.trendSource.selectedTrend || trends[0]
  );
  const [manualText, setManualText] = useState<string>(currentProject.trendSource.manualText || '');

  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [isFetchingHot, setIsFetchingHot] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [lastSearchSource, setLastSearchSource] = useState<string | null>(null);

  const searchProviderNameMap: Record<string, string> = {
    builtin: '内置免费搜索',
    bocha: '博查 AI 搜索',
    tavily: 'Tavily 搜索',
    serper: 'Serper 搜索',
    searxng: 'SearXNG 自托管',
    custom: '自定义搜索',
    none: '已关闭联网',
  };
  const currentSearchLabel =
    searchProviderNameMap[apiConfig.searchProvider || 'builtin'] || '内置免费搜索';

  const [isAdapting, setIsAdapting] = useState<boolean>(false);
  const [adaptError, setAdaptError] = useState<string | null>(null);
  const [angles, setAngles] = useState<AdaptationAngle[]>(currentProject.adaptation.allAngles || []);
  const [activeAngleIdx, setActiveAngleIdx] = useState<number>(0);

  const topicChecklist = currentProject.trendSource.topicChecklist || {
    socialCurrency: false,
    infoGap: false,
    depthSupport: false,
  };
  const checkedTopicCount = [
    topicChecklist.socialCurrency,
    topicChecklist.infoGap,
    topicChecklist.depthSupport,
  ].filter(Boolean).length;

  const toggleTopicCheck = (key: keyof typeof topicChecklist) => {
    updateProject((prev) => ({
      ...prev,
      trendSource: {
        ...prev.trendSource,
        topicChecklist: {
          socialCurrency: prev.trendSource.topicChecklist?.socialCurrency || false,
          infoGap: prev.trendSource.topicChecklist?.infoGap || false,
          depthSupport: prev.trendSource.topicChecklist?.depthSupport || false,
          [key]: !(prev.trendSource.topicChecklist?.[key] || false),
        },
      },
    }));
  };

  const handleChangeStyleMode = (newMode: StoryStyleMode) => {
    setStyleMode(newMode);
    const nextMeta = STYLE_MODES[newMode];
    const nextSamples = SAMPLE_TRENDS_BY_MODE[newMode] || [];
    setCategory(nextMeta.categories[0]?.id || 'social');
    setTrends(nextSamples);
    setSelectedTrend(nextSamples[0]);
    setLastSearchSource(null);
    setSearchError(null);
    setAdaptError(null);
  };

  useEffect(() => {
    if (
      trends.length > 0 &&
      !trends.some((t) => t.id === selectedTrend?.id) &&
      !currentProject.trendSource.selectedTrend
    ) {
      setSelectedTrend(trends[0]);
    }
  }, [currentMode]);

  const handleFetchFreeHotBoard = async (source: 'baidu' | 'toutiao') => {
    setIsFetchingHot(true);
    setSearchError(null);
    try {
      const res = await fetch(`/api/hot-trends?source=${source}`);
      const data = await res.json();
      if (data.success && Array.isArray(data.items) && data.items.length > 0) {
        const mapped: TrendItem[] = data.items.map((it: any) => ({
          id: it.id,
          title: it.title,
          category: 'hot',
          summary: it.summary,
          humanInterestAngle: `${it.source}${it.hotScore ? ` · ${it.hotScore}` : ''}，点击右上角即可按「${modeMeta.shortLabel}」改编`,
          sourceSummary: it.source,
          sources: it.url ? [{ title: it.source, url: it.url }] : [],
        }));
        setTrends(mapped);
        setSelectedTrend(mapped[0]);
        if (data.isFallback) {
          setLastSearchSource('兜底精选话题（实时热榜接口暂不可达）');
          setSearchError('实时热榜接口当前不可达，已展示兜底精选话题，可稍后重试或使用「全网检索」。');
        } else {
          setLastSearchSource(
            data.source === 'toutiao'
              ? '今日头条实时热榜（实时抓取 · 0 AI 消耗）'
              : '百度实时热搜榜（实时抓取 · 0 AI 消耗）'
          );
        }
      } else {
        setSearchError(data.error || '暂时无法拉取今日热榜');
      }
    } catch {
      setSearchError('拉取热榜失败，请检查网络连接');
    } finally {
      setIsFetchingHot(false);
    }
  };

  const handleSearchTrends = async (directSearchOnly = false) => {
    setIsSearching(true);
    setSearchError(null);
    try {
      const res = await fetch('/api/search-trends', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          keyword,
          styleMode: currentMode,
          directSearchOnly,
          apiConfig,
        }),
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.trends) && data.trends.length > 0) {
        setTrends(data.trends);
        setSelectedTrend(data.trends[0]);
        setLastSearchSource(
          data.searchProviderLabel
            ? `${data.searchProviderLabel}${data.mode === 'direct-web-search' ? '（免 AI 消耗直出）' : ' + AI 提炼'}`
            : null
        );
        if (data.warning) {
          setSearchError(String(data.warning));
        }
      } else {
        setSearchError(data.error || '未检索到更多相关热点，已保留当前精选列表');
      }
    } catch {
      setSearchError('网络请求异常，请检查服务运行状态或接口配置');
    } finally {
      setIsSearching(false);
    }
  };

  const handleAdaptStory = async () => {
    if (mode === 'manual' && !manualText.trim()) {
      setAdaptError('请先在左侧输入或粘贴一段真实素材');
      return;
    }
    if (mode === 'search' && !selectedTrend) {
      setAdaptError('请先从左侧列表选定一条真实素材');
      return;
    }

    setIsAdapting(true);
    setAdaptError(null);
    try {
      const res = await fetch('/api/adapt-story', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trendTitle: selectedTrend?.title || '用户投喂素材',
          trendSummary: selectedTrend?.summary || manualText,
          userMaterial: mode === 'manual' ? manualText : undefined,
          styleMode: currentMode,
          persona,
          apiConfig,
        }),
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.angles) && data.angles.length > 0) {
        setAngles(data.angles);
        setActiveAngleIdx(0);
        updateProject((prev) => {
          const nextTitle = data.angles[0].title;
          const prevMaterial =
            prev.trendSource.mode === 'manual'
              ? (prev.trendSource.manualText || '').trim()
              : prev.trendSource.selectedTrend?.id || '';
          const nextMaterial =
            mode === 'manual' ? manualText.trim() : selectedTrend?.id || '';
          const topicChanged = prevMaterial !== nextMaterial || prev.storyDraft.title !== nextTitle;

          return {
            ...prev,
            title: nextTitle || prev.title,
            styleMode: currentMode,
            trendSource: {
              mode,
              category,
              selectedTrend: mode === 'search' ? selectedTrend : undefined,
              manualText: mode === 'manual' ? manualText : '',
            },
            adaptation: {
              selectedAngle: data.angles[0],
              allAngles: data.angles,
            },
            storyDraft: {
              ...prev.storyDraft,
              title: nextTitle,
              protagonist: data.angles[0].protagonist,
            },
            ...(topicChanged ? { publishAudit: undefined, wechatDraft: undefined } : {}),
          };
        });
      } else {
        setAdaptError(data.error || '生成方案失败，请重试');
      }
    } catch {
      setAdaptError('请求失败，请检查网络连接或接口配置');
    } finally {
      setIsAdapting(false);
    }
  };

  const handleSelectAngleAndProceed = (angle: AdaptationAngle) => {
    updateProject((prev) => {
      const titleChanged = (angle.title || '').trim() !== (prev.storyDraft.title || '').trim();
      return {
        ...prev,
        title: angle.title || prev.title,
        styleMode: currentMode,
        adaptation: {
          selectedAngle: angle,
          allAngles: angles,
        },
        storyDraft: {
          ...prev.storyDraft,
          title: angle.title,
          protagonist: angle.protagonist,
        },
        ...(titleChanged ? { publishAudit: undefined } : {}),
      };
    });
    setActiveStep(2);
  };

  const styleModeList = Object.values(STYLE_MODES);
  const currentAngle = angles[activeAngleIdx] || angles[0];

  return (
    <div className="flex flex-col gap-3 desk:h-full min-h-0">
      {/* Compact Top Control Bar: Style Mode Strip + Mode Toggle + Generate CTA */}
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 px-3 sm:px-4 py-2.5 rounded-xl shadow-2xs flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-1.5 overflow-x-auto min-w-0 max-w-full pb-0.5">
          {styleModeList.map((item) => {
            const isActive = currentMode === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleChangeStyleMode(item.id)}
                title={item.tagline}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-all border ${
                  isActive
                    ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 font-semibold'
                    : 'border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-400 hover:border-stone-300'
                }`}
              >
                {item.shortLabel}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="flex items-center p-0.5 bg-stone-100 dark:bg-stone-800 rounded-lg">
            <button
              onClick={() => setMode('search')}
              className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'search'
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-2xs'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              <Globe className="w-3.5 h-3.5 text-amber-600" />
              <span>联网热点</span>
            </button>
            <button
              onClick={() => setMode('manual')}
              className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'manual'
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-2xs'
                  : 'text-stone-500 hover:text-stone-900'
              }`}
            >
              <PenTool className="w-3.5 h-3.5 text-amber-600" />
              <span>手动投喂</span>
            </button>
          </div>

          <button
            onClick={handleAdaptStory}
            disabled={isAdapting || (mode === 'manual' && !manualText.trim()) || (mode === 'search' && !selectedTrend)}
            className="flex items-center gap-1.5 px-4 py-1.5 bg-amber-600 hover:bg-amber-500 text-white font-semibold text-xs rounded-lg transition-colors shadow-2xs disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Sparkles className={`w-3.5 h-3.5 ${isAdapting ? 'animate-spin' : ''}`} />
            <span>{isAdapting ? '生成方案中...' : `按「${modeMeta.shortLabel}」生成3视角`}</span>
          </button>
        </div>
      </div>

      {/* Main Split-Pane Workspace */}
      <div className="desk:flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left Pane: Trend Source / Material Input (6 cols) */}
        <div className="xl:col-span-6 min-w-0 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 shadow-2xs flex flex-col desk:min-h-0 desk:overflow-hidden">
          {mode === 'search' ? (
            <>
              {/* Compact Search Bar */}
              <div className="space-y-2.5 pb-3 border-b border-stone-100 dark:border-stone-800 shrink-0">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-bold text-stone-900 dark:text-stone-100">
                      实时热点与事件素材库
                    </span>
                    <button
                      type="button"
                      onClick={onOpenApiConfig}
                      className="px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-[10px] font-medium text-stone-600 dark:text-stone-300 hover:border-amber-500 transition-colors"
                      title="点击切换联网搜索引擎（内置免费 / 博查 / Tavily / SearXNG）"
                    >
                      引擎：{currentSearchLabel}
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleFetchFreeHotBoard('baidu')}
                      disabled={isFetchingHot}
                      className="px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-2xs font-semibold hover:bg-rose-100 flex items-center gap-1 disabled:opacity-50"
                      title="免费拉取今日百度实时热搜（不消耗 AI 额度）"
                    >
                      <Flame className="w-3 h-3" />
                      <span>{isFetchingHot ? '拉取中...' : '百度热搜'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFetchFreeHotBoard('toutiao')}
                      disabled={isFetchingHot}
                      className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300 text-2xs font-semibold hover:bg-amber-100 flex items-center gap-1 disabled:opacity-50"
                      title="免费拉取今日头条实时热榜（不消耗 AI 额度）"
                    >
                      <Flame className="w-3 h-3" />
                      <span>头条热榜</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {modeMeta.categories.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setCategory(c.id)}
                      className={`px-2.5 py-1 text-2xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                        category === c.id
                          ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 font-semibold'
                          : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-400'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
                    <input
                      type="text"
                      placeholder={
                        currentMode === 'ai_tutorial'
                          ? '输入 AI 关键词 (如: MCP/工作流/Agent)'
                          : currentMode === 'finance'
                          ? '输入理财关键词 (如: 黄金/存款/提前还贷)'
                          : '输入关键词联网搜索全网资讯...'
                      }
                      value={keyword}
                      onChange={(e) => setKeyword(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSearchTrends(false)}
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSearchTrends(true)}
                    disabled={isSearching}
                    title="直接返回搜索引擎的实时资讯，不消耗大模型额度"
                    className="px-2.5 py-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-700 border border-stone-200 dark:border-stone-700 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    纯搜直出
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSearchTrends(false)}
                    disabled={isSearching}
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <RotateCw className={`w-3.5 h-3.5 ${isSearching ? 'animate-spin' : ''}`} />
                    <span>{isSearching ? '检索中...' : '全网检索'}</span>
                  </button>
                </div>

                <div
                  className={`text-[11px] ${
                    lastSearchSource
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-stone-500 dark:text-stone-400'
                  }`}
                >
                  {lastSearchSource
                    ? `当前素材来源：${lastSearchSource}`
                    : '当前为内置参考选题示例，点击「百度热搜 / 头条热榜 / 全网检索」可实时抓取全网最新素材'}
                </div>
              </div>

              {searchError && (
                <div className="mt-2.5 p-2.5 bg-amber-50 dark:bg-amber-950/20 text-amber-900 dark:text-amber-300 text-2xs rounded-lg border border-amber-200 dark:border-amber-900 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <span className="flex items-center gap-1.5 flex-1 min-w-[200px]">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{searchError}</span>
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setMode('manual')}
                      className="px-2 py-0.5 bg-white dark:bg-stone-900 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200 rounded text-2xs hover:bg-amber-100/50"
                    >
                      改用手动投喂
                    </button>
                    {onOpenApiConfig && (
                      <button
                        type="button"
                        onClick={onOpenApiConfig}
                        className="px-2 py-0.5 bg-amber-600 text-white rounded text-2xs"
                      >
                        接口配置
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Scrollable Trend List */}
              <div className="max-h-[420px] desk:max-h-none desk:flex-1 min-h-0 overflow-y-auto space-y-2.5 pt-3 pr-1">
                {trends.map((trend) => {
                  const isSelected = selectedTrend?.id === trend.id;
                  return (
                    <div
                      key={trend.id}
                      onClick={() => setSelectedTrend(trend)}
                      className={`p-3.5 rounded-xl border text-left cursor-pointer transition-all ${
                        isSelected
                          ? 'border-amber-600 dark:border-amber-500 bg-amber-50/40 dark:bg-amber-950/15 ring-1 ring-amber-600/20'
                          : 'border-stone-200 dark:border-stone-800 hover:border-stone-300 bg-stone-50/40 dark:bg-stone-900/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100 leading-snug">
                          {trend.title}
                        </h3>
                        {isSelected && <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />}
                      </div>

                      <p className="mt-1.5 text-xs text-stone-600 dark:text-stone-400 line-clamp-2 leading-relaxed">
                        {trend.summary}
                      </p>

                      <div className="mt-2 pt-2 border-t border-stone-200/50 dark:border-stone-800/60 flex items-center justify-between gap-2 text-2xs text-stone-500">
                        <span className="truncate">切入点：{trend.humanInterestAngle}</span>
                        {trend.sources && trend.sources.length > 0 && (
                          <a
                            href={trend.sources[0].url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-400 hover:underline shrink-0"
                          >
                            <span>信源</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="flex flex-col h-full min-h-0 space-y-3">
              <div className="flex items-center justify-between shrink-0">
                <label className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-amber-600" />
                  <span>
                    {currentMode === 'ai_tutorial'
                      ? '投喂真实实验记录 / 工具文档 / 需求痛点'
                      : '投喂真实事件见闻 / 新闻片段 / 亲身经历'}
                  </span>
                </label>
                <span className="text-2xs text-stone-400 font-mono tabular-nums">{manualText.length} 字</span>
              </div>

              <textarea
                placeholder={
                  currentMode === 'ai_tutorial'
                    ? '粘贴你的真实AI实验需求、报错日志或实用工作流说明...'
                    : '粘贴你看到的新闻见闻、聊天截图记录或日常小事，右上角按钮将自动重构为短篇故事视角...'
                }
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                className="flex-1 min-h-[240px] desk:min-h-0 w-full p-4 text-sm bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700 rounded-xl focus:outline-none focus:ring-1 focus:ring-amber-500 leading-relaxed font-editorial-sans resize-none"
              />
            </div>
          )}
        </div>

        {/* Right Pane: Tabbed 3 Adaptation Angles (6 cols) */}
        <div className="xl:col-span-6 min-w-0 bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-xl p-4 shadow-2xs flex flex-col desk:min-h-0 desk:overflow-hidden">
          {adaptError && (
            <div className="mb-3 p-3 bg-rose-50 dark:bg-rose-950/20 text-rose-800 dark:text-rose-300 text-xs rounded-lg border border-rose-200 dark:border-rose-900 flex items-center justify-between gap-2 shrink-0">
              <span className="flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{adaptError}</span>
              </span>
              {onOpenApiConfig && (
                <button
                  onClick={onOpenApiConfig}
                  className="px-2.5 py-1 bg-rose-700 text-white rounded text-2xs font-semibold shrink-0"
                >
                  切换接口
                </button>
              )}
            </div>
          )}

          {angles.length > 0 && currentAngle ? (
            <>
              {/* Angle Switcher Tabs */}
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-stone-100 dark:border-stone-800 shrink-0">
                <div className="flex items-center gap-1.5 overflow-x-auto">
                  {angles.map((angle, idx) => {
                    const active = idx === activeAngleIdx;
                    return (
                      <button
                        key={angle.angleId || idx}
                        onClick={() => setActiveAngleIdx(idx)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
                          active
                            ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900 font-semibold'
                            : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 hover:text-stone-900'
                        }`}
                      >
                        视角 0{idx + 1} · {angle.angleType.slice(0, 8)}
                      </button>
                    );
                  })}
                </div>
                <span className="text-2xs text-amber-700 dark:text-amber-400 font-medium flex items-center gap-1 shrink-0">
                  <BookmarkCheck className="w-3.5 h-3.5" />
                  <span>{currentProject.adaptation.selectedAngle?.angleId === currentAngle.angleId ? '当前选定' : '预览中'}</span>
                </span>
              </div>

              {/* Scrollable Angle Details */}
              <div className="max-h-[460px] desk:max-h-none desk:flex-1 min-h-0 overflow-y-auto py-3 pr-1 space-y-3">
                <div className="text-2xs font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                  {currentAngle.angleType}
                </div>

                <h3 className="text-xl font-bold text-stone-900 dark:text-stone-100 font-editorial-serif leading-snug">
                  {currentAngle.title}
                </h3>

                <div className="p-3 bg-stone-50 dark:bg-stone-800/60 rounded-lg text-xs space-y-1 border border-stone-200/50 dark:border-stone-800">
                  <span className="text-stone-400 font-medium block">
                    {currentMode === 'ai_tutorial' ? '目标受众与实战场景' : '主角人设与处境'}
                  </span>
                  <p className="text-stone-800 dark:text-stone-200 font-medium leading-relaxed">
                    {currentAngle.protagonist}
                  </p>
                </div>

                <div className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  <span className="font-semibold text-stone-700 dark:text-stone-300">原型转化逻辑：</span>
                  {currentAngle.prototypeConnection}
                </div>

                <div className="space-y-2 pt-1 text-xs text-stone-700 dark:text-stone-300">
                  <div className="p-3 rounded-lg bg-amber-50/40 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/30">
                    <span className="font-semibold text-amber-900 dark:text-amber-300 block mb-0.5">
                      【起】切入铺垫
                    </span>
                    <p className="leading-relaxed">{currentAngle.threeActBeats?.setup}</p>
                  </div>
                  <div className="p-3 rounded-lg bg-stone-50 dark:bg-stone-800/40 border border-stone-200/60 dark:border-stone-800">
                    <span className="font-semibold text-stone-900 dark:text-stone-100 block mb-0.5">
                      【承】核心冲突推进
                    </span>
                    <p className="leading-relaxed">{currentAngle.threeActBeats?.confrontation}</p>
                  </div>
                  <div className="p-3 rounded-lg bg-stone-50 dark:bg-stone-800/40 border border-stone-200/60 dark:border-stone-800">
                    <span className="font-semibold text-stone-900 dark:text-stone-100 block mb-0.5">
                      【转合】余韵与留白
                    </span>
                    <p className="leading-relaxed">{currentAngle.threeActBeats?.resolution}</p>
                  </div>
                </div>

                {currentAngle.coreAtmosphere && (
                  <p className="text-2xs text-stone-500 italic">
                    核心氛围要素：{currentAngle.coreAtmosphere}
                  </p>
                )}

                {/* Real WeChat SOP: 3-Question Topic Validation */}
                <div className="pt-2 border-t border-stone-100 dark:border-stone-800 space-y-2">
                  <div className="flex items-center justify-between text-2xs">
                    <span className="font-semibold text-stone-700 dark:text-stone-300">
                      公众号选题验证三问（防自嗨自检）
                    </span>
                    <span
                      className={`font-mono tabular-nums font-semibold ${
                        checkedTopicCount === 3
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-stone-400'
                      }`}
                    >
                      {checkedTopicCount} / 3 项通过
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                    {(
                      [
                        { key: 'socialCurrency', title: '社交货币', desc: '转发朋友圈显品味或共鸣' },
                        { key: 'infoGap', title: '信息增量', desc: '有反直觉洞察或实操干货' },
                        { key: 'depthSupport', title: '深度支撑', desc: '足够撑起 1500+ 字完整脉络' },
                      ] as const
                    ).map((item) => {
                      const active = topicChecklist[item.key];
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => toggleTopicCheck(item.key)}
                          className={`p-2 rounded-lg border text-left transition-colors ${
                            active
                              ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30'
                              : 'border-stone-200 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-800/30 hover:border-stone-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 text-2xs font-semibold text-stone-800 dark:text-stone-200">
                            <span>{item.title}</span>
                            {active && <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />}
                          </div>
                          <div className="text-[10px] text-stone-500 dark:text-stone-400 mt-0.5 leading-snug">
                            {item.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Docked Action Footer */}
              <div className="pt-3 border-t border-stone-100 dark:border-stone-800 flex items-center justify-between gap-3 shrink-0">
                <span className="text-2xs text-stone-500 truncate">
                  点击确认后将自动带入模块 02 生成细纲与正文
                </span>
                <button
                  onClick={() => handleSelectAngleAndProceed(currentAngle)}
                  className="px-5 py-2 bg-stone-900 hover:bg-stone-800 dark:bg-stone-100 dark:text-stone-900 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>选定此角度并进入写作</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-6 space-y-3 text-stone-400">
              <Sparkles className="w-8 h-8 text-amber-500/70" />
              <div className="text-sm font-semibold text-stone-700 dark:text-stone-300">
                在左侧选定一条真实素材，然后点击右上角「生成3视角」
              </div>
              <p className="text-xs max-w-sm leading-relaxed">
                系统将按当前体裁（{modeMeta.name}）提炼 3 套差异化的公众号成稿方案，供你对比筛选。
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
