import {
  StoryProject,
  StoryStyleMode,
  StyleModeMeta,
  TrendItem,
  UniversalApiConfig,
} from '../types/story';

export const DEFAULT_API_CONFIG: UniversalApiConfig = {
  provider: 'universal',
  apiKey: '',
  baseUrl: 'https://api.deepseek.com/v1',
  textModel: 'deepseek-chat',
  imageEndpoint: '',
  imageApiKey: '',
  imageModel: 'dall-e-3',
  searchProvider: 'builtin',
  searchApiKey: '',
  searchEndpoint: '',
  timeoutMs: 60000,
  universalTemperature: 0.7,
};

export const DEFAULT_PERSONA = {
  identity: '普通上班族 / 爱记录生活的写作者',
  audience: '同样在努力生活的年轻读者',
  tone: '真诚、平实、像朋友聊天，不说教',
  enabled: true,
};

export const STYLE_MODES: Record<StoryStyleMode, StyleModeMeta> = {
  life_essay: {
    id: 'life_essay',
    name: '生活感悟 · 个人成长',
    shortLabel: '生活感悟',
    tagline: '新手最易上手 · 真诚聊天式随笔与成长记录',
    description: '从日常小事、情绪困惑或书影音切入，像和老朋友深夜聊天一样自然表达，自带高共鸣与收藏价值。',
    defaultStylePreset: '温暖治愈绘本风',
    categories: [
      { id: 'growth', label: '个人成长 · 心态调整' },
      { id: 'daily_life', label: '生活日常 · 治愈瞬间' },
      { id: 'reading', label: '读书观影 · 灵感笔记' },
      { id: 'relationship', label: '人际关系 · 情感随笔' },
    ],
    polishActions: [
      { id: 'add_life_details', label: '增加真实生活画面感' },
      { id: 'enhance_conflict', label: '增强心态转折与共鸣' },
      { id: 'remove_ai_flavour', label: '去掉鸡汤味与AI腔', primary: true },
      { id: 'continue_writing', label: '顺着往下自然续写' },
    ],
  },
  practical_guide: {
    id: 'practical_guide',
    name: '干货清单 · 避坑指南',
    shortLabel: '干货清单',
    tagline: '高收藏转发 · 分点清晰、小白看完就能照做',
    description: '把经验、技巧、消费避坑或学习方法拆成 3-5 个清晰步骤，大白话讲透，适合涨粉和长尾搜索流量。',
    defaultStylePreset: '现代极简桌面实拍',
    categories: [
      { id: 'efficiency', label: '职场效率 · 实用技巧' },
      { id: 'pitfalls', label: '消费避坑 · 生活常识' },
      { id: 'learning', label: '学习方法 · 副业入门' },
      { id: 'tools', label: '好物工具 · 清单推荐' },
    ],
    polishActions: [
      { id: 'add_life_details', label: '补充具体步骤与小例子' },
      { id: 'enhance_conflict', label: '加入常见误区对比' },
      { id: 'remove_ai_flavour', label: '改成通俗大白话', primary: true },
      { id: 'continue_writing', label: '再补充一条实用建议' },
    ],
  },
  urban_realism: {
    id: 'urban_realism',
    name: '都市烟火 · 现实短篇',
    shortLabel: '都市烟火',
    tagline: '35岁普通人的平实、克制、幽默观察',
    description: '从真实社会新闻与市井日常切入，80%生活质感铺垫+20%命运波澜，严禁时评腔与说教鸡汤。',
    defaultStylePreset: '纪实电影感胶片',
    categories: [
      { id: 'social', label: '社会百态 · 人间烟火' },
      { id: 'workplace', label: '职场生存 · 打工人热议' },
      { id: 'tech_life', label: '科技浪潮 · 生活奇闻' },
      { id: 'viral_meme', label: '全网热梗 · 青年文化' },
    ],
    polishActions: [
      { id: 'add_life_details', label: '增加生活烟火细节' },
      { id: 'enhance_conflict', label: '强化冲突与反转' },
      { id: 'remove_ai_flavour', label: '消除AI味与说教感', primary: true },
      { id: 'continue_writing', label: '自然顺接续写' },
    ],
  },
  xianxia: {
    id: 'xianxia',
    name: '修仙风格 · 东方问道',
    shortLabel: '修仙问道',
    tagline: '青衫尘缘、宗门因果与凡尘历劫',
    description: '把现实热点炼化成修真界一桩因果：外门杂役、坊市摊主、百年故人重逢。拒绝战力数值与系统面板，主打东方留白与道心沉浮。',
    defaultStylePreset: '东方水墨仙侠意境',
    categories: [
      { id: 'folklore', label: '民俗奇谈 · 古刹志怪' },
      { id: 'sect_life', label: '宗门牛马 · 散修日常' },
      { id: 'artifact', label: '器灵古物 · 机缘因果' },
      { id: 'tribulation', label: '红尘炼心 · 渡劫飞升' },
    ],
    polishActions: [
      { id: 'add_life_details', label: '充实古风器物与仙山烟火' },
      { id: 'enhance_conflict', label: '深化因果宿命与道心拷问' },
      { id: 'remove_ai_flavour', label: '去网文套话与中二数值', primary: true },
      { id: 'continue_writing', label: '接续下一折尘缘' },
    ],
  },
  micro_fantasy: {
    id: 'micro_fantasy',
    name: '微奇幻风格 · 都市异象',
    shortLabel: '微奇幻',
    tagline: '90%真实日常 + 10%超自然规则裂缝',
    description: '在地铁、便利店、旧小区等高度写实的日常里，嵌入一个微小的奇幻设定（如能听见旧物记忆、凌晨两点零一分的车厢），以克制笔触写人间遗憾。',
    defaultStylePreset: '新海诚/都市光影感',
    categories: [
      { id: 'urban_rift', label: '城市异象 · 深夜地铁' },
      { id: 'time_echo', label: '时间褶皱 · 记忆旧物' },
      { id: 'invisible_shop', label: '隐秘铺子 · 规则交易' },
      { id: 'stranger_pact', label: '日常契约 · 微妙错位' },
    ],
    polishActions: [
      { id: 'add_life_details', label: '加固90%现实感与感官细节' },
      { id: 'enhance_conflict', label: '放大10%奇幻规则的宿命感' },
      { id: 'remove_ai_flavour', label: '消除刻意煽情与解释腔', primary: true },
      { id: 'continue_writing', label: '顺接异象余波' },
    ],
  },
  finance: {
    id: 'finance',
    name: '理财风格 · 财富故事汇',
    shortLabel: '理财故事',
    tagline: '真实账本、人性贪嗔与普通人现金流边界',
    description: '将消费陷阱、投资暴雷、家庭资产配置等真实事件写成有血有肉的理财故事，算清每一笔真实账目与机会成本，不喊暴富口号。',
    defaultStylePreset: '现代极简桌面实拍',
    categories: [
      { id: 'trap_alert', label: '理财暴雷 · 消费陷阱' },
      { id: 'saving_log', label: '攒钱实录 · 现金流管理' },
      { id: 'family_asset', label: '家庭账本 · 买房与负债' },
      { id: 'side_hustle', label: '副业算账 · 真实投入产出' },
    ],
    polishActions: [
      { id: 'add_life_details', label: '补足具体金额、利率与账本细节' },
      { id: 'enhance_conflict', label: '强化贪念与风控的人性博弈' },
      { id: 'remove_ai_flavour', label: '消除营销号恐吓与鸡汤说教', primary: true },
      { id: 'continue_writing', label: '延展复盘与长期后果' },
    ],
  },
  ai_tutorial: {
    id: 'ai_tutorial',
    name: '真实AI教程 · 实战手记',
    shortLabel: '真实AI教程',
    tagline: '可复现工作流、实测Prompt与真实踩坑复盘',
    description: '追踪全网最新AI工具与真实落地案例，以工程师/创作者第一人称实测视角拆解“痛点->工具链->可直接复制的Prompt/参数->踩坑成本”，拒绝空洞画饼。',
    defaultStylePreset: '极简黑白线条版画',
    categories: [
      { id: 'new_models', label: '新模型发布 · 能力实测' },
      { id: 'workflow_sop', label: '提效工作流 · 自动化SOP' },
      { id: 'prompt_lab', label: '提示词工程 · 对比调优' },
      { id: 'ai_pitfalls', label: 'AI落地踩坑 · 成本复盘' },
    ],
    polishActions: [
      { id: 'add_life_details', label: '补充可复制Prompt与参数示例' },
      { id: 'enhance_conflict', label: '加入Bad Case对比与避坑提醒' },
      { id: 'remove_ai_flavour', label: '去除公关稿吹嘘与空洞套话', primary: true },
      { id: 'continue_writing', label: '补充下一步实操配置' },
    ],
  },
};

export const SAMPLE_TRENDS_BY_MODE: Record<StoryStyleMode, TrendItem[]> = {
  life_essay: [
    {
      id: 'life-trend-1',
      title: '“公园20分钟效应”爆火：为什么逛公园比躺着刷手机更解压',
      category: 'daily_life',
      summary: '越来越多打工人发现，下班或周末不带目的去公园走20分钟、看看树和散步的老人，比躺在床上刷两小时短视频更能缓解精神内耗。',
      humanInterestAngle: '从一次普通的周末散步切入，聊聊成年人如何低成本找回生活的松弛感。',
      sourceSummary: '生活方式热议 · 高共鸣话题',
    },
    {
      id: 'life-trend-2',
      title: '30岁以后我戒掉了“讨好型社交”，生活反而轻松了一半',
      category: 'growth',
      summary: '不少人分享自己在工作几年后，慢慢学会拒绝无效聚会、不再因为别人一句话反复内耗，把精力留给真正重要的人和事。',
      humanInterestAngle: '用 2-3 个日常小瞬间，写出成年人建立边界感后的真实舒展。',
      sourceSummary: '个人成长 · 职场心态观察',
    },
  ],
  practical_guide: [
    {
      id: 'guide-trend-1',
      title: '零基础写公众号，最容易踩的 5 个新手坑（附直接照做清单）',
      category: 'learning',
      summary: '很多新手刚注册公众号，花 3 小时纠结排版模板、写了两千字没人看，其实只要抓住“标题说人话、一段不超过3行、坚持日更或周更”就能超过80%的账号。',
      humanInterestAngle: '给想开始副业或个人表达的新手一份不贩卖焦虑的实操入门指南。',
      sourceSummary: '自媒体入门 · 实操避坑',
    },
    {
      id: 'guide-trend-2',
      title: '租房/装修/买日用品时，哪些钱千万别省、哪些智商税直接跳过',
      category: 'pitfalls',
      summary: '结合普通人日常消费真实踩坑经验，整理出清晰可对照的“该花 vs 该省”消费清单，实用性极强，读者最爱转发给家人朋友。',
      humanInterestAngle: '高实用、高收藏的日常干货清单体裁。',
      sourceSummary: '居家生活 · 避坑清单',
    },
  ],
  urban_realism: [
    {
      id: 'sample-trend-1',
      title: '36岁程序员被优化后合伙盘下老社区洗车行',
      category: 'workplace',
      summary: '多篇媒体与职场热帖记录：北京海淀一名36岁前互联网架构师在经历裁员后，没有继续疯狂海投简历，而是与前同事合伙盘下老小区门口的一家洗车店，每天握着高压水枪擦去车轮泥垢，却意外治愈了五年的神经衰弱。',
      humanInterestAngle: '在被算法和OKR挤压到极致之后，成年人重新通过具体可见的体力劳动重建自尊与生活实感。',
      sourceSummary: '职场深度观察 · 真实打工人转型专访',
      sources: [
        { title: '极昼工作室：离开大厂后，我把双手泡在泡沫里', url: 'https://news.qq.com' },
      ],
    },
    {
      id: 'sample-trend-2',
      title: '街角开了二十年的深夜面馆老板推迟了退休',
      category: 'social',
      summary: '某南方二线城市老街改造，一家多年坚持为晚归夜班族和困难年轻人提供“一碗清汤挂面”的平价面馆即将到期。62岁的老板在合同到期前一周默默续签了三年，理由只是“还有几个夜班护士每天两点要吃口热的”。',
      humanInterestAngle: '成年人世界里最克制的善意：不过多打听你的遭遇，只留一盏不用道谢的灯。',
      sourceSummary: '都市早报 · 市井人物纪实',
      sources: [{ title: '澎湃新闻：那间藏在巷子深处的深夜厨房', url: 'https://thepaper.cn' }],
    },
    {
      id: 'sample-trend-3',
      title: '年轻人在写字楼工位种蔬菜与水培凤梨',
      category: 'tech_life',
      summary: '都市白领流行在密闭空调办公桌上水培水稻、生菜与凤梨，甚至用定时喷雾器照料。有人称“每天打卡上班的第一动力，是看看自己工位上的西红柿有没有变红”。',
      humanInterestAngle: '钢筋水泥的隔断间里，年轻人用一株真正的植物向无意义的报表做微小抵抗。',
      sourceSummary: '青年生活方式趋势观察',
    },
    {
      id: 'sample-trend-4',
      title: '独居女孩把钥匙留在楼下水果摊三年未换',
      category: 'social',
      summary: '一位在异地打拼六年的独居设计师分享，自己家门备用钥匙一直放在楼下夫妻水果摊的纸箱夹层里，三年间取过七次，水果摊阿姨从未多问一句私事。',
      humanInterestAngle: '陌生城市里脆弱却坚固的“附近性”，在邻里陌生化时代的温存防线。',
      sourceSummary: '全网高赞亲历帖 · 人间微光',
    },
  ],
  xianxia: [
    {
      id: 'xianxia-trend-1',
      title: '古刹修缮时在梁木夹层发现百年前的免债木牌',
      category: 'folklore',
      summary: '某江南古镇修缮百年木构老屋时，工匠在主梁暗槽内发现一块手刻槐木牌，上面写着某位已故木匠自愿替失主免除三年修屋工钱，只求“来世不走夜路逢雨”。',
      humanInterestAngle: '民间匠人的朴素因果观，映射到修真界便是散修留给后人的一缕残存善念。',
      sourceSummary: '地方民俗志 · 古建修缮奇闻',
    },
    {
      id: 'xianxia-trend-2',
      title: '高薪打工人辞去管理岗去深山道观做义工扫落叶',
      category: 'sect_life',
      summary: '前投行项目经理连续加班住院后，报名了深山古观为期半年的义务洒扫，每天清晨五点扫石阶上的松针，意外找回久违的安稳睡眠。',
      humanInterestAngle: '“大宗门内卷长老”卸下功法与丹药执念，甘愿在灵气稀薄的俗世山门当个扫地杂役。',
      sourceSummary: '社交媒体热议 · 现代人的山门避世',
    },
  ],
  micro_fantasy: [
    {
      id: 'fantasy-trend-1',
      title: '地铁末班车监控拍到乘客下车后影子多停留了两秒',
      category: 'urban_rift',
      summary: '城市生活论坛热传一条奇妙错觉视频：某老旧地铁换乘通道的夜间反光玻璃前，一位加班族急匆匆跑过，玻璃倒影却仿佛晚半拍才跟上脚步。网友调侃“连影子都累得不想赶末班车”。',
      humanInterestAngle: '把当代人的疲惫具象化为“影子决定先在站台歇一会儿”，温柔又荒诞。',
      sourceSummary: '都市怪谈与摄影巧合热帖',
    },
    {
      id: 'fantasy-trend-2',
      title: '旧货市场八十块淘来的机械表每天夜里慢一分钟',
      category: 'time_echo',
      summary: '收藏爱好者在潘家园淘到一块八十年代老上海机械表，送修后走时依然精准，唯独每晚十二点整会悄无声息停走六十秒，仿佛在替上一任主人多留一分钟告别时间。',
      humanInterestAngle: '器物有灵的微奇幻切口：时间并不总是均速流逝，执念会卡住齿轮。',
      sourceSummary: '旧物修复师日记 · 网友故事投稿',
    },
  ],
  finance: [
    {
      id: 'finance-trend-1',
      title: '月入两万的家庭为什么存款三年没涨反降',
      category: 'saving_log',
      summary: '一篇引起数万人共鸣的家庭记账复盘帖：夫妻税后月入两万四，没买豪车也没买奢侈品，却在年终对账时发现只攒下不到两万。逐笔拆解后，钱全漏在了“体面消费订阅、孩子兴趣班沉没成本与盲目跟风理财亏损”。',
      humanInterestAngle: '中产家庭最真实的财务漏勺，不是大额挥霍，而是被焦虑驱动的“隐形固定支出”。',
      sourceSummary: '家庭财务记账真实案例 · 消费心理学',
    },
    {
      id: 'finance-trend-2',
      title: '银行客户经理私下劝退老人购买高息“保本”结构化产品',
      category: 'trap_alert',
      summary: '某股份行网点年轻理财经理宁愿放弃季度绩效指标，私下拿算盘和纸笔给准备掏出全部养老金买高风险挂钩产品的退休大爷算了一笔最坏情况亏损账。',
      humanInterestAngle: '在业绩指标和职业良心之间，一笔看懂风险边界的账本救了一个家庭的养老底线。',
      sourceSummary: '金融一线见闻 · 投资者保护',
    },
  ],
  ai_tutorial: [
    {
      id: 'ai-trend-1',
      title: '用本地小模型+结构化Prompt把200页财报PDF拆成一页纸避坑表',
      category: 'workflow_sop',
      summary: '实测不少自媒体吹嘘“一键分析财报”，直接整份PDF扔给大模型往往出现幻觉和数字编造。真正靠谱的做法是先做表格切片抽提，再用两段式交叉校验Prompt比对现金流与应收账款异常。',
      humanInterestAngle: '拆穿“一键神奇”话术，给普通人一套可验证、低成本、零幻觉的真实AI办公SOP。',
      sourceSummary: 'GitHub 开源实践与真实办公提效测试',
    },
    {
      id: 'ai-trend-2',
      title: '为什么你复制来的爆款Prompt在你自己手里总是翻车',
      category: 'prompt_lab',
      summary: '针对全网刷屏的“万能超级提示词”，实测对比发现：长达两千字的堆砌模板反而稀释了核心约束。删掉70%空洞角色扮演，只保留输入示例（Few-shot）、否定清单和输出Schema，准确率提升明显。',
      humanInterestAngle: '从玄学调教回到工程思维：把Prompt当成写给实习生的工作交接清单。',
      sourceSummary: 'Prompt 工程实战对比评测',
    },
  ],
};

export const SAMPLE_TRENDS: TrendItem[] = SAMPLE_TRENDS_BY_MODE.urban_realism;

export const DEFAULT_PROJECT: StoryProject = {
  id: 'project-demo-1',
  title: '那间过了十二点才开的洗车行',
  updatedAt: new Date().toLocaleDateString('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
  currentStep: 1,
  styleMode: 'urban_realism',
  trendSource: {
    mode: 'search',
    category: 'workplace',
    selectedTrend: SAMPLE_TRENDS_BY_MODE.urban_realism[0],
    manualText: '',
  },
  adaptation: {
    selectedAngle: {
      angleId: 'angle-demo-1',
      angleType: '边缘旁观者第一视角',
      title: '那间过了十二点才开的洗车行',
      protagonist: '老陈，35岁，隔壁二十四小时便利店的夜班收银员',
      prototypeConnection: '将程序员离职创业洗车店的新闻，置换为便利店收银员隔着玻璃窗的凝视与一段深夜里的沉默默契。',
      threeActBeats: {
        setup: '【起·生活切入】老陈上夜班的第三个月，发现对面关了半年的汽车修理铺换了招牌。一个总穿着带破洞连帽衫的男人每晚十一点准时卷起铁闸门，洗车行只接深夜送来的脏车。',
        confrontation: '【承·冲突介入】暴雨夜，老陈在店里烫关东煮，洗车行的男人走进来买了一包十块钱的软白沙和两罐冰咖啡。两人坐在收银台边，老陈认出对方脖子上挂着的大厂旧工牌挂绳，男人笑笑说：“以前总觉得每天代码在跑，天就不会塌，后来发现还是水枪冲掉泥巴的时候最踏实。”',
        resolution: '【转合·留白余韵】凌晨四点半，第一班早班公交车驶过积水路面。水枪声停了，隔壁的卷帘门没有彻底拉下，留了一条三十公分的缝，露出里面一辆擦得反光的旧捷达。天快亮了。',
      },
      coreAtmosphere: '高压水枪喷射时散在空气里的水汽、旧连帽衫上的肥皂水味、收银台微热的荧光灯管。',
    },
    allAngles: [
      {
        angleId: 'angle-demo-1',
        angleType: '边缘旁观者第一视角',
        title: '那间过了十二点才开的洗车行',
        protagonist: '老陈，35岁，隔壁二十四小时便利店的夜班收银员',
        prototypeConnection: '将程序员离职创业洗车店的新闻，置换为便利店收银员隔着玻璃窗的凝视与一段深夜里的沉默默契。',
        threeActBeats: {
          setup: '【起·生活切入】老陈上夜班的第三个月，发现对面关了半年的汽车修理铺换了招牌。一个总穿着带破洞连帽衫的男人每晚十一点准时卷起铁闸门。',
          confrontation: '【承·冲突介入】暴雨夜两人在便利店相遇，通过工牌挂绳与几句话语，解开中年人脱轨与重构日常的隐秘心绪。',
          resolution: '【转合·留白余韵】水枪声停歇，早班车划过水面，生活没有天翻地覆，但空气变得清朗。',
        },
        coreAtmosphere: '高压水枪喷射时的水雾、收银台微热的荧光灯管。',
      },
      {
        angleId: 'angle-demo-2',
        angleType: '时空回望视角',
        title: '五年后，他递来一张满是水渍的名片',
        protagonist: '前同事林主管，正在经历公司第二轮人员优化的中年管理者',
        prototypeConnection: '将离职转型的当事人，作为一面镜子照向前来洗车、依然被困在系统里的昔日上级。',
        threeActBeats: {
          setup: '【起】林主管开着贷款还没还清的二手宝马，在周末下午驶入一家不起眼的街角洗车店。',
          confrontation: '【承】低头弯腰擦轮毂的竟是三年前被自己亲手约谈优化的前架构师小顾。没有狗血的嘲讽或尴尬，只有两双同样长了茧子与疲惫的手。',
          resolution: '【转合】车子被擦得如同新车，林主管坐在驾驶室里摸着温热的方向盘，在红绿灯路口发了三分钟呆。',
        },
        coreAtmosphere: '车载香氛与廉价柠檬洗车液混合的气味、后视镜里倒映出的斑驳白发。',
      },
      {
        angleId: 'angle-demo-3',
        angleType: '荒诞现实视角',
        title: '水枪喷出的第一千零二个BUG',
        protagonist: '小顾，洗车店老板兼唯一全职员工',
        prototypeConnection: '用程序员特有的职业病（查漏、回归测试、灰度发布）来严苛对待每一辆满身泥泞的出租车。',
        threeActBeats: {
          setup: '【起】小顾把洗车流程拆解为十二个标准化步骤，甚至在白板上画出“水流冲角最优矩阵”。',
          confrontation: '【承】开出租车的老油条司机们嫌弃他洗得太慢，却在半夜排起长队，因为只有他会把空调出风口里积攒了半年的烟灰彻底吹净。',
          resolution: '【转合】小顾在洗车账本最后一页写下一行字：“今日无异常，系统稳定运行412天。”',
        },
        coreAtmosphere: '打湿的黑色防水围裙、白板上密密麻麻的粉笔字。',
      },
    ],
  },
  storyDraft: {
    title: '那间过了十二点才开的洗车行',
    protagonist: '老陈，35岁，隔壁二十四小时便利店夜班收银员',
    outline: [
      {
        act: 1,
        title: '第一幕：玻璃门后的水汽与卷帘门',
        action: '交代老陈在便利店值夜班的单调节奏，以及街对面那间作息颠倒的洗车行。',
        sensoryDetails: '关东煮汤底煮沸的酱油味，冰柜压缩机沉闷的震颤。',
        targetWordCount: '450字',
      },
      {
        act: 2,
        title: '第二幕：两罐热咖啡与半包软白沙',
        action: '洗车行的男人在雷雨夜进店避雨，两人在收银台边有一搭没一搭的闲聊，揭开前大厂程序员身份。',
        sensoryDetails: '被雨水打湿的蓝色工装裤脚，塑料打火机摩擦齿轮的清脆咔哒声。',
        targetWordCount: '600字',
      },
      {
        act: 3,
        title: '第三幕：轮毂上的泥，与屏里的代码',
        action: '男人讲述为什么选在深夜洗车——那些深夜跑网约车、拉夜班货运的司机，只有这个时候能坐下来抽根烟歇口气。',
        sensoryDetails: '高压水枪喷出的水雾在路灯下像细碎的盐，旧捷达发动机余温烘热的铁皮。',
        targetWordCount: '550字',
      },
      {
        act: 4,
        title: '第四幕：早班车驶过积水路面',
        action: '天际泛白，便利店交接班，洗车行收起铁链，生活没有戏剧性的翻转，但各自找到了立足的重心。',
        sensoryDetails: '早班公交车驶过水坑激起的声浪，热包子蒸笼掀开时的白气。',
        targetWordCount: '400字',
      },
    ],
    content: `老陈在便利店值夜班的第三个月，学会了用耳朵辨认整条街的动静。

凌晨两点过一刻，送鲜奶的厢式货车会压过路口那个松动的铸铁井盖，发出哐当一声脆响。两点四十，住在五楼的老张会趿拉着塑料拖鞋下来遛他那条毛都快掉光的老京巴。

但对面的洗车行不一样。洗车行是从不按白天的规矩来的。

那家铺子夹在两栋红砖老家属楼中间，前身是间修自行车的门市部，招牌被烟熏得发黑。上个月初，卷帘门刷了一层灰白色的底漆，挂上一块木牌，上面用马克笔工工整整写着四个字：夜间快洗。

一开始老陈以为是哪个外地来讨生活的小年轻交不起白天的高租金。直到七月中旬一场暴雨，雨水把街沿的排水沟堵得直冒泡，对面的铁闸门被哗啦一声推了上去。

一个穿着洗得领口发皱的藏青色连帽衫的男人走了出来。三十五六岁模样，头发剃得很短，露出有些后退的宽额头，鼻梁上架着副细黑框眼镜。他手里握着一把高压水枪，接上一根橘红色的加厚水管。

水枪启动的时候，电机会发出类似轻型摩托车怠速时的轻微闷响。紧接着，一道笔直坚硬的白色水柱刺破夜色，狠狠砸在一辆沾满泥点子的灰白捷达底盘上。

水雾腾起来，在路灯昏黄的光晕里散成一片细碎的雨末。

那晚两点多，雨小了一些，男人推开便利店的玻璃门走了进来。门头挂着的机械鸟鸣叫了一声“欢迎光临”。

男人身上带着很浓的碱性洗车泡沫味，裤管从膝盖往下全湿透了，鞋沿上沾着黄泥。他走到冷柜前站了两分钟，没拿可乐，也没拿红牛，拿了两罐最便宜的热雀巢咖啡，又在收银台前指了指最底层的软白沙。

“一共二十二块五。”老陈扫码。

男人掏出手机，手背上有几道细小的划痕，指关节被水泡得微微发白。老陈在递烟的时候扫到了男人挂在脖子里的钥匙绳——深灰色的织带，边缘已经磨出了毛边，上面还印着某家全国皆知的大厂英文缩写。

老陈没说话，把找零和一个一次性打火机推过去。

“能在这抽一根吗？”男人声音很轻，带点南方口音的鼻音。

老陈从柜台下面摸出一个洗干净的红牛空罐子当烟灰缸：“抽吧，这会儿没稽查。”

打火机咔哒响了一声，一撮橘红色的火苗晃了晃。男人吐出第一口青灰色的烟雾，眼神落在收银台旁边那锅冒着酱油香气的关东煮格子里。

“以前在大钟寺那边？”老陈顺嘴问了一句。那条钥匙绳老陈太熟了，以前他在中关村做库管，街上走十个人，有六个脖子上都挂着同款。

男人愣了一下，随即笑了笑，低头看了看胸前：“三年前就退工卡了。挂绳结实，扔了可惜，就拿来穿了车钥匙。”

老陈点点头，没追问为什么从代码高地退到了这条连路灯都缺了两个灯泡的破街。在这个年纪，每个人抽冷烟的原因大同小异，问细了像在揭人短。

“白天不干，单做夜里，能有几个车？”老陈把一罐热咖啡推过去。

“够糊口。”男人两根手指夹着烟，指尖在易拉罐的温热铁皮上摩挲，“白天房租太贵，而且白天来洗车的，要么是赶着去相亲，要么是车漆蹭了道小印子要找你理论半小时。我不爱跟人掰扯。”

他顿了顿，转过头看着门外还在淅淅沥沥的细雨。

“夜里来的车不一样。跑长途货运的、开夜班网约车的、还有刚从急诊室开出来的家属。车里全是烟头和冷掉的面包渣，车轮子上全是跨城拉回来的烂泥。他们累得连话都懒得说，把车钥匙扔给我就去后座睡觉。我拿着水枪，把那些烂泥冲干净，把出风口里的烟灰吹掉。车洗完了，他们醒过来，给钱，打火，走人。”

男人把烟头按进红牛罐里，发出一声极轻微的嗞声。

“以前在工位上，从早晨九点盯到夜里十二点。屏幕上几千行代码在跑，汇报PPT改了八遍，总觉得哪儿不对劲，心慌得要吃降压药。现在拿着水枪，一枪下去，脏的地方立刻变干净，看得见，摸得着。水枪停了，车开走了，事情就结了。”

他站起身，把另一罐没开的咖啡留在老陈的收银台旁。

“走了，还有辆运海鲜的箱货在等。”

门上的迎客铃又响了一声。

老陈看着男人小跑着穿过马路，重新钻进那团由水汽与灯光交织成的雾气里。对面的水枪声再次响了起来，节奏平稳，像是一台重新校准好齿轮的旧钟表。

凌晨四点半，环卫工人的橘红色马甲在街角出现，大扫帚划过柏油路面，沙沙作响。

第一班418路早班公交车驶过路口的积水，激起两道半米高的白色水浪。

老陈走出店门倒垃圾，对面的卷帘门已经拉下了一大半，只留了底下三四十公分的空隙。店门口的水泥地上被冲洗得干干净净，没有泡沫，也没有泥巴，只留下一大片潮湿微亮的水迹，倒映着渐渐泛青的晨光。

隔壁早点铺的蒸笼掀开了盖，一股滚烫扎实的白气腾空而起。新的一天就这么不声不响地压了过来。`,
    wordCount: 1980,
    readingTimeMinutes: 5,
  },
  illustrations: [
    {
      id: 'illus-1',
      type: 'cover',
      placement: '公众号顶部封面（2.35:1 宽屏构图）',
      sceneDescription: '深夜街角快洗铺与亮着暖光的小吃便利店，地面泛着雨夜反光，男人手握水枪清洗车身',
      promptZh: '雨夜城市老街角，一间暖黄色灯光的临街店铺，湿漉漉的黑色柏油路倒映着路灯与店招，纪实电影感，35mm胶片颗粒，孤独而沉静的深夜工作者，构图居中',
      promptEn: 'Cinematic wide documentary shot of a quiet corner shop in a rainy Asian city at night, wet asphalt street reflections, warm tungsten yellow glow, 35mm film still, Leica lens, moody urban atmosphere, perfectly centered composition',
      stylePreset: '纪实电影感胶片',
      aspectRatio: '16:9',
      generatedImageUrl: '/src/assets/images/cover_diner_1796288674116.jpg',
    },
    {
      id: 'illus-2',
      type: 'article',
      placement: '内文氛围插图 1（第二幕：深夜避雨与两双长茧的手）',
      sceneDescription: '便利店收银台角落，两罐热咖啡，一个简陋的烟灰罐，暖色日光灯下的成年人沉默',
      promptZh: '便利店收银台一隅，暖色荧光灯，两罐热易拉罐咖啡，打开的烟盒，温和的旧时代光影，极简静物摄影，富有故事感',
      promptEn: 'Atmospheric still life on a wooden convenience store counter at night, two canned warm coffees, an old lighter, soft moody lighting, textured realism, cinematic 4:3 ratio',
      stylePreset: '纪实电影感胶片',
      aspectRatio: '4:3',
      generatedImageUrl: '/src/assets/images/illustration_desk_1796288672953.jpg',
    },
    {
      id: 'illus-3',
      type: 'article',
      placement: '内文氛围插图 2（第四幕：晨光与第一班早班车）',
      sceneDescription: '破晓时分的城市车站与微凉的雨后站台，早班车划过清晨地面，疲惫中透出的清醒',
      promptZh: '清晨微光下泛着冷冽蓝调的城市站台，雨后湿润的地面，孤独的中年通勤者背影，纪实人文摄影',
      promptEn: 'Documentary photograph of an early morning subway or bus platform, soft ambient dawn light, cool blue and warm yellow tones, realistic street photography',
      stylePreset: '纪实电影感胶片',
      aspectRatio: '16:9',
      generatedImageUrl: '/src/assets/images/cover_subway_commute_1796288674450.jpg',
    },
  ],
  layoutSettings: {
    theme: 'warm-paper',
    fontSize: '16px',
    lineHeight: '1.9',
    indent: true,
    dividerStyle: 'hairline',
    showCoverInBody: false,
    authorName: '老陈的生活切片',
    accountName: '市井小说家',
  },
  publishAudit: {
    titles: {
      narrative: '那间过了十二点才开的洗车行',
      emotional: '在大厂写了八年代码后，他在深夜拿起了水枪',
      suspense: '挂绳上的大厂工号，与凌晨四点的水枪声',
    },
    digest: '“以前在工位上，几千行代码在跑，总觉得心慌。现在拿着水枪，一枪下去脏的地方立刻变干净，事情就结了。”写给所有被生活磨出茧子、依然平静前行的普通人。',
    interactiveQuestion: '在你的生活里，有没有哪一个瞬间或者一件极小的事，让你忽然觉得从某种紧绷的状态里“落了地”？在评论区聊聊吧。',
    complianceTips: [
      '人物姓氏已使用“老陈”、“小顾”等通用代称，未提及任何真实大厂前员工姓名。',
      '公司名称已抽象化为“某大厂英文缩写”，街道地址泛化为老街、家属楼，避免指向具体店铺。',
      '在文末附注：“本故事根据真实职场转型见闻艺术加工改编，文中人名及细节已做虚构脱敏处理。”',
    ],
  },
};
