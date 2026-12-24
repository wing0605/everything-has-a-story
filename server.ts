import express, { Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { spawn } from 'child_process';
import dotenv from 'dotenv';

import {
  getModeGuidelines,
  formatPersonaPrompt,
  formatVoiceRegisterPrompt,
  UNIVERSAL_ANTI_AI_RULES,
  buildUserVoiceAnchoringPrompt,
  type StyleMode,
  type VoiceRegister,
  type WritingPersona,
} from './server/prompts/styleModes.js';
import { detectAiSmell, buildTargetedDeAiChecklist } from './src/utils/aiSmellDetector.js';
import { getRealTimeHotTrends } from './server/services/hotTrends.js';
import {
  runWebSearch,
  resolveSearchProvider,
  formatSearchResultsForPrompt,
  type WebSearchConfig,
} from './server/services/webSearch.js';
import {
  callUnifiedLLM,
  streamUnifiedLLM,
  generateImageUnified,
  detectProviderModels,
  queryProviderBalance,
  extractJsonFromText,
  formatApiError,
  DEFAULT_GEMINI_TEXT_MODEL,
  DEFAULT_GEMINI_IMAGE_MODEL,
  type UniversalApiConfig,
} from './server/services/llm.js';
import {
  getUsageSummary,
  updateUsagePricing,
  clearUsageRecords,
  DEFAULT_PRICING_CONFIG,
} from './server/services/usageTracker.js';
import {
  LOCAL_IMAGES_DIR,
  readLocalDb,
  mutateLocalDb,
  sanitizeWritingPersona,
  isValidLocalStoryId,
  mergeStoryListsServer,
  saveDataUrlToLocalDisk,
  cacheRemoteImageToLocalDisk,
  offloadProjectImages,
} from './server/services/localDb.js';
import { registerGitSyncRoutes } from './server/services/gitSync.js';
import { registerWeChatRoutes } from './server/services/wechatApi.js';
import { registerWeChatScheduleRoutes, startWeChatScheduler } from './server/services/wechatScheduler.js';
import {
  registerUpdaterRoutes,
  registerDesktopRestartHandler,
  registerDesktopQuitHandler,
} from './server/services/appUpdater.js';

export { registerDesktopRestartHandler, registerDesktopQuitHandler };
import {
  getDistDir,
  getEnvFilePath,
  getLocalDataDir,
  isElectronRuntime,
  isPackagedExecutable,
  isPkgRuntime,
} from './server/services/runtimePaths.js';

dotenv.config({ path: getEnvFilePath() });

export const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '25mb' }));

// Health check endpoint for Docker / Nginx / Desktop / Portable Exe
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    env: process.env.NODE_ENV || 'development',
    runtime: isElectronRuntime()
      ? 'electron'
      : isPkgRuntime()
      ? 'portable-exe'
      : process.env.NODE_ENV === 'production'
      ? 'production'
      : 'development',
    uptimeSec: Math.floor(process.uptime()),
  });
});

// Serve locally offloaded images cleanly (keeps localStorage & JSON lightweight)
app.use('/local-images', express.static(LOCAL_IMAGES_DIR, { maxAge: '7d' }));

// -------------------------------------------------------------
// Config Status & Connection Test
// -------------------------------------------------------------
app.get('/api/config/env-status', (_req: Request, res: Response) => {
  res.json({
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    hasUniversalKey: Boolean(process.env.UNIVERSAL_API_KEY),
    defaultUniversalBaseUrl: process.env.UNIVERSAL_API_BASE_URL || '',
    defaultUniversalModel: process.env.UNIVERSAL_API_MODEL || '',
    defaultGeminiTextModel: DEFAULT_GEMINI_TEXT_MODEL,
    defaultGeminiImageModel: DEFAULT_GEMINI_IMAGE_MODEL,
    hasUniversalImageEndpoint: Boolean(process.env.UNIVERSAL_IMAGE_ENDPOINT),
    hasWeChatConfig: Boolean(process.env.WECHAT_APP_ID && process.env.WECHAT_APP_SECRET),
    defaultSearchProvider: resolveSearchProvider(),
    hasSearchKey: Boolean(
      process.env.SEARCH_API_KEY ||
        process.env.BOCHA_API_KEY ||
        process.env.TAVILY_API_KEY ||
        process.env.SERPER_API_KEY
    ),
  });
});

app.post('/api/search/test', async (req: Request, res: Response) => {
  const { query = '人工智能 最新动态', searchConfig } = req.body as {
    query?: string;
    searchConfig?: WebSearchConfig;
  };
  try {
    const result = await runWebSearch(query, searchConfig, 4);
    if (result.provider === 'none') {
      return res.json({
        success: true,
        provider: result.provider,
        providerLabel: result.providerLabel,
        count: 0,
        message: '已关闭联网搜索（将仅依赖大模型自身知识库生成选题）。',
      });
    }
    return res.json({
      success: true,
      provider: result.provider,
      providerLabel: result.providerLabel,
      count: result.items.length,
      sampleTitle: result.items[0]?.title || '',
      message:
        result.items.length > 0
          ? `${result.providerLabel} 连通成功！检索到 ${result.items.length} 条实时资讯（示例：${result.items[0].title.slice(0, 26)}）`
          : `${result.providerLabel} 已连通，但当前关键词未返回结果。`,
    });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      error: err?.message || '搜索引擎连通测试失败',
    });
  }
});

app.post('/api/config/models', async (req: Request, res: Response) => {
  const { baseUrl, apiKey, provider, timeoutMs } = req.body as {
    baseUrl?: string;
    apiKey?: string;
    provider?: 'universal' | 'gemini';
    timeoutMs?: number;
  };
  try {
    const discovered = await detectProviderModels({
      baseUrl,
      apiKey,
      provider,
      timeoutMs,
    });
    return res.json({
      success: true,
      ...discovered,
    });
  } catch (error: any) {
    const formatted = formatApiError(error);
    return res.status(formatted.status === 500 ? 400 : formatted.status).json({
      success: false,
      error: error?.message || formatted.message || '自动检测模型列表失败',
    });
  }
});

app.post('/api/config/test', async (req: Request, res: Response) => {
  const { apiConfig } = req.body as { apiConfig?: UniversalApiConfig };
  try {
    const result = await callUnifiedLLM({
      prompt: '请仅回复两个字：正常',
      useSearch: false,
      apiConfig,
      usageAction: 'config-test',
      usageActionLabel: '接口连通测试',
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
// Live Provider Balance Query & Local Token/Image Usage Analytics
// -------------------------------------------------------------
app.post('/api/config/balance', async (req: Request, res: Response) => {
  const { baseUrl, apiKey, provider } = req.body as {
    baseUrl?: string;
    apiKey?: string;
    provider?: 'universal' | 'gemini';
  };
  try {
    const balance = await queryProviderBalance({ baseUrl, apiKey, provider });
    return res.json({ success: true, balance });
  } catch (error: any) {
    const formatted = formatApiError(error);
    return res.status(formatted.status === 500 ? 400 : formatted.status).json({
      success: false,
      error: error?.message || formatted.message || '账号余额查询失败',
    });
  }
});

app.get('/api/usage', async (_req: Request, res: Response) => {
  try {
    const summary = await getUsageSummary();
    return res.json({ success: true, ...summary });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || '读取用量统计失败' });
  }
});

app.put('/api/usage/pricing', async (req: Request, res: Response) => {
  const body = (req.body || {}) as Record<string, any>;
  try {
    await updateUsagePricing({
      usdToCnyRate: body.usdToCnyRate,
      defaultInputPer1MCny: body.defaultInputPer1MCny,
      defaultOutputPer1MCny: body.defaultOutputPer1MCny,
      defaultPerImageCny: body.defaultPerImageCny,
      modelRules: Array.isArray(body.modelRules) ? body.modelRules : undefined,
    });
    const summary = await getUsageSummary();
    return res.json({ success: true, ...summary });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || '更新单价配置失败' });
  }
});

app.post('/api/usage/pricing/reset', async (_req: Request, res: Response) => {
  try {
    await updateUsagePricing(DEFAULT_PRICING_CONFIG);
    const summary = await getUsageSummary();
    return res.json({ success: true, ...summary });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || '重置单价配置失败' });
  }
});

app.delete('/api/usage', async (_req: Request, res: Response) => {
  try {
    await clearUsageRecords();
    const summary = await getUsageSummary();
    return res.json({ success: true, ...summary });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || '清空用量记录失败' });
  }
});

// -------------------------------------------------------------
// Endpoint 0: Free Real-Time Chinese Hot Trends (0 API cost)
// -------------------------------------------------------------
app.get('/api/hot-trends', async (req: Request, res: Response) => {
  const source = String(req.query.source || 'baidu');
  try {
    const data = await getRealTimeHotTrends(source);
    return res.json({ success: true, ...data });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || '获取今日热榜失败' });
  }
});

// -------------------------------------------------------------
// Endpoint 0.5: Beginner One-Sentence Express Full Draft
// -------------------------------------------------------------
app.post('/api/quick-draft', async (req: Request, res: Response) => {
  const {
    idea,
    styleMode = 'life_essay',
    persona,
    apiConfig,
  } = req.body as {
    idea?: string;
    styleMode?: StyleMode;
    persona?: WritingPersona;
    apiConfig?: UniversalApiConfig;
  };

  const cleanIdea = (idea || '').trim();
  if (!cleanIdea) {
    return res.status(400).json({ success: false, error: '请先输入一句话，告诉我你想写什么主题' });
  }

  const modeInfo = getModeGuidelines(styleMode);
  const personaText = formatPersonaPrompt(persona);

  const systemInstruction = `你是一位擅长帮作者写出自然耐读微信公众号文章的资深主编。当前体裁：【${modeInfo.label}】。
${modeInfo.writeRules}

${UNIVERSAL_ANTI_AI_RULES}${personaText}`;

  const voiceAnchor = buildUserVoiceAnchoringPrompt(cleanIdea);
  const prompt = `请根据作者给出的内容，直接产出完整的公众号成品物料（标题、正文、摘要、互动提问、话题标签与封面副标题）：
${voiceAnchor || `【作者的想法】：${cleanIdea}`}

要求：
1. 标题（title）：直白有信息量、像真人起的标题，严格不超过 32 字（严禁出现“褶皱/微光/治愈/破防/深思”等AI文艺词）。
2. 正文（content）：1200-1800 字，手机端短段落，合理包含 2-3 个朴实的 \`### 小标题\` 和不超过 3 处 \`**加粗**\`；句子长短错落，绝不说教、绝不堆砌 AI 套话。
3. 摘要（digest）：60-110 字，平实勾起阅读兴趣，适合微信转发卡片展示。
4. 互动提问（interactiveQuestion）：文末像朋友聊天一样的自然提问。
5. 话题标签（topicTags）：3-4 个不带 # 的简短标签。
6. 封面副标题（coverSubtitle）：10-18 字的简短副标题，用于制作文字封面。

请严格按以下 JSON 格式直接返回（不要附加额外解释）：
{
  "title": "文章标题",
  "content": "完整正文内容（换行使用 \\n\\n）",
  "digest": "转发摘要",
  "interactiveQuestion": "文末互动提问",
  "topicTags": ["标签1", "标签2", "标签3"],
  "coverSubtitle": "封面副标题短句"
}`;

  try {
    const { text } = await callUnifiedLLM({
      prompt,
      systemInstruction,
      apiConfig,
      usageAction: 'quick-draft',
      usageActionLabel: '一句话成稿',
    });
    const parsed = extractJsonFromText(text);
    if (parsed?.title && parsed?.content) {
      return res.json({ success: true, result: parsed });
    }
    return res.status(502).json({
      success: false,
      error: '生成结果未能解析，请点击重试或换一句话描述',
    });
  } catch (error: any) {
    const formatted = formatApiError(error);
    return res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// -------------------------------------------------------------
// Endpoint 1: Search Current Real-World Trends (Multi-Engine Web Search + Optional AI Synthesis)
// -------------------------------------------------------------
app.post('/api/search-trends', async (req: Request, res: Response) => {
  const {
    category,
    keyword,
    styleMode = 'urban_realism',
    directSearchOnly = false,
    apiConfig,
  } = req.body as {
    category?: string;
    keyword?: string;
    styleMode?: StyleMode;
    directSearchOnly?: boolean;
    apiConfig?: UniversalApiConfig;
  };

  try {
    const modeInfo = getModeGuidelines(styleMode);
    const cleanKeyword = (keyword || '').trim();
    const searchQuery = cleanKeyword
      ? `${cleanKeyword} ${category && category !== 'general' ? category : ''}`.trim()
      : `${modeInfo.label.split('·')[0]} 最新 热点 趋势`;

    // Step 1: Run decoupled web search engine (Built-in Bing/DDG / Bocha / Tavily / Serper / SearXNG / Custom)
    let searchRes: Awaited<ReturnType<typeof runWebSearch>> | null = null;
    try {
      searchRes = await runWebSearch(
        searchQuery,
        {
          searchProvider: apiConfig?.searchProvider,
          searchApiKey: apiConfig?.searchApiKey,
          searchEndpoint: apiConfig?.searchEndpoint,
        },
        6
      );
    } catch (searchErr: any) {
      if (directSearchOnly) {
        return res.status(400).json({
          success: false,
          error: searchErr?.message || '联网检索失败，请检查搜索工具配置',
        });
      }
      console.warn('Primary web search failed, continuing with LLM synthesis:', searchErr?.message);
    }

    const directItems = (searchRes?.items || []).map((item, idx) => ({
      id: `web-${Date.now()}-${idx}`,
      title: item.title.slice(0, 36),
      category: category || 'general',
      summary: item.snippet || item.title,
      humanInterestAngle: `${item.source || searchRes?.providerLabel || '全网资讯'}，可结合「${modeInfo.label}」视角切入改编`,
      sourceSummary: [item.source, item.publishedAt].filter(Boolean).join(' · ') || searchRes?.providerLabel,
      sources: item.url ? [{ title: item.source || '查看原文', url: item.url }] : [],
    }));

    // If user clicked "纯搜索直出" OR has no AI key configured yet, return real web search cards directly (0 LLM cost!)
    const hasConfiguredLlmKey = Boolean(
      (apiConfig?.apiKey || '').trim() ||
        (apiConfig?.provider === 'gemini' ? process.env.GEMINI_API_KEY : process.env.UNIVERSAL_API_KEY) ||
        (apiConfig?.baseUrl || '').includes('11434')
    );

    if (directSearchOnly || (!hasConfiguredLlmKey && directItems.length > 0)) {
      if (directItems.length === 0) {
        return res.status(404).json({
          success: false,
          error: '未检索到相关资讯，请换一个关键词或切换搜索引擎再试。',
        });
      }
      return res.json({
        success: true,
        mode: 'direct-web-search',
        searchProviderLabel: searchRes?.providerLabel,
        warning: searchRes?.warning,
        trends: directItems,
        sources: directItems.flatMap((t) => t.sources || []),
      });
    }

    // Step 2: Synthesize structured angles with ANY configured LLM using the grounded search results
    const topicHint = cleanKeyword ? `，且尽量包含或关联关键词「${cleanKeyword}」` : '';
    const groundedBlock = searchRes?.items?.length
      ? formatSearchResultsForPrompt(searchRes.items, searchRes.providerLabel)
      : '';

    const prompt = `请基于以下实时检索素材或近期热点，整理 4 条适合公众号创作的真实资讯、热议事件或实战案例。
当前创作模式：【${modeInfo.label}】
目标方向：${modeInfo.searchFocus}（分类标签：${category || '综合'}）${topicHint}。${groundedBlock}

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

    const { text } = await callUnifiedLLM({
      prompt,
      useSearch: false,
      apiConfig,
      usageAction: 'search-trends',
      usageActionLabel: '热点选题归纳',
    });

    const webSources = (searchRes?.items || [])
      .filter((it) => it.url)
      .map((it) => ({ title: it.source || it.title, url: it.url }));

    const parsed = extractJsonFromText(text);
    if (Array.isArray(parsed) && parsed.length > 0) {
      const enriched = parsed.map((item: any, idx: number) => ({
        ...item,
        id: item.id || `trend-${Date.now()}-${idx}`,
        sources:
          webSources.length > 0
            ? webSources.slice(idx, idx + 2).length > 0
              ? webSources.slice(idx, idx + 2)
              : webSources.slice(0, 1)
            : [],
      }));
      return res.json({
        success: true,
        mode: 'search-plus-ai',
        searchProviderLabel: searchRes?.providerLabel,
        warning: searchRes?.warning,
        trends: enriched,
        sources: webSources,
      });
    }

    // Graceful fallback: if LLM output wasn't valid JSON but we have live search results, return them
    if (directItems.length > 0) {
      return res.json({
        success: true,
        mode: 'direct-web-search',
        searchProviderLabel: searchRes?.providerLabel,
        warning: searchRes?.warning,
        trends: directItems,
        sources: webSources,
      });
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
  const {
    trendTitle,
    trendSummary,
    userMaterial,
    styleMode = 'urban_realism',
    persona,
    apiConfig,
  } = req.body as {
    trendTitle?: string;
    trendSummary?: string;
    userMaterial?: string;
    styleMode?: StyleMode;
    persona?: WritingPersona;
    apiConfig?: UniversalApiConfig;
  };

  const modeInfo = getModeGuidelines(styleMode);
  const cleanUserMaterial = (userMaterial || '').trim();
  const hasRichUserDraft = cleanUserMaterial.length >= 80;
  const eventContent = cleanUserMaterial
    ? buildUserVoiceAnchoringPrompt(cleanUserMaterial)
    : `【真实原型素材】：\n标题：${trendTitle}\n概述：${trendSummary}`;

  const isTutorial = styleMode === 'ai_tutorial';

  const anglesDirective = hasRichUserDraft
    ? `【特别注意：用户已经自己写了 ${cleanUserMaterial.length} 字的亲笔底稿！严禁把用户原稿洗成千篇一律的 AI 鸡汤或虚构保安/外卖员/大厂小李的套路故事！】
请基于用户的亲笔底稿，给出 3 种真正接地气、无 AI 味的延展方向：
角度1：【原声顺写（推荐）】：严格保留用户原文的人称、真实经历、核心原句和说话口吻，只顺着用户的思路把后续展开讲透，绝不改头换面另编主角。
角度2：【深挖具体切面】：抓住用户原稿里最有意思或最扎心的一个具体细节/观点，围绕这个点往下深挖，语言同样贴合用户原本的风格。
角度3：【换个现实对照切口】：在不背离用户真实经历的前提下，换一个更直白或反常识的切入角度展开，绝不强行煽情或拔高说教。`
    : `请基于上述真实素材，设计 3 种完全不同、接地气且无 AI 味的公众号成稿方案（适合 1500-2200 字阅读）：
${modeInfo.anglesHint}`;

  const prompt = `${eventContent}

当前创作模式：【${modeInfo.label}】
${anglesDirective}

写作方案要求：
- 标题必须像真人起的，直白有信息量（不超过 32 字），严禁出现“褶皱、微光、治愈、破防、命运的齿轮、深思、那些被忽略的……”等 AI 味标题词！
- 节拍大纲直接写“具体要写哪件事/哪句实在话/哪个真实细节”，禁止空洞文艺腔（如“泛黄灯光、空气中弥漫着、心中泛起涟漪”）。

请务必按以下 JSON 数组格式直接输出（严格保持纯 JSON）：
[
  {
    "angleId": "angle-1",
    "angleType": "切入角度类型（简洁直白，如：原声顺写 / 细节深挖）",
    "title": "直白耐读的真人口吻标题（控制在32字以内，无AI文艺词）",
    "protagonist": "${
      isTutorial
        ? '适用读者与具体要解决的问题'
        : hasRichUserDraft
        ? '沿用原文真实叙述视角（如：作者本人“我”，严禁另编无关人设）'
        : '具体人物与真实处境（不套用刻板工具人）'
    }",
    "prototypeConnection": "如何承接并保留素材里的真实细节与核心想法",
    "threeActBeats": {
      "setup": "${isTutorial ? '【起·真实痛点与翻车样例】具体什么场景下直接问AI不好用' : '【起·自然切入】直接从具体事件或作者原文切入，不兜圈子不铺陈虚景'}",
      "confrontation": "${isTutorial ? '【承·可复现做法】具体步骤、工具与核心 Prompt 思路' : '【承·具体展开】沿着真实事件、对话或想法转折往下推进，讲具体事实'}",
      "resolution": "${isTutorial ? '【转合·实测边界与踩坑】真实效果、耗时与不适用情况' : '【转合·干净收尾】落在一个具体细节、动作或实在想法上，绝不强行升华说教'}"
    },
    "coreAtmosphere": "${isTutorial ? '核心工具与可复制示例关键词' : '文章中要保留或补充的具体真实细节与口吻特征（绝不写伪文艺意象）'}"
  }
]`;

  try {
    const { text } = await callUnifiedLLM({
      prompt,
      systemInstruction: `${modeInfo.adaptSystem}\n\n${UNIVERSAL_ANTI_AI_RULES}${formatPersonaPrompt(persona)}`,
      apiConfig,
      usageAction: 'adapt-story',
      usageActionLabel: '三视角改编',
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
// Endpoint 3: Outline & Beat Breakdown
// -------------------------------------------------------------
app.post('/api/generate-outline', async (req: Request, res: Response) => {
  const {
    selectedAngle,
    userMaterial,
    trendSummary,
    styleMode = 'urban_realism',
    persona,
    apiConfig,
  } = req.body as {
    selectedAngle: any;
    userMaterial?: string;
    trendSummary?: string;
    styleMode?: StyleMode;
    persona?: WritingPersona;
    apiConfig?: UniversalApiConfig;
  };

  const isTutorial = styleMode === 'ai_tutorial';
  const modeInfo = getModeGuidelines(styleMode);
  const voiceAnchor = buildUserVoiceAnchoringPrompt(userMaterial || trendSummary);

  const prompt = `基于以下选定的【${modeInfo.label}】方案，生成一份扎实、像真人写作提纲一样的“四部分写作细纲”（总字数 1600-2100 字）：
标题：${selectedAngle.title}
${isTutorial ? '目标人群与痛点' : '叙述视角与人物'}：${selectedAngle.protagonist}
切入角度：${selectedAngle.angleType}
节拍大纲：${JSON.stringify(selectedAngle.threeActBeats)}
${voiceAnchor}

细纲要求：
- 如果上面有【作者原始亲笔素材】，必须明确标注把作者原稿的内容、原话和细节安排在哪些章节里，顺着作者的口吻往下写，严禁把作者原文抛开重编！
- 章节名朴实自然，绝不要做成四字/八字工整对仗，也不要用“写在最后”这种八股标题。

请输出包含 4 个章节的 JSON 数组，每个章节包括：
1. act: 1-4
2. title: 朴实自然的章节名称
3. action: ${isTutorial ? '该部分要讲清的操作步骤/Bad Case对比/实测验证' : '这一段具体要写哪件事、哪段原稿内容或推进什么真实细节'}
4. sensoryDetails: ${isTutorial ? '需要附带的代码块/Prompt模板/参数清单或避坑要点' : '要保留的原文细节、具体动作、对话或数字（不要堆砌空洞形容词）'}
5. targetWordCount: 预期字数分配

直接返回 JSON 数组：
[
  {
    "act": 1,
    "title": "章节名称",
    "action": "推进内容",
    "sensoryDetails": "关键真实细节或原文保留点",
    "targetWordCount": "450字"
  }
]`;

  try {
    const { text } = await callUnifiedLLM({
      prompt,
      systemInstruction: `${modeInfo.adaptSystem}\n\n${UNIVERSAL_ANTI_AI_RULES}${formatPersonaPrompt(persona)}`,
      apiConfig,
      usageAction: 'generate-outline',
      usageActionLabel: '四幕细纲',
    });

    const parsed = extractJsonFromText(text);
    return res.json({ success: true, outline: Array.isArray(parsed) ? parsed : [] });
  } catch (error: any) {
    const formatted = formatApiError(error);
    return res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// -------------------------------------------------------------
// Endpoint 4: Write Full Draft (Non-streaming & SSE Streaming)
// -------------------------------------------------------------
function formatOutlineAsHumanNotes(beats: any, outline: any): string {
  const lines: string[] = [];
  if (Array.isArray(outline) && outline.length > 0) {
    lines.push('【参考写作脉络（只用来串事情，千万别照抄提纲里的书面腔，也不要机械凑成字数齐整的四段模板）】：');
    outline.forEach((b: any, idx: number) => {
      const titlePart = String(b?.title || '').trim();
      const actionPart = String(b?.action || '').trim();
      const detailPart = String(b?.sensoryDetails || '').trim();
      const seg = [
        `${idx + 1}. ${titlePart || `第${idx + 1}部分`}`,
        actionPart ? `要写的事：${actionPart}` : '',
        detailPart ? `要带上的具体细节：${detailPart}` : '',
      ]
        .filter(Boolean)
        .join('；');
      lines.push(seg);
    });
  } else if (beats && typeof beats === 'object') {
    const parts = [
      beats.setup ? `开头切入：${beats.setup}` : '',
      beats.confrontation ? `中间展开：${beats.confrontation}` : '',
      beats.resolution ? `收尾落点：${beats.resolution}` : '',
    ].filter(Boolean);
    if (parts.length > 0) {
      lines.push(`【参考故事走向（顺着自然讲，别硬套起承转合书面语）】：\n${parts.join('\n')}`);
    }
  }
  return lines.join('\n');
}

function buildWriteStoryPayload(body: any) {
  const {
    title,
    protagonist,
    angleType,
    prototypeConnection,
    coreAtmosphere,
    beats,
    outline,
    userMaterial,
    trendSummary,
    customNotes,
    styleMode = 'urban_realism',
    voiceRegister,
    persona,
  } = body;
  const modeInfo = getModeGuidelines(styleMode);
  const isTutorial = styleMode === 'ai_tutorial';
  const voiceAnchor = buildUserVoiceAnchoringPrompt(userMaterial || trendSummary);
  const registerDirective = formatVoiceRegisterPrompt(voiceRegister as VoiceRegister, styleMode);
  const outlineNotes = formatOutlineAsHumanNotes(beats, outline);

  const systemInstruction = `你是一位文字干净、说话像活人、绝不拿腔拿调的微信公众号作者。当前内容类型：【${modeInfo.label}】。
${modeInfo.writeRules}${registerDirective}

${UNIVERSAL_ANTI_AI_RULES}${formatPersonaPrompt(persona)}`;

  const prompt = `请像真人亲笔写长文一样，直接写出这篇公众号正文：
【标题】：${title}
${angleType ? `【切入方向】：${angleType}` : ''}
【${isTutorial ? '适用对象与核心目标' : '叙述视角与人物'}】：${protagonist}
${prototypeConnection ? `【素材承接】：${prototypeConnection}` : ''}
${coreAtmosphere ? `【要带上的真实细节】：${coreAtmosphere}` : ''}
${outlineNotes}
${voiceAnchor}
${customNotes ? `【作者特别要求】：${customNotes}` : ''}

落笔前默念 4 条铁律：
1. 说人话！能用大白话说清楚的事绝不端着写散文，能用“他没吭声”绝不写“沉默在空气中蔓延”。
2. 零 AI 句式：全文不要出现“不是……而是……”、“与其说……不如说……”、三段排比、高频“当……时”开头、“**关键词**：解释”的 PPT 列表体，也不要出现任何黑名单伪文艺词。
3. 如果上面有【作者原始亲笔素材】，严格贴着作者原本的人称、说话习惯和句子节奏往下写，把作者原话里的真实细节自然融进去。
4. 事写完就干脆停住，绝不要在段落结尾或文末硬塞鸡汤金句、人生感悟或“愿我们都能……”。直接输出正文，不要任何开场白或结束语。`;

  return { systemInstruction, prompt };
}

app.post('/api/write-story', async (req: Request, res: Response) => {
  const { apiConfig } = req.body;
  const { systemInstruction, prompt } = buildWriteStoryPayload(req.body);

  try {
    const { text } = await callUnifiedLLM({
      prompt,
      systemInstruction,
      temperature: 0.85,
      presencePenalty: 0.35,
      frequencyPenalty: 0.25,
      apiConfig,
      usageAction: 'write-story',
      usageActionLabel: '正文生成',
    });
    return res.json({ success: true, content: text });
  } catch (error: any) {
    console.error('Error generating story:', error);
    const formatted = formatApiError(error);
    return res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

app.post('/api/write-story-stream', async (req: Request, res: Response) => {
  const { apiConfig } = req.body;
  const { systemInstruction, prompt } = buildWriteStoryPayload(req.body);

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  try {
    await streamUnifiedLLM({
      prompt,
      systemInstruction,
      temperature: 0.85,
      presencePenalty: 0.35,
      frequencyPenalty: 0.25,
      apiConfig,
      usageAction: 'write-story-stream',
      usageActionLabel: '流式正文写作',
      onChunk: (delta) => {
        res.write(`data: ${JSON.stringify({ delta })}\n\n`);
      },
    });
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
  } catch (error: any) {
    const formatted = formatApiError(error);
    res.write(`data: ${JSON.stringify({ error: formatted.message })}\n\n`);
    res.end();
  }
});

// -------------------------------------------------------------
// Endpoint 5: Paragraph Polish & Humanizer Tools
// -------------------------------------------------------------
app.post('/api/polish-paragraph', async (req: Request, res: Response) => {
  const {
    selectedText,
    action,
    storyContext,
    styleMode = 'urban_realism',
    voiceRegister,
    persona,
    apiConfig,
  } = req.body as {
    selectedText: string;
    action: string;
    storyContext?: string;
    styleMode?: StyleMode;
    voiceRegister?: VoiceRegister;
    persona?: WritingPersona;
    apiConfig?: UniversalApiConfig;
  };

  const modeInfo = getModeGuidelines(styleMode);
  const instruction = modeInfo.polishActions[action] || modeInfo.polishActions.remove_ai_flavour;
  const registerDirective = formatVoiceRegisterPrompt(voiceRegister, styleMode);
  const paragraphDiagnosis =
    action === 'remove_ai_flavour' ? buildTargetedDeAiChecklist(detectAiSmell(selectedText || '')) : '';

  const prompt = `当前创作模式：【${modeInfo.label}】
【上下文背景】：
${storyContext ? storyContext.slice(0, 400) + '...' : '公众号长文'}

【待处理原文段落】：
${selectedText}
${paragraphDiagnosis}

【任务要求】：
${instruction}

请直接输出修改后的纯文本（若为教程包含Prompt代码块可保留Markdown格式），像真人随手写出来的话一样自然，不要添加任何解释性前缀。`;

  try {
    const { text } = await callUnifiedLLM({
      prompt,
      systemInstruction: `你是专把生硬 AI 稿改回真人大白话的资深文字编辑。${registerDirective}\n\n${UNIVERSAL_ANTI_AI_RULES}${formatPersonaPrompt(persona)}`,
      temperature: 0.82,
      presencePenalty: 0.3,
      frequencyPenalty: 0.25,
      apiConfig,
      usageAction: 'polish-paragraph',
      usageActionLabel: '段落润色',
    });
    return res.json({ success: true, polishedText: text.trim() });
  } catch (error: any) {
    const formatted = formatApiError(error);
    return res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// -------------------------------------------------------------
// Endpoint 5.5: Full-Article Humanizer / De-AI Rewrite (Diagnostic-Guided)
// -------------------------------------------------------------
app.post('/api/deai-rewrite', async (req: Request, res: Response) => {
  const {
    title,
    content,
    userMaterial,
    styleMode = 'urban_realism',
    voiceRegister,
    persona,
    apiConfig,
  } = req.body as {
    title?: string;
    content?: string;
    userMaterial?: string;
    styleMode?: StyleMode;
    voiceRegister?: VoiceRegister;
    persona?: WritingPersona;
    apiConfig?: UniversalApiConfig;
  };

  const cleanContent = (content || '').trim();
  if (!cleanContent) {
    return res.status(400).json({ success: false, error: '当前正文为空，请先输入或生成文章内容' });
  }

  const modeInfo = getModeGuidelines(styleMode);
  const voiceAnchor = buildUserVoiceAnchoringPrompt(userMaterial);
  const registerDirective = formatVoiceRegisterPrompt(voiceRegister, styleMode);
  const beforeReport = detectAiSmell(cleanContent);
  const targetedChecklist = buildTargetedDeAiChecklist(beforeReport);

  const systemInstruction = `你是一位以“毒辣砍废话、把 AI 腔彻底改成人话”著称的资深中文编辑。当前体裁：【${modeInfo.label}】。
你的工作不是润色得更“华丽”，恰恰相反——是把华而不实、拿腔拿调、像机器翻译或语文作文的句子全部剥掉，改成真人脱口而出、读着顺嘴、有生活毛边的实在中文。${registerDirective}

${UNIVERSAL_ANTI_AI_RULES}${formatPersonaPrompt(persona)}`;

  const prompt = `请对下面这篇公众号文章做一次彻底的「去 AI 味、改回人话」深度改稿：
【文章标题】：${title || '未命名稿件'}
${voiceAnchor}${targetedChecklist}

【待洗稿的当前全文】：
${cleanContent}

【逐句改稿硬要求】：
1. **彻底重写句式，不要只换近义词**：把“当……时”、“一种XX感袭来”、“不是……而是……”、“与其说……不如说……”、“不仅……而且……”、“一方面……另一方面……”全部拆成直白的中文短句。
2. **狠砍垫话与总结句**：把多余的“其实、说到底、本质上、值得注意的是、不可否认、总而言之”直接删掉；把每个小节末尾生硬拔高的金句和结尾说教鸡汤全部删掉，让文章在具体事实或细节处自然落地。
3. **拆掉 PPT 列表腔**：如果有满屏“**关键词**：解释”的汇报体，改成自然连贯的口语段落（教程类可保留必要的步骤和代码块）。
4. **保真与保护**：保留原有的核心事实、人物/逻辑顺序和大致篇幅；如果有【作者原始亲笔素材】，口吻必须向作者原稿靠拢。**严格保留原文中已有的 Markdown 图片 \`![...](...)\`、\`[插图N]\` 占位符、表格和代码块内容不变**，不要删掉任何图片标记。
5. 直接输出改好的完整正文，不要输出任何开场白、修改说明或结束语。`;

  try {
    const { text } = await callUnifiedLLM({
      prompt,
      systemInstruction,
      temperature: 0.84,
      presencePenalty: 0.35,
      frequencyPenalty: 0.25,
      apiConfig,
      usageAction: 'deai-rewrite',
      usageActionLabel: '全文去AI味',
    });
    const cleaned = text.trim();
    const afterReport = detectAiSmell(cleaned);
    return res.json({
      success: true,
      content: cleaned,
      aiSmellBefore: beforeReport.score,
      aiSmellAfter: afterReport.score,
      issuesBefore: beforeReport.issues.length,
      issuesAfter: afterReport.issues.length,
    });
  } catch (error: any) {
    const formatted = formatApiError(error);
    return res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// -------------------------------------------------------------
// Endpoint 6 & 7: Plan & Generate Illustrations (Auto Disk Offload)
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
1. 封面图（type: "cover"）：必须适配微信公众号首图（2.35:1 宽屏，使用 16:9 比例生成并保持核心主体居中偏上，底部1/3留空避免被公众号标题遮挡）。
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
      usageAction: 'plan-illustrations',
      usageActionLabel: '插图提示词策划',
    });

    const parsed = extractJsonFromText(text);
    return res.json({ success: true, illustrations: Array.isArray(parsed) ? parsed : [] });
  } catch (error: any) {
    const formatted = formatApiError(error);
    return res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

async function persistGeneratedImage(
  rawImageUrl: string,
  signal?: AbortSignal,
  onProgressMsg?: (message: string) => void
): Promise<string> {
  if (rawImageUrl.startsWith('data:image/')) {
    onProgressMsg?.('图片已生成，正在写入本地缓存…');
    try {
      return await saveDataUrlToLocalDisk(rawImageUrl, 'ai');
    } catch (err) {
      console.warn('[image-gen] saveDataUrlToLocalDisk failed, returning inline data URI fallback:', err);
      return rawImageUrl;
    }
  }
  if (/^https?:\/\//i.test(rawImageUrl)) {
    onProgressMsg?.('图片已生成，正在自动下载并转存到本地防失效…');
    const cached = await cacheRemoteImageToLocalDisk(rawImageUrl, 'ai', signal);
    if (cached) return cached;
  }
  return rawImageUrl;
}

app.post('/api/generate-image-ai', async (req: Request, res: Response) => {
  const { promptEn, promptZh, aspectRatio, apiConfig } = req.body as {
    promptEn?: string;
    promptZh?: string;
    aspectRatio?: string;
    apiConfig?: UniversalApiConfig;
  };

  const controller = new AbortController();
  const handleClose = () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  };
  res.on('close', handleClose);

  try {
    const rawImageUrl = await generateImageUnified({
      promptEn,
      promptZh,
      aspectRatio,
      apiConfig,
      usageAction: 'generate-image-ai',
      usageActionLabel: 'AI 插图生成',
      signal: controller.signal,
    });
    if (controller.signal.aborted || res.writableEnded) return;
    const finalUrl = await persistGeneratedImage(rawImageUrl, controller.signal);
    if (res.writableEnded) return;
    return res.json({ success: true, imageUrl: finalUrl });
  } catch (error: any) {
    if (controller.signal.aborted && res.writableEnded) return;
    if (error?.code !== 'USER_ABORTED') {
      console.error('Error generating image via AI:', error);
    }
    const formatted = formatApiError(error);
    if (res.writableEnded) return;
    return res.status(formatted.status).json({
      success: false,
      aborted: error?.code === 'USER_ABORTED',
      error: formatted.message,
    });
  } finally {
    res.off('close', handleClose);
  }
});

app.post('/api/generate-image-ai-stream', async (req: Request, res: Response) => {
  const { promptEn, promptZh, aspectRatio, apiConfig } = req.body as {
    promptEn?: string;
    promptZh?: string;
    aspectRatio?: string;
    apiConfig?: UniversalApiConfig;
  };

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const controller = new AbortController();
  const sendEvent = (payload: Record<string, any>) => {
    if (res.writableEnded || controller.signal.aborted) return;
    try {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    } catch {
      // ignore write errors on closed sockets
    }
  };

  const heartbeat = setInterval(() => {
    if (res.writableEnded || controller.signal.aborted) return;
    try {
      res.write(`: keepalive\n\n`);
    } catch {
      // ignore
    }
  }, 5000);

  const handleClose = () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  };
  res.on('close', handleClose);

  try {
    sendEvent({
      type: 'progress',
      stage: 'init',
      message: '已提交生图任务，正在初始化接口配置…',
    });

    const rawImageUrl = await generateImageUnified({
      promptEn,
      promptZh,
      aspectRatio,
      apiConfig,
      usageAction: 'generate-image-ai',
      usageActionLabel: 'AI 插图生成',
      signal: controller.signal,
      onProgress: (ev) => {
        sendEvent({ type: 'progress', ...ev });
      },
    });

    if (controller.signal.aborted || res.writableEnded) return;

    const finalUrl = await persistGeneratedImage(rawImageUrl, controller.signal, (msg) => {
      sendEvent({
        type: 'progress',
        stage: 'saving',
        message: msg,
      });
    });

    if (controller.signal.aborted || res.writableEnded) return;
    sendEvent({
      type: 'done',
      success: true,
      imageUrl: finalUrl,
    });
    res.end();
  } catch (error: any) {
    if (error?.code !== 'USER_ABORTED') {
      console.error('Error generating image via AI stream:', error);
    }
    if (!res.writableEnded) {
      const formatted = formatApiError(error);
      try {
        res.write(
          `data: ${JSON.stringify({
            type: 'error',
            aborted: error?.code === 'USER_ABORTED',
            error: formatted.message,
          })}\n\n`
        );
        res.end();
      } catch {
        // ignore
      }
    }
  } finally {
    clearInterval(heartbeat);
    res.off('close', handleClose);
  }
});

// Upload local image directly to disk so localStorage stays lightweight
app.post('/api/local/upload-image', async (req: Request, res: Response) => {
  const { dataUrl, prefix } = req.body as { dataUrl?: string; prefix?: string };
  if (!dataUrl || !dataUrl.startsWith('data:image/')) {
    return res.status(400).json({ success: false, error: '无效的图片数据格式' });
  }
  try {
    const imageUrl = await saveDataUrlToLocalDisk(dataUrl, prefix || 'upload');
    return res.json({ success: true, imageUrl });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || '保存本地图片失败' });
  }
});

// -------------------------------------------------------------
// Endpoint 8: Pre-Publish Audit + WeChat Search SEO Keywords & Tags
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

  const prompt = `你是一位微信公众号资深主编与微信搜一搜 SEO 优化专家。当前内容模式为【${modeInfo.label}】。
请为以下文章进行发布前体检，产出公众号后台所需全部物料：
【原标题】：${storyTitle}
【素材背景】：${prototypeIncident || '原创内容'}
【全文节选】：
${(storyContent || '').slice(0, 2500)}

请严格按公众号后台硬规范生成：
1. 3个不同风格备选标题（每个严格不超过32字，建议24字内，兼顾搜一搜核心关键词前置：narrative 叙事留白型 / emotional 情绪或痛点共鸣型 / suspense 细节悬念或实测干货型）
2. 100-120字转发摘要（digest，自然融入核心搜索词，严格不超过120字）
3. 文末自然聊天式读者互动提问（interactiveQuestion）
4. 3条针对【${modeInfo.label}】的专属合规自检建议（重点围绕：${modeInfo.complianceFocus}）
5. 5个微信「搜一搜」推荐核心搜索词（seoKeywords，用户真实会搜的短语）
6. 3-5个适合公众号底部挂载的「话题标签」（topicTags，不带#号，如：职场转型、深夜故事）

严格返回 JSON：
{
  "titles": {
    "narrative": "标题1",
    "emotional": "标题2",
    "suspense": "标题3"
  },
  "digest": "转发摘要...",
  "interactiveQuestion": "读者互动话术...",
  "complianceTips": ["自检建议1", "自检建议2", "自检建议3"],
  "seoKeywords": ["关键词1", "关键词2", "关键词3", "关键词4", "关键词5"],
  "topicTags": ["标签1", "标签2", "标签3"]
}`;

  try {
    const { text } = await callUnifiedLLM({
      prompt,
      apiConfig,
      usageAction: 'pre-publish-audit',
      usageActionLabel: '发布前体检',
    });

    const parsed = extractJsonFromText(text);
    return res.json({ success: true, audit: parsed });
  } catch (error: any) {
    const formatted = formatApiError(error);
    return res.status(formatted.status).json({ success: false, error: formatted.message });
  }
});

// -------------------------------------------------------------
// Endpoint 9: WeChat Official Account Writing Coach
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

请严格按 JSON 数组返回 4 种经典开头流派：
[
  { "styleId": "result_flashback", "styleName": "结果倒叙法", "tip": "先抛出最反差或最戳人的结果画面，再倒回缘由", "text": "改写后的开头正文" },
  { "styleId": "abnormal_dialogue", "styleName": "异常对话/金句开篇", "tip": "用一句带有强烈情绪或生活反差感的人物原话直接开场", "text": "改写后的开头正文" },
  { "styleId": "counter_intuitive", "styleName": "打破认知/数据反差", "tip": "用一个反常识事实或具体数字账目击穿读者惯性思维", "text": "改写后的开头正文" },
  { "styleId": "extreme_dilemma", "styleName": "极端困境/细节特写", "tip": "把镜头直接推到人物手头最具体窘迫或紧张的一瞬", "text": "改写后的开头正文" }
]`;
      const { text } = await callUnifiedLLM({
        prompt,
        apiConfig,
        usageAction: 'writing-coach-opening',
        usageActionLabel: '习作·黄金开头',
      });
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
      const { text } = await callUnifiedLLM({
        prompt,
        apiConfig,
        usageAction: 'writing-coach-rhythm',
        usageActionLabel: '习作·节奏路标',
      });
      const parsed = extractJsonFromText(text);
      return res.json({ success: true, result: Array.isArray(parsed) ? parsed : [] });
    }

    if (action === 'headline_formulas') {
      const prompt = `你是一位公众号爆款标题拆解专家。请摒弃营销号震惊体，严格套用以下 5 大高打开率且克制高级的公众号标题公式（每个标题严格控制在32字内），为当前【${modeInfo.label}】文章拟定 5 个备选标题：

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
      const { text } = await callUnifiedLLM({
        prompt,
        apiConfig,
        usageAction: 'writing-coach-headlines',
        usageActionLabel: '习作·标题公式',
      });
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
      const { text } = await callUnifiedLLM({
        prompt,
        apiConfig,
        usageAction: 'writing-coach-bold',
        usageActionLabel: '习作·金句加粗',
      });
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
// Endpoint 10: Personal Local Disk Storage Routes (No Login Required)
// -------------------------------------------------------------
app.get('/api/local/stories', async (_req: Request, res: Response) => {
  try {
    const db = await readLocalDb();
    return res.json({ success: true, stories: db.stories, persona: db.persona || null });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || '读取本地故事失败' });
  }
});

app.put('/api/local/persona', async (req: Request, res: Response) => {
  const cleaned = sanitizeWritingPersona(req.body?.persona ?? req.body);
  if (!cleaned) {
    return res.status(400).json({ success: false, error: '写作人设数据结构无效' });
  }

  try {
    await mutateLocalDb((db) => {
      db.persona = cleaned;
    });
    return res.json({ success: true, persona: cleaned });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || '保存写作人设失败' });
  }
});

app.put('/api/local/stories/:storyId', async (req: Request, res: Response) => {
  const storyId = req.params.storyId;
  if (!isValidLocalStoryId(storyId)) {
    return res.status(400).json({ success: false, error: '无效的故事 ID' });
  }

  const { project } = req.body as { project?: any };
  if (!project || typeof project !== 'object' || project.id !== storyId) {
    return res.status(400).json({ success: false, error: '故事数据结构无效' });
  }

  try {
    const offloaded = await offloadProjectImages(project);
    await mutateLocalDb((db) => {
      db.stories = mergeStoryListsServer(db.stories, [offloaded]);
    });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || '保存本地故事失败' });
  }
});

app.post('/api/local/stories/bulk-sync', async (req: Request, res: Response) => {
  const { projects } = req.body as { projects?: any[] };
  if (!Array.isArray(projects) || projects.length > 100) {
    return res.status(400).json({ success: false, error: '批量同步项目列表格式无效' });
  }

  try {
    const offloadedList = await Promise.all(projects.map(offloadProjectImages));
    const merged = await mutateLocalDb((db) => {
      const nextList = mergeStoryListsServer(db.stories, offloadedList);
      db.stories = nextList;
      return nextList;
    });
    return res.json({ success: true, stories: merged });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || '同步本地故事失败' });
  }
});

app.delete('/api/local/stories/:storyId', async (req: Request, res: Response) => {
  const storyId = req.params.storyId;
  if (!isValidLocalStoryId(storyId)) {
    return res.status(400).json({ success: false, error: '无效的故事 ID' });
  }

  try {
    await mutateLocalDb((db) => {
      db.stories = db.stories.filter((item) => item.id !== storyId);
    });
    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || '删除本地故事失败' });
  }
});

// Register Git CLI Sync, WeChat Official Account Draft Box (+ Scheduler), and Online Updater routes
registerGitSyncRoutes(app);
registerWeChatRoutes(app);
registerWeChatScheduleRoutes(app);
registerUpdaterRoutes(app);

// -------------------------------------------------------------
// Dev, Production, Portable .exe & Electron Server Startup
// -------------------------------------------------------------
export interface StartServerOptions {
  port?: number;
  host?: string;
  autoPort?: boolean;
  openBrowser?: boolean;
}

function openUrlInSystemBrowser(url: string) {
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/.test(url)) return;
  try {
    if (process.platform === 'win32') {
      const child = spawn('cmd', ['/c', 'start', '', url], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.unref();
    } else if (process.platform === 'darwin') {
      const child = spawn('open', [url], { detached: true, stdio: 'ignore' });
      child.unref();
    } else {
      const child = spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
      child.unref();
    }
  } catch {
    // Non-fatal: user can open the printed URL manually
  }
}

function listenWithFallback(
  targetPort: number,
  host: string,
  autoPort: boolean,
  maxTries = 25
): Promise<{ server: http.Server; port: number }> {
  return new Promise((resolve, reject) => {
    let attempt = 0;
    const tryListen = (port: number) => {
      const srv = http.createServer(app);
      srv.timeout = 0;
      srv.requestTimeout = 300_000;
      srv.keepAliveTimeout = 65_000;
      srv.headersTimeout = 66_000;
      srv.once('error', (err: any) => {
        if (autoPort && (err?.code === 'EADDRINUSE' || err?.code === 'EACCES') && attempt < maxTries) {
          attempt++;
          tryListen(port + 1);
          return;
        }
        reject(err);
      });
      srv.once('listening', () => {
        const addr = srv.address();
        const boundPort = typeof addr === 'object' && addr ? addr.port : port;
        resolve({ server: srv, port: boundPort });
      });
      srv.listen(port, host);
    };
    tryListen(targetPort);
  });
}

let routesFinalized = false;

export async function startServer(options: StartServerOptions = {}) {
  const packaged = isPackagedExecutable();
  const isProd = process.env.NODE_ENV === 'production' || packaged;
  const preferredPort = options.port ?? (Number(process.env.PORT) || 3000);
  const host = options.host ?? process.env.HOST ?? (packaged ? '127.0.0.1' : '0.0.0.0');
  const autoPort = options.autoPort ?? (packaged || process.env.AUTO_PORT === '1');
  const shouldOpenBrowser =
    options.openBrowser ?? (!isElectronRuntime() && process.env.OPEN_BROWSER === '1');

  if (!routesFinalized) {
    routesFinalized = true;
    app.all('/api/*', (_req: Request, res: Response) => {
      res.status(404).json({
        success: false,
        error: '服务端未找到对应 API 路由，请刷新页面或重启本地服务后重试。',
      });
    });

    if (!isProd) {
      const viteModuleName = 'vite';
      const { createServer: createViteServer } = await import(viteModuleName);
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distDir = getDistDir();
      const indexHtmlPath = path.join(distDir, 'index.html');
      if (!fs.existsSync(indexHtmlPath)) {
        console.warn(`[Warning] Built frontend not found at ${indexHtmlPath}. Run "npm run build" first.`);
      }
      // Never cache index.html (otherwise Electron's persistent Chromium cache serves the old UI for 24h after upgrades/hot-updates)
      app.use(
        express.static(distDir, {
          index: false,
          maxAge: '1d',
          setHeaders: (res, filePath) => {
            if (filePath.endsWith('.html')) {
              res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
              res.setHeader('Pragma', 'no-cache');
              res.setHeader('Expires', '0');
            }
          },
        })
      );
      app.get('*', (_req: Request, res: Response) => {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        res.sendFile(indexHtmlPath, {
          cacheControl: false,
          etag: false,
          lastModified: false,
        });
      });
    }
  }

  const { server, port } = await listenWithFallback(preferredPort, host, autoPort);
  const displayHost = host === '0.0.0.0' ? 'localhost' : host;
  const url = `http://${displayHost}:${port}`;

  if (isPkgRuntime()) {
    console.log('');
    console.log('============================================================');
    console.log('  万物皆可故事 · 公众号全流程创作工作台 (绿色便携版)');
    console.log(`  访问地址: ${url}`);
    console.log(`  数据目录: ${getLocalDataDir()}`);
    console.log(`  配置文件: ${getEnvFilePath()}`);
    console.log('  提示: 请保持此窗口开启，关闭窗口即停止本地服务');
    console.log('============================================================');
    console.log('');
  } else {
    console.log(`Server listening on ${url}`);
  }

  startWeChatScheduler();

  if (shouldOpenBrowser) {
    setTimeout(() => openUrlInSystemBrowser(url), 450);
  }

  return { server, port, url };
}

if (!process.env.STORY_SERVER_NO_AUTOSTART) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exitCode = 1;
  });
}
