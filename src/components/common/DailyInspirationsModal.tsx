import React, { useState, useEffect } from 'react';
import { useStory } from '../../context/StoryContext';
import { STYLE_MODES } from '../../data/defaultData';
import { StoryStyleMode } from '../../types/story';
import { Sparkles, RefreshCw, ArrowRight, X, Wand2, AlertCircle, Calendar } from 'lucide-react';

interface InspirationItem {
  id: string;
  category: string;
  title: string;
  hook: string;
  protagonist: string;
  conflict: string;
  suggestedMode: StoryStyleMode;
}

const CURATED_INSPIRATION_POOL: InspirationItem[] = [
  {
    id: 'insp-1',
    category: '人间烟火 / 城市夜归',
    title: '深夜地铁末班车上，陌生人交换的半盒烟',
    hook: '连续加班三个月的测试工程师在末班车上遇到一个拎着空外卖箱的同行，两人在冷风站台各自投了一枚硬币。',
    protagonist: '35岁大厂测试工程师老林',
    conflict: '面临裁员与房贷双重压力，却在陌生同行手里接过一点微弱体面。',
    suggestedMode: 'urban_realism',
  },
  {
    id: 'insp-2',
    category: '职场生存 / 述职暗涌',
    title: '年终述职PPT里被删掉的那一页',
    hook: '入职五年的老员工在交出完美述职报告的前夜，把过去三年所有踩过的坑做进了一份「失败项目备忘录」。',
    protagonist: '供应链主管方姐',
    conflict: '保住安稳饭碗，还是替即将调走的新人留一份真实的避坑账。',
    suggestedMode: 'urban_realism',
  },
  {
    id: 'insp-3',
    category: '修仙问道 / 市井尘缘',
    title: '宗门裁撤后，在江南早市摊煎饼的退役剑修',
    hook: '灵脉枯竭百年，昔日青云剑修隐居在石桥早市，靠一缕微弱离火煎出全镇最脆的灵谷杂粮饼。',
    protagonist: '早市摊主李老头',
    conflict: '旧徒孙捧着黄金丹药跪求他重出山门，他只问对方买饼加不加蛋。',
    suggestedMode: 'xianxia',
  },
  {
    id: 'insp-4',
    category: '修仙问道 / 古物因果',
    title: '替死去十年的师兄交完最后三两香火钱',
    hook: '外门杂役收拾藏经阁屋檐时，摸出一本写满杂账的青皮册子，记着师兄当年偷偷贴补山下孤儿的灵石去向。',
    protagonist: '外门杂役阿禾',
    conflict: '宗门长老要收回那块本该归师兄葬身的荒坡，他得决定交出账本还是沉默护坟。',
    suggestedMode: 'xianxia',
  },
  {
    id: 'insp-5',
    category: '微奇幻 / 时间褶皱',
    title: '能听见旧物叹息的典当铺实习生',
    hook: '每件被典当的旧物都在打烊后发出窃窃私语，直到一位老人拿来一块永远停在1998年雨夜的机械表。',
    protagonist: '典当行实习生小苏',
    conflict: '指针停住的那一分钟里，藏着她父亲当年突然调离这座城市的真正原因。',
    suggestedMode: 'micro_fantasy',
  },
  {
    id: 'insp-6',
    category: '微奇幻 / 都市异象',
    title: '凌晨两点零一分才停靠的旧公交车',
    hook: '公司加班到两点，站牌旁多了一辆早已撤线的307路绿色老电车，车上不刷卡，只问乘客一句“最想重活哪天午后”。',
    protagonist: '34岁财务审计老周',
    conflict: '投币后却发现，改变不了既定账本结局，只能把当初没说出口的道歉补上。',
    suggestedMode: 'micro_fantasy',
  },
  {
    id: 'insp-7',
    category: '理财故事 / 家庭账本',
    title: '月入两万四的家庭，三年后对账少了十五万',
    hook: '夫妻俩既不抽烟喝酒也不买包，年终拿着Excel把每一笔“为了体面而付的固定订阅”拉清单，越算越冷汗。',
    protagonist: '二胎家庭账本管理员陈敏',
    conflict: '削减孩子高端兴趣班和体面开销，会不会被亲戚和夫妻彼此误解？',
    suggestedMode: 'finance',
  },
  {
    id: 'insp-8',
    category: '理财故事 / 副业算账',
    title: '中年失业后，靠翻新二手单门冰箱算清第一笔账',
    hook: '存款见底那个周一，他把小区废品站收来的旧冰箱拆洗更换密封条，挂二手平台399元，算清人工与运费边界。',
    protagonist: '原外企销售经理刘海',
    conflict: '遇到同栋楼刚生病的租客阿姨来砍价，成本价与人情之间的真实取舍。',
    suggestedMode: 'finance',
  },
  {
    id: 'insp-9',
    category: '真实AI教程 / 办公SOP',
    title: '用两段式交叉校验Prompt，把200页合同拆成避坑表',
    hook: '直接丢整份PDF给大模型必翻车！拆成「条款切片抽提 + 反向挑刺校验」两步SOP，实测零漏项且可直接复制模板。',
    protagonist: '一线法务与运营实战者',
    conflict: '如何防止大模型编造违约金条款，给出清晰Bad Case对比与人工核验点。',
    suggestedMode: 'ai_tutorial',
  },
  {
    id: 'insp-10',
    category: '真实AI教程 / Prompt工程',
    title: '删掉70%空洞角色扮演，我的提示词准确率翻倍了',
    hook: '对比实测全网热传的“两千字大师级提示词”与50字极简约束清单，用真实日志揭穿玄学Prompt的幻觉陷阱。',
    protagonist: '独立开发者阿文',
    conflict: '模板越长反而丢约束？给出3个直接可抄的极简结构化Prompt模板。',
    suggestedMode: 'ai_tutorial',
  },
];

export const DailyInspirationsModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  const { createNewProject, apiConfig } = useStory();
  const [filterMode, setFilterMode] = useState<StoryStyleMode | 'all'>('all');
  const [keyword, setKeyword] = useState('');
  const [items, setItems] = useState<InspirationItem[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isAiGenerated, setIsAiGenerated] = useState(false);

  const todayStr = new Date().toISOString().slice(0, 10);

  const pickRandomCurated = (mode: StoryStyleMode | 'all' = filterMode) => {
    const pool =
      mode === 'all'
        ? CURATED_INSPIRATION_POOL
        : CURATED_INSPIRATION_POOL.filter((item) => item.suggestedMode === mode);
    const shuffled = [...pool].sort(() => 0.5 - Math.random());
    setItems(shuffled.slice(0, 4));
    setIsAiGenerated(false);
    setErrorMsg(null);
  };

  useEffect(() => {
    if (isOpen && items.length === 0) {
      pickRandomCurated('all');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleGenerateAiInspirations = async () => {
    setIsGenerating(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/daily-inspirations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          styleMode: filterMode,
          keyword: keyword.trim(),
          dateSeed: todayStr,
          apiConfig,
        }),
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.inspirations) && data.inspirations.length > 0) {
        setItems(data.inspirations);
        setIsAiGenerated(true);
      } else {
        setErrorMsg(data.error || 'AI 生成每日灵感失败，已保留本地精选灵感。');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || '请求失败，请检查模型引擎配置。');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleStartWriting = (insp: InspirationItem) => {
    const mode = insp.suggestedMode || 'urban_realism';
    const modeMeta = STYLE_MODES[mode];
    const manualContent = `【每日随机灵感 · ${todayStr}】\n标题方向：${insp.title}\n主角人设：${insp.protagonist}\n核心冲突：${insp.conflict}\n开篇钩子：${insp.hook}`;

    createNewProject(
      insp.title,
      mode,
      {
        trendSource: {
          mode: 'manual',
          category: modeMeta.categories[0]?.id || 'social',
          selectedTrend: undefined,
          manualText: manualContent,
        },
        storyDraft: {
          title: insp.title,
          protagonist: insp.protagonist,
          outline: [],
          content: '',
          wordCount: 0,
          readingTimeMinutes: 0,
        },
      },
      1
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-start justify-between pb-3 border-b border-stone-100 dark:border-stone-800">
          <div>
            <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100 font-editorial-serif flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-600" />
              <span>每日随机灵感池</span>
              <span className="text-2xs font-mono text-stone-400 font-normal flex items-center gap-1 ml-1">
                <Calendar className="w-3 h-3" />
                {todayStr}
              </span>
            </h3>
            <p className="text-xs text-stone-500 mt-1">
              支持本地盲盒随机抽卡，或调用当前 Open API / Gemini 引擎实时爆破全新灵感种子。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Controls: Style Filter + Keyword + Shuffle / AI Generate */}
        <div className="space-y-2.5 p-3.5 rounded-xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200 dark:border-stone-800">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setFilterMode('all');
                pickRandomCurated('all');
              }}
              className={`px-2.5 py-1 rounded-lg text-2xs font-medium border transition-colors ${
                filterMode === 'all'
                  ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 font-semibold'
                  : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-400'
              }`}
            >
              全部体裁
            </button>
            {Object.values(STYLE_MODES).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setFilterMode(m.id);
                  pickRandomCurated(m.id);
                }}
                className={`px-2.5 py-1 rounded-lg text-2xs font-medium border transition-colors ${
                  filterMode === m.id
                    ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 font-semibold'
                    : 'border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-stone-600 dark:text-stone-400'
                }`}
              >
                {m.shortLabel}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="可选：输入触发关键词（如：快递站、旧空调、Prompt）..."
              className="flex-1 min-w-[180px] px-3 py-1.5 text-xs bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
            <button
              type="button"
              onClick={() => pickRandomCurated(filterMode)}
              disabled={isGenerating}
              className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-medium text-stone-700 dark:text-stone-300 hover:border-amber-500 flex items-center gap-1 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5 text-amber-600" />
              <span>盲盒换一批</span>
            </button>
            <button
              type="button"
              onClick={handleGenerateAiInspirations}
              disabled={isGenerating}
              className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <Wand2 className={`w-3.5 h-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
              <span>{isGenerating ? 'AI 生成中...' : 'AI 实时生成今日灵感'}</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Cards */}
        <div className="grid grid-cols-1 gap-3">
          {items.map((insp) => {
            const modeMeta = STYLE_MODES[insp.suggestedMode] || STYLE_MODES.urban_realism;
            return (
              <div
                key={insp.id}
                className="p-4 rounded-xl bg-stone-50 dark:bg-stone-800/40 border border-stone-200 dark:border-stone-800 hover:border-amber-500/60 transition-all space-y-2.5 group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-2xs font-semibold text-amber-700 dark:text-amber-400">
                    {insp.category}
                  </span>
                  <span className="text-2xs text-stone-400 font-mono">
                    {modeMeta.shortLabel} {isAiGenerated ? '· AI 实时生成' : '· 精选库'}
                  </span>
                </div>

                <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100 font-editorial-serif group-hover:text-amber-700 transition-colors">
                  {insp.title}
                </h4>

                <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed bg-white dark:bg-stone-900 p-2.5 rounded-lg border border-stone-100 dark:border-stone-800">
                  {insp.hook}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-2xs text-stone-500">
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold text-stone-700 dark:text-stone-300">主角：</span>
                    {insp.protagonist} ·{' '}
                    <span className="font-semibold text-stone-700 dark:text-stone-300">冲突：</span>
                    {insp.conflict}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleStartWriting(insp)}
                    className="px-3 py-1.5 bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 hover:opacity-90 rounded-lg text-xs font-semibold flex items-center gap-1 shadow-xs transition-colors shrink-0"
                  >
                    <span>以此灵感开写</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
