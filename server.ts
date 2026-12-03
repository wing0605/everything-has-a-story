import express, { Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '15mb' }));

// Initialize Google GenAI client (server-side only)
function getGeminiClient() {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY || '',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface UniversalApiConfig {
  provider?: 'gemini' | 'universal';
  baseUrl?: string;
  textModel?: string;
  imageEndpoint?: string;
  imageModel?: string;
  searchEndpoint?: string;
  enableGoogleSearch?: boolean;
  timeoutMs?: number;
  universalTemperature?: number;
}

type StyleMode = 'urban_realism' | 'xianxia' | 'micro_fantasy' | 'finance' | 'ai_tutorial';

// Format friendly error messages
function formatApiError(error: any): { status: number; message: string } {
  const raw = String(error?.message || error || '');
  const lower = raw.toLowerCase();

  if (lower.includes('429') || lower.includes('quota') || lower.includes('resource_exhausted')) {
    return {
      status: 429,
      message: '当前模型调用额度已达上限（429），请在 AI Studio「Settings > Secrets」中检查密钥额度，或在右上角「接口配置」切换至通用 OpenAI 兼容接口。',
    };
  }
  if (lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key_invalid') || lower.includes('401')) {
    return {
      status: 403,
      message: 'API 密钥无效或未配置（403），请在 AI Studio「Settings > Secrets」中配置有效的密钥。',
    };
  }
  if (lower.includes('404') || lower.includes('not_found')) {
    return {
      status: 404,
      message: '请求的模型名称不可用（404），请在「接口配置」中核对模型 ID。',
    };
  }
  if (lower.includes('abort') || lower.includes('timeout')) {
    return {
      status: 504,
      message: '请求接口超时，请检查网络连接或适当调大接口超时时间。',
    };
  }

  return {
    status: 500,
    message: raw.length > 220 ? raw.slice(0, 220) + '...' : raw || '服务端请求失败，请稍后重试',
  };
}

// Extract JSON safely from LLM text
function extractJsonFromText(rawText: string) {
  if (!rawText) return null;
  let text = rawText.trim();
  if (text.startsWith('```json')) {
    text = text.replace(/^```json\s*/, '').replace(/\s*```$/, '');
  } else if (text.startsWith('```')) {
    text = text.replace(/^```\s*/, '').replace(/\s*```$/, '');
  }
  try {
    return JSON.parse(text);
  } catch {
    const firstBrace = text.indexOf('{');
    const firstBracket = text.indexOf('[');
    const startIdx =
      firstBrace !== -1 && firstBracket !== -1
        ? Math.min(firstBrace, firstBracket)
        : firstBrace !== -1
        ? firstBrace
        : firstBracket;

    const lastBrace = text.lastIndexOf('}');
    const lastBracket = text.lastIndexOf(']');
    const endIdx = Math.max(lastBrace, lastBracket);

    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
      try {
        return JSON.parse(text.substring(startIdx, endIdx + 1));
      } catch (err) {
        console.error('Failed to parse substring JSON:', err);
      }
    }
  }
  return null;
}

// Unified LLM caller supporting Built-in Gemini + Universal OpenAI-compatible Endpoint
async function callUnifiedLLM(opts: {
  prompt: string;
  systemInstruction?: string;
  useSearch?: boolean;
  seed?: number;
  apiConfig?: UniversalApiConfig;
}): Promise<{ text: string; webSources: { title: string; url: string }[] }> {
  const cfg = opts.apiConfig || {};
  const provider = cfg.provider === 'universal' ? 'universal' : 'gemini';

  if (provider === 'universal') {
    const baseUrl = (cfg.baseUrl || process.env.UNIVERSAL_API_BASE_URL || '').trim().replace(/\/$/, '');
    if (!baseUrl) {
      throw new Error('通用接口 Base URL 未配置，请在右上角「接口配置」中填写有效的接口地址。');
    }

    const model = (cfg.textModel || process.env.UNIVERSAL_API_MODEL || 'gpt-4o-mini').trim();
    const apiKey = process.env.UNIVERSAL_API_KEY || '';
    const timeoutMs = Number(cfg.timeoutMs) || 45000;

    let searchContext = '';
    const webSources: { title: string; url: string }[] = [];

    // Optional external search webhook when using universal provider
    if (opts.useSearch && cfg.searchEndpoint) {
      try {
        const srRes = await fetch(cfg.searchEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: opts.prompt.slice(0, 300) }),
        });
        if (srRes.ok) {
          const srData = await srRes.json();
          if (srData?.results) {
            searchContext = `\n\n【外部搜索接口返回参考】：\n${JSON.stringify(srData.results).slice(0, 2000)}`;
          }
        }
      } catch (e) {
        console.warn('Custom search endpoint skipped:', e);
      }
    }

    const messages: { role: string; content: string }[] = [];
    if (opts.systemInstruction) {
      messages.push({ role: 'system', content: opts.systemInstruction });
    }
    messages.push({ role: 'user', content: opts.prompt + searchContext });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (apiKey) {
        headers['Authorization'] = `Bearer ${apiKey}`;
      }

      const endpoint = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model,
          messages,
          temperature: typeof cfg.universalTemperature === 'number' ? cfg.universalTemperature : 0.7,
        }),
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`通用接口请求失败 (${response.status}): ${errText.slice(0, 200)}`);
      }

      const data: any = await response.json();
      const text = data?.choices?.[0]?.message?.content || '';
      return { text, webSources };
    } finally {
      clearTimeout(timer);
    }
  }

  // Built-in Gemini Provider (server-side)
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY 未配置，请在 Settings > Secrets 中设置。');
  }

  const ai = getGeminiClient();
  const validGeminiModels = ['gemini-4-hydrogen', 'gemini-4-neon', 'gemini-4-carbon', 'gemini-4-argon', 'gemini-3.1-flash-lite'];
  const model = cfg.textModel && validGeminiModels.includes(cfg.textModel) ? cfg.textModel : 'gemini-4-hydrogen';

  const config: any = {};
  if (opts.systemInstruction) {
    config.systemInstruction = opts.systemInstruction;
  }
  if (opts.seed !== undefined) {
    config.seed = opts.seed;
  }
  if (opts.useSearch && cfg.enableGoogleSearch !== false) {
    config.tools = [{ googleSearch: {} }];
  }

  const response = await ai.models.generateContent({
    model,
    contents: opts.prompt,
    config,
  });

  const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const webSources = groundingChunks
    .filter((chunk: any) => chunk.web?.uri)
    .map((chunk: any) => ({
      title: chunk.web?.title || '新闻事实来源',
      url: chunk.web?.uri || '#',
    }))
    .slice(0, 6);

  return {
    text: response.text || '',
    webSources,
  };
}

// Mode-specific system guidelines
function getModeGuidelines(styleMode: StyleMode) {
  switch (styleMode) {
    case 'xianxia':
      return {
        label: '修仙风格 · 东方问道',
        defaultStylePreset: '东方水墨仙侠意境',
        adaptSystem: `你是一位擅长把“当代真实社会热点”炼化成“东方修仙短篇小说”的作家（古典留白、青衫尘缘气质）。
核心法则：
1. 把现代新闻的矛盾置换到修真界具体场景（如青石坊市、外门杂役院、茶寮摆摊老修、破败山神庙）。
2. 严禁写成升级打怪爽文！不要出现“战力+999”、“叮！系统激活”、“炼气期九层大圆满”等网文数值套话。
3. 写具体动作与古风烟火：比如“把崩了角的粗瓷碗推到炉边温着”、“灵石成色太杂，换不动二两灵米”。
4. 保留35岁成年人的克制心境：讲透宗门内卷、散修生计、百年重逢的物是人非与道心抉择。`,
        writeRules: `【修仙短篇去AI味铁律】：
1. 古典白话质感，拒绝“绝绝子”“牛逼”等现代网文跳戏词汇，也不要写成佶屈聱牙的文言文。
2. 严禁数值系统、战力等级对比和打脸爽文套路，重在写人物在灵脉枯竭或尘缘交汇处的一念取舍。
3. 结尾绝不说教（禁止“大道无情”“修仙便是修心”等喊口号收尾），在一个具体的微末动作（如吹灭油灯、拾起一枚旧玉简、听山雨敲瓦）处收尾。
4. 控制段落短小（2-4句），适合手机阅读，目标 1800-2400 字。`,
        anglesHint: `角度1：【外门杂役或坊市散修旁观视角】
角度2：【百年故人或旧徒重逢回望视角】
角度3：【凡尘劫数与微小因果错位视角】`,
      };

    case 'micro_fantasy':
      return {
        label: '微奇幻风格 · 都市异象',
        defaultStylePreset: '新海诚/都市光影感',
        adaptSystem: `你是一位擅长“90%极致写实都市日常 + 10%微奇幻规则裂缝”的短篇小说作者。
核心法则：
1. 故事绝大部分必须是普通人熟悉的现实肌理（晚高峰地铁、城中村菜市场、加班后的便利店、出租屋漏水天花板）。
2. 只嵌入一个微小、克制、自洽的奇幻规则（例如：这趟凌晨1点的末班车只收硬币且能听到乘客三年前没说出口的话；这面旧穿衣镜能多照出两秒的影子）。
3. 严禁写成超英打怪或中二异能对轰！奇幻设定只是用来照亮普通人内心深处没放下的遗憾或温柔。`,
        writeRules: `【微奇幻去AI味铁律】：
1. 90%篇幅写柴米油盐和具体动作（刷卡机嘀声、雨伞滴水、手机电量剩8%），让奇幻元素自然像呼吸一样滑入日常，不准大段解释世界观设定！
2. 禁止出现“他震惊地发现自己拥有了异能”、“命运的齿轮开始转动”等AI陈词。
3. 结尾不煽情、不强行和解，留下一丝轻盈的奇幻余韵（比如第二天一切恢复正常，只有兜里多了一枚早已被停用的老车票）。
4. 目标 1800-2400 字，短段落排版。`,
        anglesHint: `角度1：【亲历日常规则裂缝的普通打工人视角】
角度2：【守护城市隐秘角落的守夜人/老店主视角】
角度3：【通过奇幻媒介与过去/缺席之人短暂停留视角】`,
      };

    case 'finance':
      return {
        label: '理财风格 · 财富故事汇',
        defaultStylePreset: '现代极简桌面实拍',
        adaptSystem: `你是一位兼具财经记者严谨度与小说家共情力的“理财故事专栏作者”。
核心法则：
1. 拒绝枯燥说教与“月入十万秘籍”！把真实的理财热点、消费陷阱、家庭资产危机或攒钱历程写成有血有肉的人物故事。
2. 必须有**真实、算得清的账本细节**：具体到月薪、房贷利率、年化收益预期与真实亏损金额、沉没成本、流动性风险。
3. 写透钱背后的人性：面子消费、信息差焦虑、保本幻觉、以及普通人守住现金流底线的清醒。`,
        writeRules: `【理财故事去AI味铁律】：
1. 严禁营销号恐吓（禁止“再不看就晚了！”、“中产正在集体返贫”），也严禁空洞鸡汤（禁止“你永远赚不到认知以外的钱”这类车轱辘口号）。
2. 账目必须算得明明白白：通过人物在记账本、银行APP截图、或客厅餐桌对账时的具体数字冲突来推动剧情。
3. 可适当使用短小精悍的“账本复盘引用块（> 记账小结）”点破财务逻辑，但主体必须是生动的故事叙事。
4. 目标 1800-2300 字，语言平实、克制、有烟火气和警醒感。`,
        anglesHint: `角度1：【亲历消费陷阱或投资踩坑后的真实对账复盘视角】
角度2：【旁观身边亲友/父母理财决策的家庭财务冲突视角】
角度3：【坚持长期主义与现金流纪律的普通人十年对照视角】`,
      };

    case 'ai_tutorial':
      return {
        label: '真实AI教程 · 实战手记',
        defaultStylePreset: '极简黑白线条版画',
        adaptSystem: `你是一位一线实战派 AI 工作流作者，专写“真刀真枪可复现、不画大饼”的公众号真实AI教程。
核心法则：
1. 坚决反对“震惊！AI要取代人类了”或“这10个神器太炸裂了”的垃圾水文！
2. 基于真实检索到的新工具、新模型能力或真实办公/创作痛点，设计一条**完整、可落地、经得起验证的实战流程**。
3. 教程必须包含：真实痛点场景、为什么常见用法会翻车（Bad Case）、具体工具与模型选型、**可直接复制使用的结构化 Prompt 代码块**、以及实测耗费时间/成本与局限性边界。`,
        writeRules: `【真实AI教程去AI味铁律】：
1. 第一人称工程师/实战者口吻，平实真诚、说人话，就像在工位旁边手把手教同事怎么把活干完。
2. 严禁“赋能、抓手、颠覆、降维打击、革命性突破”等公关黑话！
3. 必须使用清晰的 Markdown 结构：包含 \`###\` 步骤小标题、\`**关键动作**\` 加粗、以及用 \`\`\` 包裹的**真实可复制 Prompt 模板或配置示例**。
4. 必须如实写明“这个方法在哪种情况下会翻车/不适用（踩坑复盘）”，建立读者绝对信任。目标 1600-2200 字。`,
        anglesHint: `角度1：【真实痛点破局流：从每天重复2小时的烦人活到10分钟跑通SOP】
角度2：【对比拆解避坑流：为什么直接问AI效果很烂？三步改写Prompt实测对比】
角度3：【低成本组合工作流：本地/轻量化模型+结构化校验的零幻觉实战】`,
      };

    case 'urban_realism':
    default:
      return {
        label: '都市烟火 · 现实短篇',
        defaultStylePreset: '纪实电影感胶片',
        adaptSystem: `你是一位擅长将“真实社会热点与人间奇闻”改编成高共鸣公众号短篇小说的作者与编辑。
核心原则：把“新闻”变成“故事”，而不是写时评！
1. 视角的侧移：绝对不要用上帝视角复述新闻经过，必须落到一个具体普通人的切身处境里（如保安、外卖员、35岁职员、隔壁桌食客）。
2. 用“80%真实细腻的日常铺垫 + 20%热点事件引发的命运交汇/心理波澜”来构建故事。
3. 自动将真实新闻中的人名、敏感地名、企业名替换为虚构称呼。
4. 35岁普通人的平实、克制、幽默观察，严禁结尾说教和鸡汤升华。`,
        writeRules: `【去AI味与去新闻腔铁律】：
1. 严禁时评腔（绝不写“据报道”、“引发广泛讨论”）。
2. 严禁AI八股连词（绝不出现“不仅...而且...”、“总而言之”、“不可否认的是”）。
3. 严禁结尾升华说教（禁止“愿我们都能...”、“这不禁让人深思”），在具体微小动作中收尾。
4. 适合手机短段落（2-4句），多写动作与烟火气细节，目标 1800-2400 字。`,
        anglesHint: `角度1：【边缘小人物或旁观者第一视角】
角度2：【时空回望或多年重逢视角】
角度3：【荒诞现实或黑色幽默视角】`,
      };
  }
}

// -------------------------------------------------------------
// Config Status & Connection Test Endpoints (No secrets returned!)
// -------------------------------------------------------------
app.get('/api/config/env-status', (_req: Request, res: Response) => {
  res.json({
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    hasUniversalKey: Boolean(process.env.UNIVERSAL_API_KEY),
    defaultUniversalBaseUrl: process.env.UNIVERSAL_API_BASE_URL || '',
    defaultUniversalModel: process.env.UNIVERSAL_API_MODEL || '',
    hasUniversalImageEndpoint: Boolean(process.env.UNIVERSAL_IMAGE_ENDPOINT),
  });
});

app.post('/api/config/test', async (req: Request, res: Response) => {
  const { apiConfig } = req.body as { apiConfig?: UniversalApiConfig };
  try {
    const result = await callUnifiedLLM({
      prompt: '请仅回复两个字：正常',
      useSearch: false,
      apiConfig,
    });
    return res.json({
      success: true,
      message: `接口连通测试成功！响应内容：${result.text.slice(0, 60)}`,
    });
  } catch (error: any) {
    const formatted = formatApiError(error);
    return res.status(formatted.status).json({
      success: false,
      error: formatted.message,
    });
  }
});

// -------------------------------------------------------------
// Endpoint 1: Search Current Real-World Trends (Mode-Aware + Search Grounding)
// -------------------------------------------------------------
app.post('/api/search-trends', async (req: Request, res: Response) => {
  const { category, keyword, styleMode = 'urban_realism', apiConfig } = req.body as {
    category?: string;
    keyword?: string;
    styleMode?: StyleMode;
    apiConfig?: UniversalApiConfig;
  };

  try {
    const modeInfo = getModeGuidelines(styleMode);
    const topicHint = keyword ? `，且尽量包含或关联关键词「${keyword}」` : '';

    const modeSearchFocus: Record<StyleMode, string> = {
      urban_realism: '全网近期真实发生的社会新闻、职场打工人热议、普通人生活遭遇或人间温情奇闻',
      xianxia: '近期民俗奇谈、古建考古发现、深山隐居/道观日常、传统非遗手艺或可改编为东方修仙隐喻的真实新闻',
      micro_fantasy: '都市奇妙巧合、深夜地铁/老旧小区趣闻、旧物修复故事、城市传说或充满想象力空间的真实事件',
      finance: '近期真实的消费陷阱、理财暴雷/避坑案例、普通人攒钱/副业记账实录、家庭资产决策真实讨论',
      ai_tutorial: '近期真实发布的主流AI新模型/开源工具、GitHub热门实用项目、可落地的AI提效工作流实测或Prompt避坑讨论',
    };

    const prompt = `请检索最近全网真实发生的资讯、热议事件或实战案例。
当前创作模式：【${modeInfo.label}】
目标方向：${modeSearchFocus[styleMode]}（分类标签：${category || '综合'}）${topicHint}。
请找出 4 条真实、具体、有细节且极具改编/撰写潜力的素材。

请务必按以下 JSON 数组格式直接输出（不要附加额外寒暄）：
[
  {
    "id": "trend-1",
    "title": "素材/事件概括标题（18字内）",
    "category": "${category || 'general'}",
    "summary": "100-150字真实事实简报（发生了什么、核心数据/工具/人物、具体细节）",
    "humanInterestAngle": "一句话点出在当前【${modeInfo.label}】下的核心切入价值",
    "sourceSummary": "来源与时间背景提示"
  }
]`;

    const { text, webSources } = await callUnifiedLLM({
      prompt,
      useSearch: true,
      apiConfig,
    });

    const parsed = extractJsonFromText(text);
    if (Array.isArray(parsed) && parsed.length > 0) {
      const enriched = parsed.map((item: any, idx: number) => ({
        ...item,
        id: item.id || `trend-${Date.now()}-${idx}`,
        sources: webSources.length > 0 ? webSources.slice(idx * 2, idx * 2 + 2) : [],
      }));
      return res.json({ success: true, trends: enriched, sources: webSources });
    }

    return res.status(502).json({
      success: false,
      error: '模型返回格式未能解析为列表，请重试或更换关键词。',
    });
  } catch (error: any) {
    console.error('Error searching trends:', error);
    const formatted = formatApiError(error);
    return res.status(formatted.status).json({
      success: false,
      error: formatted.message,
    });
  }
});

// -------------------------------------------------------------
// Endpoint 2: Story / Tutorial Adaptation Engine (3 Angles)
// -------------------------------------------------------------
app.post('/api/adapt-story', async (req: Request, res: Response) => {
  const { trendTitle, trendSummary, userMaterial, styleMode = 'urban_realism', apiConfig } = req.body as {
    trendTitle?: string;
    trendSummary?: string;
    userMaterial?: string;
    styleMode?: StyleMode;
    apiConfig?: UniversalApiConfig;
  };

  const modeInfo = getModeGuidelines(styleMode);
  const eventContent = userMaterial
    ? `【用户投喂的真实素材】：\n${userMaterial}`
    : `【真实原型素材】：\n标题：${trendTitle}\n概述：${trendSummary}`;

  const isTutorial = styleMode === 'ai_tutorial';

  const prompt = `${eventContent}

当前创作模式：【${modeInfo.label}】
请基于上述真实素材，设计 3 种完全不同切入角度的公众号成稿方案（适合 1600-2400 字深度阅读）：
${modeInfo.anglesHint}

请务必按以下 JSON 数组格式直接输出（严格保持纯 JSON）：
[
  {
    "angleId": "angle-1",
    "angleType": "切入角度类型",
    "title": "克制高级且吸睛的公众号标题",
    "protagonist": "${isTutorial ? '适用读者画像与实测目标（如：每天需要处理大量周报的普通运营）' : '主角人设及处境'}",
    "prototypeConnection": "与真实素材的关联及转化逻辑",
    "threeActBeats": {
      "setup": "${isTutorial ? '【起·真实痛点与Bad Case】读者日常为什么直接问AI会翻车' : '【起·生活/场景切入】平凡日常与具体环境细节铺垫'}",
      "confrontation": "${isTutorial ? '【承·完整可复现SOP】具体工具链、核心Prompt逻辑与参数拆解' : '【承·冲突介入】事件撞进主角世界，引发选择或心理波澜'}",
      "resolution": "${isTutorial ? '【转合·实测边界与成本避坑】真实输出效果、成本与不适用范围提醒' : '【转合·留白余韵】落在一个微小动作、具体账目或耐人寻味的留白处'}"
    },
    "coreAtmosphere": "${isTutorial ? '核心工具栈与输出示例关键词' : '核心意象与感官细节'}"
  }
]`;

  try {
    const { text } = await callUnifiedLLM({
      prompt,
      systemInstruction: modeInfo.adaptSystem,
      seed: 42,
      apiConfig,
    });

    const parsed = extractJsonFromText(text);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return res.json({ success: true, angles: parsed });
    }

    return res.status(502).json({
      success: false,
      error: '改编方案解析失败，请稍后重试。',
    });
  } catch (error: any) {
    console.error('Error adapting story:', error);
    const formatted = formatApiError(error);
    return res.status(formatted.status).json({
      success: false,
      error: formatted.message,
    });
  }
});

// -------------------------------------------------------------
// Endpoint 3: Outline & Beat Breakdown (Mode-Aware)
// -------------------------------------------------------------
app.post('/api/generate-outline', async (req: Request, res: Response) => {
  const { selectedAngle, styleMode = 'urban_realism', apiConfig } = req.body as {
    selectedAngle: any;
    styleMode?: StyleMode;
    apiConfig?: UniversalApiConfig;
  };

  const isTutorial = styleMode === 'ai_tutorial';
  const modeInfo = getModeGuidelines(styleMode);

  const prompt = `基于以下选定的【${modeInfo.label}】方案，生成一份结构扎实的“四部分写作细纲”（总字数 1800-2200 字）：
标题：${selectedAngle.title}
${isTutorial ? '目标人群与痛点' : '主角及设定'}：${selectedAngle.protagonist}
切入角度：${selectedAngle.angleType}
节拍大纲：${JSON.stringify(selectedAngle.threeActBeats)}

请输出包含 4 个章节的 JSON 数组，每个章节包括：
1. act: 1-4
2. title: 章节名称
3. action: ${isTutorial ? '该部分要讲清的操作步骤/Bad Case对比/实测验证' : '核心戏剧行动或账目推进'}
4. sensoryDetails: ${isTutorial ? '需要附带的代码块/Prompt模板/参数清单或避坑要点' : '关键场景道具、数字账目或感官细节'}
5. targetWordCount: 预期字数分配

直接返回 JSON 数组：
[
  {
    "act": 1,
    "title": "章节名称",
    "action": "推进内容",
    "sensoryDetails": "关键细节或Prompt要素",
    "targetWordCount": "450字"
  }
]`;

  try {
    const { text } = await callUnifiedLLM({
      prompt,
      apiConfig,
    });

    const parsed = extractJsonFromText(text);
    return res.json({ success: true, outline: Array.isArray(parsed) ? parsed : [] });
  } catch (error: any) {
    const formatted = formatApiError(error);
    return res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// -------------------------------------------------------------
// Endpoint 4: Write Full Draft (Mode-Aware + Anti-AI Rules)
// -------------------------------------------------------------
app.post('/api/write-story', async (req: Request, res: Response) => {
  const { title, protagonist, beats, outline, customNotes, styleMode = 'urban_realism', apiConfig } = req.body as {
    title: string;
    protagonist: string;
    beats: any;
    outline: any;
    customNotes?: string;
    styleMode?: StyleMode;
    apiConfig?: UniversalApiConfig;
  };

  const modeInfo = getModeGuidelines(styleMode);
  const isTutorial = styleMode === 'ai_tutorial';

  const systemInstruction = `你是一位经验丰富的微信公众号深度专栏作者。当前创作模式：【${modeInfo.label}】。
${modeInfo.writeRules}`;

  const prompt = `请创作完整的微信公众号成稿正文：
【标题】：${title}
【${isTutorial ? '适用对象与核心目标' : '主角人设'}】：${protagonist}
【结构框架】：${JSON.stringify(beats)}
${outline && outline.length > 0 ? `【参考四幕细纲】：${JSON.stringify(outline)}` : ''}
${customNotes ? `【作者特别要求】：${customNotes}` : ''}

请直接输出完整正文，分段清晰适合手机端阅读，不要输出“好的，以下是正文”之类的开场白或结束语。`;

  try {
    const { text } = await callUnifiedLLM({
      prompt,
      systemInstruction,
      apiConfig,
    });

    return res.json({ success: true, content: text });
  } catch (error: any) {
    console.error('Error generating story:', error);
    const formatted = formatApiError(error);
    return res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// -------------------------------------------------------------
// Endpoint 5: Paragraph Polish & Humanizer Tools (Mode-Aware)
// -------------------------------------------------------------
app.post('/api/polish-paragraph', async (req: Request, res: Response) => {
  const { selectedText, action, storyContext, styleMode = 'urban_realism', apiConfig } = req.body as {
    selectedText: string;
    action: string;
    storyContext?: string;
    styleMode?: StyleMode;
    apiConfig?: UniversalApiConfig;
  };

  const modeInfo = getModeGuidelines(styleMode);

  const modeActionMap: Record<StyleMode, Record<string, string>> = {
    urban_realism: {
      add_life_details: '重写这段文字，加入真实具体的市井烟火气、物件旧感与人物微动作。',
      enhance_conflict: '重写这段文字，强化人物内心暗涌或对话里话里有话的张力。',
      remove_ai_flavour: '彻底去掉AI翻译腔、排比句与说教味，改为克制接地气的35岁口语叙述。',
      continue_writing: '紧接这段文字自然向下续写2-3个短段落（约250字），保持克制烟火感。',
    },
    xianxia: {
      add_life_details: '充实这段文字中的古风器物质感、灵脉/山林环境声音与修士日常微动作，保持古典留白感。',
      enhance_conflict: '深化两人之间的因果宿命与道心抉择，避免直白吵架或中二喊口号。',
      remove_ai_flavour: '清除网文水字数套话、属性数值面板与现代出戏词汇，恢复清隽克制的修仙质感。',
      continue_writing: '紧接这段文字续写下一折尘缘（约250字），节奏从容留白。',
    },
    micro_fantasy: {
      add_life_details: '加固这段文字90%的写实都市日常细节（地铁声响、便利店冷光、水渍温度），衬托奇幻反差。',
      enhance_conflict: '放大那10%超自然规则裂缝带来的轻微宿命感与悬念，不要直接解释设定原理。',
      remove_ai_flavour: '去掉刻意煽情和冗长的奇幻名词堆砌，用极其平静的口吻叙述不可思议之事。',
      continue_writing: '紧接这段文字顺接异象余波（约250字），保持克制静谧氛围。',
    },
    finance: {
      add_life_details: '为这段文字补足真实具体的账目数字、利率/本金/月供或日常消费细节，让财务逻辑扎根现实。',
      enhance_conflict: '强化面对高息诱惑、面子消费或风控底线时的人性挣扎与代价感。',
      remove_ai_flavour: '清除营销号焦虑恐吓话术与成功学鸡汤，用算清账的冷静成年人视角重述。',
      continue_writing: '紧接这段文字延展这笔决策的后续账目后果（约250字）。',
    },
    ai_tutorial: {
      add_life_details: '为这段教程补充具体可复制的 Prompt 示例、参数设置或真实的输入/输出样例（用代码块包裹Prompt）。',
      enhance_conflict: '加入常见错误用法（Bad Case）对比，以及明确的操作避坑边界提醒。',
      remove_ai_flavour: '彻底删除“赋能、颠覆、神器、太炸裂了”等公关吹嘘废话，改为老实可靠的一线工程师实操语气。',
      continue_writing: '紧接当前步骤继续编写下一步可落地的实操配置或验证方法（约250字）。',
    },
  };

  const instructions = modeActionMap[styleMode] || modeActionMap.urban_realism;
  const instruction = instructions[action] || instructions.remove_ai_flavour;

  const prompt = `当前创作模式：【${modeInfo.label}】
【上下文背景】：
${storyContext ? storyContext.slice(0, 400) + '...' : '公众号长文'}

【待处理原文段落】：
${selectedText}

【任务要求】：
${instruction}

请直接输出修改后的纯文本（若为教程包含Prompt代码块可保留Markdown格式），不要添加任何解释性前缀。`;

  try {
    const { text } = await callUnifiedLLM({
      prompt,
      apiConfig,
    });

    return res.json({ success: true, polishedText: text.trim() });
  } catch (error: any) {
    const formatted = formatApiError(error);
    return res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// -------------------------------------------------------------
// Endpoint 6: Plan WeChat Cover and Illustrations (Mode-Aware)
// -------------------------------------------------------------
app.post('/api/plan-illustrations', async (req: Request, res: Response) => {
  const { storyTitle, storyContent, stylePreference, styleMode = 'urban_realism', apiConfig } = req.body as {
    storyTitle: string;
    storyContent: string;
    stylePreference?: string;
    styleMode?: StyleMode;
    apiConfig?: UniversalApiConfig;
  };

  const modeInfo = getModeGuidelines(styleMode);

  const prompt = `你是一位微信公众号视觉设计总监。当前内容模式为【${modeInfo.label}】。
请阅读以下文章，为其策划 1 张封面首图和 2 张内文插图：
【标题】：${storyTitle}
【画风倾向】：${stylePreference || modeInfo.defaultStylePreset}
【内容节选】：
${(storyContent || '').slice(0, 1500)}

规划规范：
1. 封面图（type: "cover"）：必须适配微信公众号首图（2.35:1 宽屏，使用 16:9 比例生成并保持核心主体居中防裁切）。
2. 内文插图（type: "article"）：2张，比例为 16:9 或 4:3，捕捉关键氛围场景或实操可视化示意图。
3. 请提供中英文双语生图提示词。

严格以 JSON 数组返回：
[
  {
    "id": "cover-img",
    "type": "cover",
    "placement": "公众号顶部封面（2.35:1 主体居中）",
    "sceneDescription": "中文画面说明",
    "promptZh": "中文生图描述",
    "promptEn": "Detailed English image generation prompt with lighting, composition, style",
    "stylePreset": "${stylePreference || modeInfo.defaultStylePreset}",
    "aspectRatio": "16:9"
  }
]`;

  try {
    const { text } = await callUnifiedLLM({
      prompt,
      apiConfig,
    });

    const parsed = extractJsonFromText(text);
    return res.json({ success: true, illustrations: Array.isArray(parsed) ? parsed : [] });
  } catch (error: any) {
    const formatted = formatApiError(error);
    return res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// -------------------------------------------------------------
// Endpoint 7: Generate Real Image (Gemini Image or Universal Image Endpoint)
// -------------------------------------------------------------
app.post('/api/generate-image-ai', async (req: Request, res: Response) => {
  const { promptEn, promptZh, aspectRatio, apiConfig } = req.body as {
    promptEn?: string;
    promptZh?: string;
    aspectRatio?: string;
    apiConfig?: UniversalApiConfig;
  };

  const validRatio = ['1:1', '3:4', '4:3', '9:16', '16:9'].includes(aspectRatio || '')
    ? aspectRatio
    : '16:9';

  const finalPrompt = promptEn || promptZh || 'A peaceful cinematic documentary scene';

  // Support custom OpenAI-compatible image endpoint if configured
  const customImageEndpoint = (apiConfig?.imageEndpoint || process.env.UNIVERSAL_IMAGE_ENDPOINT || '').trim();
  if (apiConfig?.provider === 'universal' && customImageEndpoint) {
    try {
      const apiKey = process.env.UNIVERSAL_API_KEY || '';
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

      const sizeMap: Record<string, string> = {
        '16:9': '1792x1024',
        '4:3': '1024x1024',
        '1:1': '1024x1024',
        '3:4': '1024x1792',
        '9:16': '1024x1792',
      };

      const imgRes = await fetch(customImageEndpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: apiConfig.imageModel || 'dall-e-3',
          prompt: finalPrompt,
          n: 1,
          size: sizeMap[validRatio || '16:9'] || '1024x1024',
          response_format: 'b64_json',
        }),
      });

      if (!imgRes.ok) {
        const errText = await imgRes.text();
        throw new Error(`自定义生图接口错误 (${imgRes.status}): ${errText.slice(0, 160)}`);
      }

      const imgJson: any = await imgRes.json();
      const b64 = imgJson?.data?.[0]?.b64_json;
      const url = imgJson?.data?.[0]?.url;
      if (b64) {
        return res.json({ success: true, imageUrl: `data:image/png;base64,${b64}` });
      }
      if (url) {
        return res.json({ success: true, imageUrl: url });
      }
      throw new Error('自定义生图接口未返回有效图片数据');
    } catch (err: any) {
      const formatted = formatApiError(err);
      return res.status(formatted.status).json({ success: false, error: formatted.message });
    }
  }

  // Default: Gemini Image Generation
  try {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY 未配置');
    }
    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite-image',
      contents: {
        parts: [{ text: finalPrompt }],
      },
      config: {
        imageConfig: {
          aspectRatio: validRatio as any,
        },
      },
    });

    let imageUrl = '';
    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.inlineData?.data) {
        const base64Data = part.inlineData.data;
        const mime = part.inlineData.mimeType || 'image/jpeg';
        imageUrl = `data:${mime};base64,${base64Data}`;
        break;
      }
    }

    if (imageUrl) {
      return res.json({ success: true, imageUrl });
    }

    return res.status(500).json({
      success: false,
      error: '模型未返回有效的图像数据，请尝试调整提示词或使用“本地上传替换”',
    });
  } catch (error: any) {
    console.error('Error generating image via AI:', error);
    const formatted = formatApiError(error);
    return res.status(formatted.status).json({
      success: false,
      error: formatted.message,
    });
  }
});

// -------------------------------------------------------------
// Endpoint 8: Pre-Publish Audit (Mode-Aware)
// -------------------------------------------------------------
app.post('/api/pre-publish-audit', async (req: Request, res: Response) => {
  const { storyTitle, storyContent, prototypeIncident, styleMode = 'urban_realism', apiConfig } = req.body as {
    storyTitle: string;
    storyContent: string;
    prototypeIncident?: string;
    styleMode?: StyleMode;
    apiConfig?: UniversalApiConfig;
  };

  const modeInfo = getModeGuidelines(styleMode);

  const complianceFocus: Record<StyleMode, string> = {
    urban_realism: '真实事件改编的姓名、地名、企业脱敏自检，规避名誉侵权与引战风险',
    xianxia: '确认无低俗擦边、无封建迷信违规宣扬、借古喻今的合理化免责提示',
    micro_fantasy: '确认奇幻设定与现实生活边界清晰，无不良心理暗示或真实地名误伤',
    finance: '必须包含“本文为理财故事与知识分享，不构成任何具体投资建议，市场有风险”的金融合规提示，核对数字逻辑',
    ai_tutorial: '核对文中所涉AI工具版本与价格时效性提示、Prompt可复现性检查、数据隐私脱敏提醒（勿把公司机密丢进公网模型）',
  };

  const prompt = `你是一位微信公众号资深主编。当前内容模式为【${modeInfo.label}】。
请为以下文章进行发布前体检，产出公众号后台所需物料：
【原标题】：${storyTitle}
【素材背景】：${prototypeIncident || '原创内容'}
【全文节选】：
${(storyContent || '').slice(0, 2500)}

请生成：
1. 3个不同风格备选标题（narrative 叙事留白型 / emotional 情绪或痛点共鸣型 / suspense 细节悬念或实测干货型）
2. 100-120字转发摘要（digest）
3. 文末自然聊天式读者互动提问（interactiveQuestion）
4. 3条针对【${modeInfo.label}】的专属合规自检建议（重点围绕：${complianceFocus[styleMode]}）

严格返回 JSON：
{
  "titles": {
    "narrative": "标题1",
    "emotional": "标题2",
    "suspense": "标题3"
  },
  "digest": "转发摘要...",
  "interactiveQuestion": "读者互动话术...",
  "complianceTips": [
    "自检建议1",
    "自检建议2",
    "自检建议3"
  ]
}`;

  try {
    const { text } = await callUnifiedLLM({
      prompt,
      apiConfig,
    });

    const parsed = extractJsonFromText(text);
    return res.json({ success: true, audit: parsed });
  } catch (error: any) {
    const formatted = formatApiError(error);
    return res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// -------------------------------------------------------------
// Endpoint 9: WeChat Official Account Writing Coach (Researched Craft Tools)
// -------------------------------------------------------------
app.post('/api/writing-coach', async (req: Request, res: Response) => {
  const {
    action,
    title,
    content,
    styleMode = 'urban_realism',
    apiConfig,
  } = req.body as {
    action: 'golden_opening' | 'rhythm_hooks' | 'headline_formulas' | 'bold_highlights';
    title?: string;
    content?: string;
    styleMode?: StyleMode;
    apiConfig?: UniversalApiConfig;
  };

  const modeInfo = getModeGuidelines(styleMode);
  const excerpt = (content || '').slice(0, 2600);

  if (!excerpt.trim() && action !== 'headline_formulas') {
    return res.status(400).json({ success: false, error: '请先输入正文内容后再使用公众号习作工具。' });
  }

  try {
    if (action === 'golden_opening') {
      const prompt = `你是一位公众号百万阅读资深编辑。请基于【${modeInfo.label}】风格，运用公众号“黄金前三行（3秒抓人法则）”改写下面文章的开头（每版控制在80-160字、2-3个手机短段内，绝不能写成空洞抒情或新闻导语）。

【文章标题】：${title || '未命名'}
【正文前段与大意】：
${excerpt.slice(0, 1200)}

请 strictly 按 JSON 数组返回 4 种经典开头流派：
[
  {
    "styleId": "result_flashback",
    "styleName": "结果倒叙法",
    "tip": "先抛出最反差或最戳人的结果画面，再倒回缘由",
    "text": "改写后的开头正文（可直接替换第一段）"
  },
  {
    "styleId": "abnormal_dialogue",
    "styleName": "异常对话/金句开篇",
    "tip": "用一句带有强烈情绪或生活反差感的人物原话直接开场",
    "text": "改写后的开头正文"
  },
  {
    "styleId": "counter_intuitive",
    "styleName": "打破认知/数据反差",
    "tip": "用一个反常识事实或具体数字账目击穿读者惯性思维",
    "text": "改写后的开头正文"
  },
  {
    "styleId": "extreme_dilemma",
    "styleName": "极端困境/细节特写",
    "tip": "把镜头直接推到人物手头最具体窘迫或紧张的一瞬",
    "text": "改写后的开头正文"
  }
]`;
      const { text } = await callUnifiedLLM({ prompt, apiConfig });
      const parsed = extractJsonFromText(text);
      return res.json({ success: true, result: Array.isArray(parsed) ? parsed : [] });
    }

    if (action === 'rhythm_hooks') {
      const prompt = `你是一位深谙手机端长文完读率节奏的公众号主编。公众号高完读率遵循“情绪过山车（平静切入→小波澜→强反转→留白余韵）”且每300-500字需要一个轻路标或悬念钩子。

【当前体裁】：${modeInfo.label}
【正文全文】：
${excerpt}

请分析当前节奏，并给出 3 个可直接插入正文过渡处的“情绪钩子/小标题路标”建议。
严格返回 JSON 数组：
[
  {
    "positionHint": "建议插入位置（如：第二段描述日常之后 / 冲突转折前）",
    "anchorSnippet": "原文前一句末尾10-15字（方便作者定位）",
    "hookType": "小标题路标 / 悬念转折 / 细节停顿",
    "insertText": "可直接插入文中的短句或 ### 小标题（含一行过渡句）"
  }
]`;
      const { text } = await callUnifiedLLM({ prompt, apiConfig });
      const parsed = extractJsonFromText(text);
      return res.json({ success: true, result: Array.isArray(parsed) ? parsed : [] });
    }

    if (action === 'headline_formulas') {
      const prompt = `你是一位公众号爆款标题拆解专家。请摒弃营销号震惊体，严格套用以下 5 大高打开率且克制高级的公众号标题公式，为当前【${modeInfo.label}】文章拟定 5 个备选标题：

【原标题】：${title || '未命名'}
【正文内容】：
${excerpt.slice(0, 1500)}

严格返回 JSON 数组：
[
  { "formula": "公式1：极端身份 + 违背常理行为", "title": "标题文本", "reason": "为什么吸引点击（15字内）" },
  { "formula": "公式2：具体时间节点 + 惊人反转", "title": "标题文本", "reason": "为什么吸引点击" },
  { "formula": "公式3：亲密关系/熟悉场景 + 秘密隐情", "title": "标题文本", "reason": "为什么吸引点击" },
  { "formula": "公式4：具体数字 + 反差结果", "title": "标题文本", "reason": "为什么吸引点击" },
  { "formula": "公式5：人生困境/两难选择 + 留白悬念", "title": "标题文本", "reason": "为什么吸引点击" }
]`;
      const { text } = await callUnifiedLLM({ prompt, apiConfig });
      const parsed = extractJsonFromText(text);
      return res.json({ success: true, result: Array.isArray(parsed) ? parsed : [] });
    }

    if (action === 'bold_highlights') {
      const prompt = `手机读者习惯“扫读（Skimming）”，每屏最好有 1 句直击人心的短金句或关键结论用 **双星号加粗**，帮助读者在3秒内抓住情绪重心（切忌整段加粗或每段都加）。

请从以下正文中挑选 4-5 句最值得加粗的高光短句（必须是原文中真实存在的连续字句，不要改写原文词句）。
【正文】：
${excerpt}

严格返回 JSON 数组：
[
  {
    "exactSentence": "原文中逐字匹配的短句",
    "reason": "加粗理由（如：情绪转折点 / 真实账目结论 / 人物微动作金句）"
  }
]`;
      const { text } = await callUnifiedLLM({ prompt, apiConfig });
      const parsed = extractJsonFromText(text);
      return res.json({ success: true, result: Array.isArray(parsed) ? parsed : [] });
    }

    return res.status(400).json({ success: false, error: '不支持的习作工具操作类型' });
  } catch (error: any) {
    const formatted = formatApiError(error);
    return res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// -------------------------------------------------------------
// Endpoint 10: GitHub OAuth & Private Repo Sync (Real GitHub API)
// -------------------------------------------------------------
interface GitHubUserSummary {
  login: string;
  name: string;
  avatarUrl: string;
  htmlUrl: string;
}

const pendingOAuthStates = new Map<string, number>();
const pendingExchangeCodes = new Map<string, { accessToken: string; user: GitHubUserSummary; expiresAt: number }>();
const githubSessions = new Map<string, { accessToken: string; user: GitHubUserSummary; createdAt: number }>();

function cleanupGitHubMaps() {
  const now = Date.now();
  for (const [k, exp] of pendingOAuthStates.entries()) {
    if (now - exp > 10 * 60 * 1000) pendingOAuthStates.delete(k);
  }
  for (const [k, val] of pendingExchangeCodes.entries()) {
    if (now > val.expiresAt) pendingExchangeCodes.delete(k);
  }
}

function getAppOrigin(req: Request): string {
  const configured = (process.env.APP_URL || '').trim().replace(/\/$/, '');
  if (configured && configured !== 'MY_APP_URL') {
    return configured;
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
  const host = req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

function parseCookies(cookieHeader?: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  cookieHeader.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > -1) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      cookies[k] = v;
    }
  });
  return cookies;
}

function resolveGitHubSession(req: Request): { token: string; user: GitHubUserSummary | null; mode: 'oauth' | 'token' | 'none' } {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const sid = authHeader.slice(7).trim();
    const sess = githubSessions.get(sid);
    if (sess) {
      return { token: sess.accessToken, user: sess.user, mode: 'oauth' };
    }
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies.gh_sid && githubSessions.has(cookies.gh_sid)) {
    const sess = githubSessions.get(cookies.gh_sid)!;
    return { token: sess.accessToken, user: sess.user, mode: 'oauth' };
  }
  const envToken = (process.env.GITHUB_TOKEN || '').trim();
  if (envToken) {
    return { token: envToken, user: null, mode: 'token' };
  }
  return { token: '', user: null, mode: 'none' };
}

async function githubApiRequest<T = any>(
  apiPath: string,
  token: string,
  options: { method?: string; body?: any } = {}
): Promise<{ ok: boolean; status: number; data: T | null; errorMessage?: string }> {
  const res = await fetch(`https://api.github.com${apiPath}`, {
    method: options.method || 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'wechat-story-workbench',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  if (res.status === 204) {
    return { ok: true, status: 204, data: null };
  }
  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }

  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      data: parsed,
      errorMessage: parsed?.message || text.slice(0, 180) || `GitHub API error (${res.status})`,
    };
  }
  return { ok: true, status: res.status, data: parsed };
}

function isValidRepoFullName(fullName: string): boolean {
  return /^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(fullName) && !fullName.includes('..');
}

function sanitizeGitHubSlug(rawId: string): string {
  const cleaned = (rawId || 'story').replace(/[^a-zA-Z0-9_-]/g, '-').replace(/-+/g, '-').slice(0, 64);
  return cleaned || `story-${Date.now()}`;
}

async function upsertGitHubFile(
  repoFullName: string,
  filePath: string,
  contentStr: string,
  commitMessage: string,
  token: string
) {
  const encodedPath = filePath.split('/').map((seg) => encodeURIComponent(seg)).join('/');
  const existing = await githubApiRequest<{ sha?: string }>(`/repos/${repoFullName}/contents/${encodedPath}`, token);
  const sha = existing.ok && existing.data?.sha ? existing.data.sha : undefined;
  const contentBase64 = Buffer.from(contentStr, 'utf-8').toString('base64');

  const putRes = await githubApiRequest(`/repos/${repoFullName}/contents/${encodedPath}`, token, {
    method: 'PUT',
    body: {
      message: commitMessage,
      content: contentBase64,
      ...(sha ? { sha } : {}),
    },
  });

  if (!putRes.ok) {
    throw new Error(`推送 ${filePath} 失败: ${putRes.errorMessage}`);
  }
  return putRes.data;
}

app.get('/api/github/status', async (req: Request, res: Response) => {
  const origin = getAppOrigin(req);
  const resolved = resolveGitHubSession(req);
  let user = resolved.user;

  if (resolved.mode === 'token' && resolved.token && !user) {
    const me = await githubApiRequest('/user', resolved.token);
    if (me.ok && me.data?.login) {
      user = {
        login: me.data.login,
        name: me.data.name || me.data.login,
        avatarUrl: me.data.avatar_url || '',
        htmlUrl: me.data.html_url || '',
      };
    }
  }

  return res.json({
    connected: Boolean(resolved.token),
    authMode: resolved.mode,
    oauthConfigured: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
    hasServerToken: Boolean((process.env.GITHUB_TOKEN || '').trim()),
    user,
    callbackUrls: {
      currentOriginCallback: `${origin}/auth/github/callback`,
    },
  });
});

app.get('/api/auth/github/url', (req: Request, res: Response) => {
  cleanupGitHubMaps();
  const clientId = (process.env.GITHUB_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GITHUB_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) {
    return res.status(400).json({
      success: false,
      error: '尚未在环境变量配置 GITHUB_CLIENT_ID 与 GITHUB_CLIENT_SECRET。请先在 AI Studio Settings > Secrets 中添加。',
    });
  }

  const state = crypto.randomBytes(16).toString('hex');
  pendingOAuthStates.set(state, Date.now());
  const redirectUri = `${getAppOrigin(req)}/auth/github/callback`;

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: 'repo read:user',
    state,
  });

  return res.json({
    success: true,
    url: `https://github.com/login/oauth/authorize?${params.toString()}`,
    redirectUri,
  });
});

async function handleGitHubCallback(req: Request, res: Response) {
  cleanupGitHubMaps();
  const code = String(req.query.code || '');
  const state = String(req.query.state || '');

  if (!code || !state || !pendingOAuthStates.has(state)) {
    return res.status(400).send('<!doctype html><html><body><p>GitHub 授权状态校验失败或已过期，请关闭窗口后重试。</p></body></html>');
  }
  pendingOAuthStates.delete(state);

  const clientId = (process.env.GITHUB_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GITHUB_CLIENT_SECRET || '').trim();
  const redirectUri = `${getAppOrigin(req)}/auth/github/callback`;

  try {
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
      }),
    });

    const tokenJson: any = await tokenRes.json();
    const accessToken = tokenJson?.access_token;
    if (!accessToken) {
      return res.status(400).send('<!doctype html><html><body><p>未能换取 GitHub 访问令牌，请检查应用密钥与回调地址。</p></body></html>');
    }

    const me = await githubApiRequest('/user', accessToken);
    if (!me.ok || !me.data?.login) {
      return res.status(400).send('<!doctype html><html><body><p>获取 GitHub 账号信息失败。</p></body></html>');
    }

    const user: GitHubUserSummary = {
      login: me.data.login,
      name: me.data.name || me.data.login,
      avatarUrl: me.data.avatar_url || '',
      htmlUrl: me.data.html_url || '',
    };

    const exchangeCode = crypto.randomBytes(24).toString('hex');
    pendingExchangeCodes.set(exchangeCode, {
      accessToken,
      user,
      expiresAt: Date.now() + 2 * 60 * 1000,
    });

    const safePayload = JSON.stringify({ type: 'GITHUB_OAUTH_SUCCESS', exchangeCode });
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.send(`<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><title>GitHub 授权成功</title></head>
<body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;background:#fafaf9;color:#1c1917;">
  <div style="text-align:center;padding:24px;">
    <p style="font-size:16px;font-weight:600;margin-bottom:8px;">GitHub 授权成功</p>
    <p style="font-size:13px;color:#78716c;">正在同步回到创作工作台，窗口将自动关闭…</p>
  </div>
  <script>
    (function () {
      var msg = ${safePayload};
      if (window.opener) {
        window.opener.postMessage(msg, '*');
        setTimeout(function () { window.close(); }, 350);
      }
    })();
  </script>
</body>
</html>`);
  } catch (err) {
    console.error('GitHub callback error:', err);
    return res.status(500).send('<!doctype html><html><body><p>GitHub OAuth 回调处理异常。</p></body></html>');
  }
}

app.get('/auth/github/callback', handleGitHubCallback);
app.get('/auth/github/callback/', handleGitHubCallback);

app.post('/api/auth/github/exchange', (req: Request, res: Response) => {
  cleanupGitHubMaps();
  const { exchangeCode } = req.body as { exchangeCode?: string };
  if (!exchangeCode || !pendingExchangeCodes.has(exchangeCode)) {
    return res.status(400).json({ success: false, error: '授权交换码无效或已过期' });
  }
  const entry = pendingExchangeCodes.get(exchangeCode)!;
  pendingExchangeCodes.delete(exchangeCode);

  if (Date.now() > entry.expiresAt) {
    return res.status(400).json({ success: false, error: '授权交换码已过期' });
  }

  const sessionToken = crypto.randomBytes(24).toString('hex');
  githubSessions.set(sessionToken, {
    accessToken: entry.accessToken,
    user: entry.user,
    createdAt: Date.now(),
  });

  res.cookie('gh_sid', sessionToken, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: 24 * 60 * 60 * 1000,
  });

  return res.json({
    success: true,
    sessionToken,
    user: entry.user,
  });
});

app.post('/api/github/logout', (req: Request, res: Response) => {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    githubSessions.delete(authHeader.slice(7).trim());
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies.gh_sid) {
    githubSessions.delete(cookies.gh_sid);
  }
  res.clearCookie('gh_sid', { httpOnly: true, secure: true, sameSite: 'none', partitioned: true });
  return res.json({ success: true });
});

app.get('/api/github/repos', async (req: Request, res: Response) => {
  const resolved = resolveGitHubSession(req);
  if (!resolved.token) {
    return res.status(401).json({ success: false, error: '尚未连接 GitHub 账号' });
  }
  const result = await githubApiRequest<any[]>('/user/repos?affiliation=owner&sort=updated&per_page=30', resolved.token);
  if (!result.ok || !Array.isArray(result.data)) {
    return res.status(result.status || 500).json({ success: false, error: result.errorMessage || '获取仓库列表失败' });
  }
  const repos = result.data.map((r) => ({
    id: r.id,
    name: r.name,
    fullName: r.full_name,
    private: Boolean(r.private),
    htmlUrl: r.html_url,
    defaultBranch: r.default_branch || 'main',
    updatedAt: r.updated_at,
  }));
  return res.json({ success: true, repos });
});

app.post('/api/github/create-repo', async (req: Request, res: Response) => {
  const resolved = resolveGitHubSession(req);
  if (!resolved.token) {
    return res.status(401).json({ success: false, error: '请先连接 GitHub 账号后再创建私有仓库' });
  }

  const { name, description } = req.body as { name?: string; description?: string };
  const cleanName = (name || '').trim();
  if (!/^[a-zA-Z0-9._-]{1,100}$/.test(cleanName)) {
    return res.status(400).json({ success: false, error: '仓库名仅支持字母、数字、点、短横线或下划线（1-100字符）' });
  }

  const createRes = await githubApiRequest<any>('/user/repos', resolved.token, {
    method: 'POST',
    body: {
      name: cleanName,
      description: (description || '万物皆可故事 · 公众号全流程创作草稿与排版私有备份仓库').slice(0, 200),
      private: true,
      auto_init: true,
    },
  });

  if (!createRes.ok || !createRes.data) {
    return res.status(createRes.status || 400).json({
      success: false,
      error: createRes.errorMessage || '创建私有仓库失败',
    });
  }

  const repo = {
    id: createRes.data.id,
    name: createRes.data.name,
    fullName: createRes.data.full_name,
    private: Boolean(createRes.data.private),
    htmlUrl: createRes.data.html_url,
    defaultBranch: createRes.data.default_branch || 'main',
    updatedAt: createRes.data.updated_at,
  };

  try {
    await upsertGitHubFile(
      repo.fullName,
      'README.md',
      `# ${repo.name}\n\n> 「万物皆可故事·公众号全流程创作工作台」私有云端同步仓库。\n\n目录结构：\n- \`stories/<项目ID>/正文.md\`：纯净 Markdown 正文\n- \`stories/<项目ID>/公众号排版.html\`：可直接粘贴到微信公众号后台的内联 HTML\n- \`stories/<项目ID>/project.json\`：完整工作流状态快照，支持一键从云端恢复\n`,
      'chore: initialize story workbench repository',
      resolved.token
    );
  } catch (e) {
    console.warn('Initial README update warning:', e);
  }

  return res.json({ success: true, repo });
});

app.post('/api/github/sync-project', async (req: Request, res: Response) => {
  const resolved = resolveGitHubSession(req);
  if (!resolved.token) {
    return res.status(401).json({ success: false, error: '请先连接 GitHub 账号后再推送更新' });
  }

  const { repoFullName, items, commitMessage } = req.body as {
    repoFullName?: string;
    items?: { project: any; wechatHtml: string }[];
    commitMessage?: string;
  };

  if (!repoFullName || !isValidRepoFullName(repoFullName)) {
    return res.status(400).json({ success: false, error: '无效的 GitHub 仓库名称格式' });
  }
  if (!Array.isArray(items) || items.length === 0 || items.length > 20) {
    return res.status(400).json({ success: false, error: '同步项目数量需在 1 到 20 之间' });
  }

  try {
    const syncedPaths: string[] = [];
    const safeMsg = (commitMessage || 'chore: sync stories from workbench').slice(0, 140);

    for (const item of items) {
      const proj = item.project;
      if (!proj?.id) continue;
      const slug = sanitizeGitHubSlug(proj.id);
      const mdTitle = proj.storyDraft?.title || proj.title || '未命名故事';
      const mdBody = `# ${mdTitle}\n\n- 体裁模式：${proj.styleMode || 'urban_realism'}\n- 更新时间：${proj.updatedAt || ''}\n- 字数统计：${proj.storyDraft?.wordCount || 0} 字\n\n---\n\n${proj.storyDraft?.content || ''}\n`;

      const mdPath = `stories/${slug}/正文.md`;
      const htmlPath = `stories/${slug}/公众号排版.html`;
      const jsonPath = `stories/${slug}/project.json`;

      await upsertGitHubFile(repoFullName, mdPath, mdBody, `${safeMsg} (${slug} md)`, resolved.token);
      await upsertGitHubFile(repoFullName, htmlPath, item.wechatHtml || '', `${safeMsg} (${slug} html)`, resolved.token);
      await upsertGitHubFile(repoFullName, jsonPath, JSON.stringify(proj, null, 2), `${safeMsg} (${slug} json)`, resolved.token);
      syncedPaths.push(`stories/${slug}`);
    }

    return res.json({
      success: true,
      syncedCount: syncedPaths.length,
      syncedPaths,
      syncedAt: new Date().toLocaleString('zh-CN'),
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      error: error?.message || '推送至 GitHub 仓库失败',
    });
  }
});

app.post('/api/github/pull-projects', async (req: Request, res: Response) => {
  const resolved = resolveGitHubSession(req);
  if (!resolved.token) {
    return res.status(401).json({ success: false, error: '请先连接 GitHub 账号后再拉取恢复' });
  }

  const { repoFullName } = req.body as { repoFullName?: string };
  if (!repoFullName || !isValidRepoFullName(repoFullName)) {
    return res.status(400).json({ success: false, error: '无效的 GitHub 仓库名称格式' });
  }

  try {
    const dirRes = await githubApiRequest<any[]>(`/repos/${repoFullName}/contents/stories`, resolved.token);
    if (!dirRes.ok) {
      if (dirRes.status === 404) {
        return res.json({ success: true, projects: [] });
      }
      return res.status(dirRes.status || 500).json({
        success: false,
        error: dirRes.errorMessage || '读取仓库 stories 目录失败',
      });
    }

    const dirs = Array.isArray(dirRes.data) ? dirRes.data.filter((d) => d.type === 'dir').slice(0, 20) : [];
    const pulledProjects: any[] = [];

    for (const dir of dirs) {
      const slug = sanitizeGitHubSlug(dir.name);
      const fileRes = await githubApiRequest<{ content?: string; encoding?: string }>(
        `/repos/${repoFullName}/contents/stories/${encodeURIComponent(slug)}/project.json`,
        resolved.token
      );
      if (fileRes.ok && fileRes.data?.content) {
        try {
          const decoded = Buffer.from(fileRes.data.content.replace(/\n/g, ''), 'base64').toString('utf-8');
          const parsed = JSON.parse(decoded);
          if (parsed?.id && parsed?.storyDraft) {
            pulledProjects.push(parsed);
          }
        } catch (err) {
          console.warn(`Failed to parse ${slug}/project.json`, err);
        }
      }
    }

    return res.json({ success: true, projects: pulledProjects });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      error: error?.message || '从 GitHub 拉取草稿失败',
    });
  }
});

// -------------------------------------------------------------
// Endpoint 11: 100% Local Account & Local Disk Storage (Zero Google)
// -------------------------------------------------------------
interface LocalAccountRecord {
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  passwordSalt: string;
  defaultWeChatAccount: string;
  defaultAuthorName: string;
  preferredMode: StyleMode;
  githubRepoFullName: string;
  createdAtMs: number;
  updatedAtMs: number;
}

interface LocalDatabaseSchema {
  accounts: LocalAccountRecord[];
  stories: Record<string, any[]>;
}

const LOCAL_DATA_DIR = path.resolve(__dirname, '.local-data');
const LOCAL_DB_PATH = path.resolve(LOCAL_DATA_DIR, 'workbench-db.json');
const localAuthSessions = new Map<string, { accountId: string; createdAtMs: number }>();
let localDbQueue: Promise<any> = Promise.resolve();

function assertSafeLocalDbPath() {
  if (!LOCAL_DB_PATH.startsWith(LOCAL_DATA_DIR + path.sep)) {
    throw new Error('Unsafe local database path');
  }
}

async function readLocalDb(): Promise<LocalDatabaseSchema> {
  assertSafeLocalDbPath();
  await fs.promises.mkdir(LOCAL_DATA_DIR, { recursive: true });
  try {
    const raw = await fs.promises.readFile(LOCAL_DB_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    return {
      accounts: Array.isArray(parsed?.accounts) ? parsed.accounts : [],
      stories: parsed?.stories && typeof parsed.stories === 'object' ? parsed.stories : {},
    };
  } catch (err: any) {
    if (err?.code === 'ENOENT') {
      const initial: LocalDatabaseSchema = { accounts: [], stories: {} };
      await fs.promises.writeFile(LOCAL_DB_PATH, JSON.stringify(initial, null, 2), 'utf-8');
      return initial;
    }
    throw err;
  }
}

function mutateLocalDb<T>(mutator: (db: LocalDatabaseSchema) => Promise<T> | T): Promise<T> {
  const next = localDbQueue.then(async () => {
    const db = await readLocalDb();
    const result = await mutator(db);
    assertSafeLocalDbPath();
    const tmpPath = path.resolve(LOCAL_DATA_DIR, `workbench-db.${process.pid}.tmp`);
    if (!tmpPath.startsWith(LOCAL_DATA_DIR + path.sep)) {
      throw new Error('Unsafe temp path');
    }
    await fs.promises.writeFile(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
    await fs.promises.rename(tmpPath, LOCAL_DB_PATH);
    return result;
  });
  localDbQueue = next.catch(() => {});
  return next;
}

function hashLocalPassword(password: string, existingSalt?: string) {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyLocalPassword(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

function toPublicLocalAccount(acc: LocalAccountRecord) {
  return {
    uid: acc.id,
    username: acc.username,
    displayName: acc.displayName,
    defaultWeChatAccount: acc.defaultWeChatAccount,
    defaultAuthorName: acc.defaultAuthorName,
    preferredMode: acc.preferredMode,
    githubRepoFullName: acc.githubRepoFullName,
    createdAtMs: acc.createdAtMs,
  };
}

function resolveLocalSession(req: Request): { accountId: string | null; viaCookie: boolean } {
  const localTokenHeader = (req.headers['x-local-session'] as string) || '';
  if (localTokenHeader && localAuthSessions.has(localTokenHeader.trim())) {
    return { accountId: localAuthSessions.get(localTokenHeader.trim())!.accountId, viaCookie: false };
  }
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const tok = authHeader.slice(7).trim();
    if (localAuthSessions.has(tok)) {
      return { accountId: localAuthSessions.get(tok)!.accountId, viaCookie: false };
    }
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies.local_sid && localAuthSessions.has(cookies.local_sid)) {
    return { accountId: localAuthSessions.get(cookies.local_sid)!.accountId, viaCookie: true };
  }
  return { accountId: null, viaCookie: false };
}

function assertCsrfIfCookieAuth(req: Request, viaCookie: boolean): boolean {
  if (!viaCookie) return true;
  return req.headers['x-requested-with'] === 'XMLHttpRequest';
}

function setLocalSessionCookie(res: Response, sid: string) {
  res.cookie('local_sid', sid, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

function isValidLocalStoryId(id: string): boolean {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

function mergeStoryListsServer(existingList: any[], incomingList: any[]): any[] {
  const map = new Map<string, any>();
  for (const item of existingList) {
    if (item?.id && isValidLocalStoryId(String(item.id))) {
      map.set(item.id, item);
    }
  }
  for (const item of incomingList) {
    if (!item?.id || !isValidLocalStoryId(String(item.id))) continue;
    const prev = map.get(item.id);
    if (!prev || (Number(item.updatedAtMs) || 0) >= (Number(prev.updatedAtMs) || 0)) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values()).sort((a, b) => (Number(b.updatedAtMs) || 0) - (Number(a.updatedAtMs) || 0));
}

app.get('/api/local/accounts', async (_req: Request, res: Response) => {
  try {
    const db = await readLocalDb();
    const list = db.accounts.map((a) => ({
      uid: a.id,
      username: a.username,
      displayName: a.displayName,
      storyCount: Array.isArray(db.stories[a.id]) ? db.stories[a.id].length : 0,
      createdAtMs: a.createdAtMs,
    }));
    return res.json({ success: true, accounts: list });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || '读取本地账号列表失败' });
  }
});

app.get('/api/local/me', async (req: Request, res: Response) => {
  try {
    const { accountId } = resolveLocalSession(req);
    if (!accountId) {
      return res.json({ authenticated: false, user: null });
    }
    const db = await readLocalDb();
    const acc = db.accounts.find((a) => a.id === accountId);
    if (!acc) {
      return res.json({ authenticated: false, user: null });
    }
    return res.json({ authenticated: true, user: toPublicLocalAccount(acc) });
  } catch {
    return res.json({ authenticated: false, user: null });
  }
});

app.post('/api/local/register', async (req: Request, res: Response) => {
  const {
    username,
    password,
    displayName,
    defaultAuthorName,
    defaultWeChatAccount,
    preferredMode = 'urban_realism',
    initialProjects,
  } = req.body as {
    username?: string;
    password?: string;
    displayName?: string;
    defaultAuthorName?: string;
    defaultWeChatAccount?: string;
    preferredMode?: StyleMode;
    initialProjects?: any[];
  };

  const cleanUsername = (username || '').trim();
  if (!/^[a-zA-Z0-9_\-\u4e00-\u9fa5]{2,32}$/.test(cleanUsername)) {
    return res.status(400).json({
      success: false,
      error: '账号名需为 2-32 位中文、字母、数字、下划线或短横线',
    });
  }
  if (!password || password.length < 4 || password.length > 128) {
    return res.status(400).json({ success: false, error: '密码长度需在 4 到 128 位之间' });
  }

  try {
    const created = await mutateLocalDb((db) => {
      const exists = db.accounts.some(
        (a) => a.username.toLowerCase() === cleanUsername.toLowerCase()
      );
      if (exists) {
        throw new Error('该本地账号名已被注册，请更换或直接登录');
      }

      const now = Date.now();
      const { salt, hash } = hashLocalPassword(password);
      const validModes: StyleMode[] = ['urban_realism', 'xianxia', 'micro_fantasy', 'finance', 'ai_tutorial'];
      const safeMode: StyleMode = validModes.includes(preferredMode) ? preferredMode : 'urban_realism';

      const newAcc: LocalAccountRecord = {
        id: `local-${crypto.randomBytes(8).toString('hex')}`,
        username: cleanUsername,
        displayName: (displayName || cleanUsername).trim().slice(0, 60),
        passwordHash: hash,
        passwordSalt: salt,
        defaultWeChatAccount: (defaultWeChatAccount || '市井小说家').trim().slice(0, 60),
        defaultAuthorName: (defaultAuthorName || cleanUsername).trim().slice(0, 60),
        preferredMode: safeMode,
        githubRepoFullName: '',
        createdAtMs: now,
        updatedAtMs: now,
      };

      db.accounts.push(newAcc);
      if (Array.isArray(initialProjects) && initialProjects.length > 0) {
        db.stories[newAcc.id] = mergeStoryListsServer([], initialProjects.slice(0, 50));
      } else {
        db.stories[newAcc.id] = [];
      }
      return newAcc;
    });

    const sessionToken = crypto.randomBytes(24).toString('hex');
    localAuthSessions.set(sessionToken, { accountId: created.id, createdAtMs: Date.now() });
    setLocalSessionCookie(res, sessionToken);

    return res.json({
      success: true,
      sessionToken,
      user: toPublicLocalAccount(created),
    });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || '创建本地账号失败' });
  }
});

app.post('/api/local/login', async (req: Request, res: Response) => {
  const { username, password } = req.body as { username?: string; password?: string };
  const cleanUsername = (username || '').trim();
  if (!cleanUsername || !password) {
    return res.status(400).json({ success: false, error: '请输入账号名和密码' });
  }

  try {
    const db = await readLocalDb();
    const acc = db.accounts.find((a) => a.username.toLowerCase() === cleanUsername.toLowerCase());
    if (!acc || !verifyLocalPassword(password, acc.passwordSalt, acc.passwordHash)) {
      return res.status(401).json({ success: false, error: '账号名或密码不正确' });
    }

    const sessionToken = crypto.randomBytes(24).toString('hex');
    localAuthSessions.set(sessionToken, { accountId: acc.id, createdAtMs: Date.now() });
    setLocalSessionCookie(res, sessionToken);

    return res.json({
      success: true,
      sessionToken,
      user: toPublicLocalAccount(acc),
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || '登录失败' });
  }
});

app.post('/api/local/logout', (req: Request, res: Response) => {
  const localTokenHeader = (req.headers['x-local-session'] as string) || '';
  if (localTokenHeader) localAuthSessions.delete(localTokenHeader.trim());
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) localAuthSessions.delete(authHeader.slice(7).trim());
  const cookies = parseCookies(req.headers.cookie);
  if (cookies.local_sid) localAuthSessions.delete(cookies.local_sid);

  res.clearCookie('local_sid', { httpOnly: true, secure: true, sameSite: 'none', partitioned: true });
  return res.json({ success: true });
});

app.put('/api/local/profile', async (req: Request, res: Response) => {
  const { accountId, viaCookie } = resolveLocalSession(req);
  if (!accountId) return res.status(401).json({ success: false, error: '请先登录本地账号' });
  if (!assertCsrfIfCookieAuth(req, viaCookie)) {
    return res.status(403).json({ success: false, error: '缺少安全校验请求头' });
  }

  const {
    displayName,
    defaultAuthorName,
    defaultWeChatAccount,
    preferredMode,
    githubRepoFullName,
    currentPassword,
    newPassword,
  } = req.body as Record<string, any>;

  try {
    const updatedUser = await mutateLocalDb((db) => {
      const acc = db.accounts.find((a) => a.id === accountId);
      if (!acc) throw new Error('本地账号不存在');

      if (typeof displayName === 'string' && displayName.trim()) {
        acc.displayName = displayName.trim().slice(0, 60);
      }
      if (typeof defaultAuthorName === 'string') {
        acc.defaultAuthorName = defaultAuthorName.trim().slice(0, 60);
      }
      if (typeof defaultWeChatAccount === 'string') {
        acc.defaultWeChatAccount = defaultWeChatAccount.trim().slice(0, 60);
      }
      if (['urban_realism', 'xianxia', 'micro_fantasy', 'finance', 'ai_tutorial'].includes(preferredMode)) {
        acc.preferredMode = preferredMode;
      }
      if (typeof githubRepoFullName === 'string') {
        acc.githubRepoFullName = githubRepoFullName.trim().slice(0, 160);
      }

      if (newPassword) {
        if (!currentPassword || !verifyLocalPassword(String(currentPassword), acc.passwordSalt, acc.passwordHash)) {
          throw new Error('原密码校验未通过，无法修改密码');
        }
        if (String(newPassword).length < 4 || String(newPassword).length > 128) {
          throw new Error('新密码长度需在 4-128 位之间');
        }
        const hashed = hashLocalPassword(String(newPassword));
        acc.passwordSalt = hashed.salt;
        acc.passwordHash = hashed.hash;
      }

      acc.updatedAtMs = Date.now();
      return toPublicLocalAccount(acc);
    });

    return res.json({ success: true, user: updatedUser });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || '更新账号资料失败' });
  }
});

app.get('/api/local/stories', async (req: Request, res: Response) => {
  const { accountId } = resolveLocalSession(req);
  if (!accountId) return res.status(401).json({ success: false, error: '请先登录本地账号' });

  try {
    const db = await readLocalDb();
    const stories = Array.isArray(db.stories[accountId]) ? db.stories[accountId] : [];
    return res.json({ success: true, stories });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || '读取本地故事失败' });
  }
});

app.put('/api/local/stories/:storyId', async (req: Request, res: Response) => {
  const { accountId, viaCookie } = resolveLocalSession(req);
  if (!accountId) return res.status(401).json({ success: false, error: '请先登录本地账号' });
  if (!assertCsrfIfCookieAuth(req, viaCookie)) {
    return res.status(403).json({ success: false, error: '缺少安全校验请求头' });
  }

  const storyId = req.params.storyId;
  if (!isValidLocalStoryId(storyId)) {
    return res.status(400).json({ success: false, error: '无效的故事 ID' });
  }

  const { project } = req.body as { project?: any };
  if (!project || typeof project !== 'object' || project.id !== storyId) {
    return res.status(400).json({ success: false, error: '故事数据结构无效' });
  }

  try {
    await mutateLocalDb((db) => {
      const currentList = Array.isArray(db.stories[accountId]) ? db.stories[accountId] : [];
      db.stories[accountId] = mergeStoryListsServer(currentList, [project]);
    });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || '保存本地故事失败' });
  }
});

app.post('/api/local/stories/bulk-sync', async (req: Request, res: Response) => {
  const { accountId, viaCookie } = resolveLocalSession(req);
  if (!accountId) return res.status(401).json({ success: false, error: '请先登录本地账号' });
  if (!assertCsrfIfCookieAuth(req, viaCookie)) {
    return res.status(403).json({ success: false, error: '缺少安全校验请求头' });
  }

  const { projects } = req.body as { projects?: any[] };
  if (!Array.isArray(projects) || projects.length > 100) {
    return res.status(400).json({ success: false, error: '批量同步项目列表格式无效' });
  }

  try {
    const merged = await mutateLocalDb((db) => {
      const currentList = Array.isArray(db.stories[accountId]) ? db.stories[accountId] : [];
      const nextList = mergeStoryListsServer(currentList, projects);
      db.stories[accountId] = nextList;
      return nextList;
    });
    return res.json({ success: true, stories: merged });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || '同步本地故事失败' });
  }
});

app.delete('/api/local/stories/:storyId', async (req: Request, res: Response) => {
  const { accountId, viaCookie } = resolveLocalSession(req);
  if (!accountId) return res.status(401).json({ success: false, error: '请先登录本地账号' });
  if (!assertCsrfIfCookieAuth(req, viaCookie)) {
    return res.status(403).json({ success: false, error: '缺少安全校验请求头' });
  }

  const storyId = req.params.storyId;
  if (!isValidLocalStoryId(storyId)) {
    return res.status(400).json({ success: false, error: '无效的故事 ID' });
  }

  try {
    await mutateLocalDb((db) => {
      const currentList = Array.isArray(db.stories[accountId]) ? db.stories[accountId] : [];
      db.stories[accountId] = currentList.filter((item) => item.id !== storyId);
    });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || '删除本地故事失败' });
  }
});

// -------------------------------------------------------------
// Dev & Production Server Routing
// -------------------------------------------------------------
const PORT = 3000;
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(__dirname, 'dist/index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
});
