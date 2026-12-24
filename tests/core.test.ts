import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';

import fs from 'node:fs';
import JSZip from 'jszip';
import {
  parseMarkdownDocument,
  parsePlainTextDocument,
  parseHtmlDocument,
  parseDocxArrayBuffer,
  parsePastedContent,
} from '../src/utils/documentParser.js';
import {
  isPublishAuditStale,
  getFreshPublishAudit,
  buildAnchoredAutoAudit,
  syncPublishAuditAfterDraftChange,
  hashArticleContent,
} from '../src/utils/publishAuditSync.js';
import {
  TARGET_RATIO_235,
  TARGET_RATIO_1_1,
  buildDefaultCropRect,
  zoomCropRect,
  formatCropRect,
  parseCropRect,
  getCroppedImgStyle,
  resolveActiveCoverCrops,
  syncCropCenterToTarget,
  reconcileCropRectForRatio,
} from '../src/utils/coverCrop.js';
import {
  detectAiSmell,
  buildTargetedDeAiChecklist,
} from '../src/utils/aiSmellDetector.js';
import {
  createScheduledDraft,
  listScheduledDrafts,
  updateScheduledDraft,
  deleteScheduledDraft,
  processDueScheduledDrafts,
  runScheduledDraftNow,
} from '../server/services/wechatScheduler.js';
import {
  extractJsonFromText,
  normalizeApiBaseUrl,
  classifyDiscoveredModel,
  inferEffectiveProvider,
  assertSafeApiEndpointUrl,
  queryProviderBalance,
  resolveImageGenerationPlan,
  extractImageFromChatCompletion,
  extractImageFromGeminiResponse,
  extractImageFromAnyPayload,
  generateImageUnified,
  formatApiError,
} from '../server/services/llm.js';
import {
  DEFAULT_PRICING_CONFIG,
  calculateRecordCostCny,
  estimateRoughTokensFromText,
  recordAiUsage,
  updateUsagePricing,
  getUsageSummary,
  clearUsageRecords,
} from '../server/services/usageTracker.js';
import {
  upsertLocalEnvVars,
  readLocalEnvVar,
  maskSecretValue,
  sanitizeEnvValue,
} from '../server/services/envFile.js';
import {
  stripCredentialsFromGitUrl,
  buildGitAuthEnv,
  redactGitOutput,
} from '../server/services/gitSync.js';
import {
  mergeStoryListsServer,
  saveDataUrlToLocalDisk,
  sanitizeWritingPersona,
  normalizeLocalDbPayload,
} from '../server/services/localDb.js';
import {
  getModeGuidelines,
  formatPersonaPrompt,
  formatVoiceRegisterPrompt,
  UNIVERSAL_ANTI_AI_RULES,
  buildUserVoiceAnchoringPrompt,
} from '../server/prompts/styleModes.js';
import {
  parseMarkdownBlocks,
  generateWeChatInlineHtml,
  WECHAT_THEME_LIST,
  WECHAT_LAYOUT_FORMATS,
  WECHAT_IMAGE_FRAMES,
  WECHAT_STYLE_PRESETS,
  recommendThemeForStyleMode,
} from '../src/utils/wechatHtmlGenerator.js';
import {
  scanWeChatSensitiveWords,
  checkWeChatHardLimits,
} from '../src/utils/sensitiveWordScanner.js';
import { DEFAULT_PROJECT } from '../src/data/defaultData.js';
import {
  computeWeChatCropCoords,
  readImageDimensions,
  resolveSafeWeChatCropCoords,
  sanitizeWeChatHtml,
  assertSafeRemoteImageUrl,
  extractWhitelistIpFromError,
  saveWeChatCredentialsConfig,
  clearWeChatCredentialsConfig,
} from '../server/services/wechatApi.js';
import {
  getWritableRootDir,
  getLocalDataDir,
  getEnvFilePath,
  getDistDir,
} from '../server/services/runtimePaths.js';
import {
  parseBingNewsRss,
  sanitizeHttpUrl,
  assertSafeSearchEndpoint,
  resolveSearchProvider,
} from '../server/services/webSearch.js';
import {
  normalizeSemver,
  compareSemver,
  parseGitHubRepoSlug,
  assertSafeUpdateDownloadUrl,
  parseSha256Sums,
  classifyReleaseAsset,
  extractAndActivateHotBundle,
  saveUpdateRepoConfig,
  getConfiguredUpdateRepo,
} from '../server/services/appUpdater.js';
import {
  appFetch,
  isLoopbackHttpUrl,
  formatFetchErrorDetail,
  resetElectronFetchCacheForTest,
} from '../server/services/httpFetch.js';

test('extractJsonFromText parses plain, fenced, and embedded JSON', () => {
  assert.deepEqual(extractJsonFromText('{"ok": true}'), { ok: true });
  assert.deepEqual(extractJsonFromText('```json\n[{"id":"1"}]\n```'), [{ id: '1' }]);
  assert.deepEqual(extractJsonFromText('Here is result:\n{"a": 1, "b": 2}\nthanks'), { a: 1, b: 2 });
  assert.equal(extractJsonFromText('not json at all'), null);
});

test('parseMarkdownBlocks handles headings, code fences, tables, hr, and image slots', () => {
  const md = [
    '### 第一节',
    '',
    '普通段落。',
    '',
    '[插图1]',
    '',
    '| 列1 | 列2 |',
    '| --- | --- |',
    '| A | B |',
    '',
    '---',
    '',
    '```js',
    'const x = 1;',
    '```',
  ].join('\n');

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks.length, 6);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[1].type, 'paragraph');
  assert.equal(blocks[2].type, 'image_slot');
  assert.equal(blocks[2].slotIndex, 0);
  assert.equal(blocks[3].type, 'table');
  assert.equal(blocks[3].rows?.length, 2);
  assert.equal(blocks[4].type, 'hr');
  assert.equal(blocks[5].type, 'code');
});

test('generateWeChatInlineHtml converts links to footnotes and respects theme accents', () => {
  const project = {
    ...DEFAULT_PROJECT,
    layoutSettings: {
      ...DEFAULT_PROJECT.layoutSettings,
      theme: 'literary-clean' as const,
    },
    storyDraft: {
      ...DEFAULT_PROJECT.storyDraft,
      content: '查看 [官方文档](https://example.com/doc) 与 **加粗**、*斜体*、~~删除线~~。\n\n[插图1]',
    },
  };

  const html = generateWeChatInlineHtml(project);
  assert.ok(html.includes('#0F766E'), 'should apply literary-clean accent color');
  assert.ok(html.includes('参考链接（公众号外链转脚注）'), 'should render footnote section');
  assert.ok(html.includes('https://example.com/doc'), 'should include footnote URL');
  assert.ok(html.includes('<del'), 'should render strikethrough');
  assert.ok(html.includes('<em'), 'should render italic');
  assert.ok(html.includes('illustration_desk_1796288672953.jpg'), 'should place [插图1]');
});

test('scanWeChatSensitiveWords and checkWeChatHardLimits detect risks accurately', () => {
  const hits = scanWeChatSensitiveWords('这是全网第一的稳赚不赔理财神器，不转不是中国人！稳赚不赔！');
  assert.ok(hits.some((h) => h.word === '全网第一' && h.category === '广告法极限词'));
  assert.ok(hits.some((h) => h.word === '稳赚不赔' && h.count === 2));
  assert.ok(hits.some((h) => h.word === '不转不是中国人'));

  const limitsOk64 = checkWeChatHardLimits({
    title: 'a'.repeat(64),
    author: '老陈',
    digest: '短摘要',
    content: '正文内容',
  });
  assert.equal(limitsOk64.titleOk, true);
  assert.equal(limitsOk64.authorOk, true);
  assert.equal(limitsOk64.digestOk, true);
  assert.equal(limitsOk64.contentOk, true);

  const limitsOver64 = checkWeChatHardLimits({
    title: 'a'.repeat(65),
    author: '老陈',
    digest: '短摘要',
    content: '正文内容',
  });
  assert.equal(limitsOver64.titleOk, false);
});

test('mergeStoryListsServer keeps newer timestamp and sorts descending', () => {
  const merged = mergeStoryListsServer(
    [{ id: 'p1', title: 'old', updatedAtMs: 100 }],
    [
      { id: 'p1', title: 'new', updatedAtMs: 200 },
      { id: 'p2', title: 'second', updatedAtMs: 300 },
    ]
  );
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'p2');
  assert.equal(merged[1].title, 'new');
});

test('beginner style modes and persona prompt formatting work properly', () => {
  const life = getModeGuidelines('life_essay');
  const guide = getModeGuidelines('practical_guide');
  assert.ok(life.label.includes('生活感悟'));
  assert.ok(guide.label.includes('干货清单'));

  const personaStr = formatPersonaPrompt({
    identity: '普通上班族',
    audience: '职场新人',
    tone: '平实真诚',
    enabled: true,
  });
  assert.ok(personaStr.includes('普通上班族'));
  assert.equal(formatPersonaPrompt({ identity: '测试', enabled: false }), '');

  // Anti-AI rules & user voice anchoring
  assert.ok(UNIVERSAL_ANTI_AI_RULES.includes('不是……而是……'));
  assert.ok(UNIVERSAL_ANTI_AI_RULES.includes('城市的褶皱'));
  assert.equal(buildUserVoiceAnchoringPrompt('太短了'), '');

  const shortHint = buildUserVoiceAnchoringPrompt('周末去老家菜市场买了两斤排骨，顺便和摊主聊了半小时行情。');
  assert.ok(shortHint.includes('作者提供的原始主题素材'));
  assert.ok(!shortHint.includes('原声保真锚点'));

  const longDraft =
    '前天晚上加班到十点半，路过楼下那家开了七年的炒饭摊，老板居然提前收摊了。我问他怎么今天这么早，他一边把煤气罐往三轮车上搬，一边说儿子明天高考模考，得回家给炖锅排骨汤。那一瞬间我突然想到自己包里还揣着没改完的周报，站在路灯底下吹了五分钟冷风，居然一点都不想回工位了。';
  const anchored = buildUserVoiceAnchoringPrompt(longDraft);
  assert.ok(anchored.includes('原声保真锚点'));
  assert.ok(anchored.includes('开了七年的炒饭摊'));
});

test('WeChat Draft Box helpers compute valid crops, sanitize HTML, block private URLs, and parse 40164 IP', () => {
  const cropCenter = computeWeChatCropCoords('16:9', 'center');
  assert.match(cropCenter.pic_crop_235_1, /^0_0\.\d+_1_0\.\d+$/);
  assert.match(cropCenter.pic_crop_1_1, /^0\.\d+_0_0\.\d+_1$/);

  const cropTop = computeWeChatCropCoords('16:9', 'top');
  assert.ok(cropTop.pic_crop_235_1.startsWith('0_0_1_'));

  const cropNative = computeWeChatCropCoords('2.35:1', 'center');
  assert.equal(cropNative.pic_crop_235_1, '0_0_1_1');

  const cleaned = sanitizeWeChatHtml(
    '<p onclick="alert(1)">Hello</p><script>evil()</script><iframe src="x"></iframe><svg onload="evil()"></svg><object data="x"></object><a href="javascript:void(0)">x</a><a href="vbscript:msgbox(1)">y</a><a href="data:text/html:base64">z</a>'
  );
  assert.ok(!cleaned.includes('<script'));
  assert.ok(!cleaned.includes('<iframe'));
  assert.ok(!cleaned.includes('<svg'));
  assert.ok(!cleaned.includes('<object'));
  assert.ok(!cleaned.includes('onclick='));
  assert.ok(!cleaned.includes('javascript:'));
  assert.ok(!cleaned.includes('vbscript:'));
  assert.ok(!cleaned.includes('data:text/html'));

  assert.equal(
    assertSafeRemoteImageUrl('https://cdn.example.com/photo.jpg'),
    'https://cdn.example.com/photo.jpg'
  );
  assert.throws(() => assertSafeRemoteImageUrl('http://127.0.0.1:8080/a.png'));
  assert.throws(() => assertSafeRemoteImageUrl('http://169.254.169.254/latest/meta-data/'));
  assert.throws(() => assertSafeRemoteImageUrl('http://192.168.1.5/img.jpg'));
  assert.throws(() => assertSafeRemoteImageUrl('file:///etc/passwd'));

  assert.equal(
    extractWhitelistIpFromError('invalid ip 203.0.113.42 ipv6 ::ffff:203.0.113.42, not in whitelist'),
    '203.0.113.42'
  );
  assert.equal(extractWhitelistIpFromError('ok'), null);
});

test('generateWeChatInlineHtml with forWeChatApi omits duplicate in-body H1 title', () => {
  const withHeader = generateWeChatInlineHtml(DEFAULT_PROJECT);
  const forApi = generateWeChatInlineHtml(DEFAULT_PROJECT, { forWeChatApi: true });
  assert.ok(withHeader.includes('<h1 '), 'default preview should include H1 title');
  assert.ok(!forApi.includes('<h1 '), 'forWeChatApi should omit duplicate H1 title');
});

test('all 12 WeChat themes and new divider styles render valid inline HTML', () => {
  assert.equal(WECHAT_THEME_LIST.length, 12);
  for (const theme of WECHAT_THEME_LIST) {
    const html = generateWeChatInlineHtml({
      ...DEFAULT_PROJECT,
      layoutSettings: {
        ...DEFAULT_PROJECT.layoutSettings,
        theme: theme.id,
        dividerStyle: 'dots',
      },
      storyDraft: {
        ...DEFAULT_PROJECT.storyDraft,
        content: '### 小节标题\n\n> 一句引用金句\n\n普通正文段落。\n\n---\n\n第二段正文。',
      },
    });
    assert.ok(html.includes(theme.primaryAccent), `theme ${theme.id} should include accent ${theme.primaryAccent}`);
    assert.ok(html.includes('· · ·'), `theme ${theme.id} should render dots divider`);
  }
  assert.equal(recommendThemeForStyleMode('ai_tutorial'), 'tech-slate');
  assert.equal(recommendThemeForStyleMode('finance'), 'finance-navy');
  assert.equal(recommendThemeForStyleMode('xianxia'), 'cinnabar-ink');
});

test('all 9 structural layout formats, 4 image frames, and 9 presets produce distinct structural HTML', () => {
  assert.equal(WECHAT_LAYOUT_FORMATS.length, 9);
  assert.equal(WECHAT_IMAGE_FRAMES.length, 4);
  assert.equal(WECHAT_STYLE_PRESETS.length, 9);

  const sampleMd = [
    '### 核心章节',
    '',
    '> 关键金句段落',
    '',
    '- 要点一',
    '- 要点二',
    '',
    '[插图1]',
    '',
    '```ts',
    'const ok = true;',
    '```',
  ].join('\n');

  const cardHtml = generateWeChatInlineHtml({
    ...DEFAULT_PROJECT,
    layoutSettings: {
      ...DEFAULT_PROJECT.layoutSettings,
      layoutFormat: 'card-digest',
      imageFrame: 'soft-shadow',
      autoNumberHeadings: true,
      showHeaderMeta: true,
    },
    storyDraft: { ...DEFAULT_PROJECT.storyDraft, content: sampleMd },
  });
  assert.ok(cardHtml.includes('✦ 核心要点'), 'card-digest should render callout card label');
  assert.ok(cardHtml.includes('✓'), 'card-digest should render checklist check badge');
  assert.ok(cardHtml.includes('阅读导览'), 'card-digest should render reading guide meta card');

  const techHtml = generateWeChatInlineHtml({
    ...DEFAULT_PROJECT,
    layoutSettings: {
      ...DEFAULT_PROJECT.layoutSettings,
      layoutFormat: 'tech-doc',
      imageFrame: 'magazine-border',
      autoNumberHeadings: true,
      showHeaderMeta: true,
    },
    storyDraft: { ...DEFAULT_PROJECT.storyDraft, content: sampleMd },
  });
  assert.ok(techHtml.includes('NOTE // 提示'), 'tech-doc should render engineering NOTE box');
  assert.ok(techHtml.includes('#FF5F56'), 'tech-doc should render macOS 3-dot code window');
  assert.ok(techHtml.includes('## 01'), 'tech-doc should render numbered ## heading');
  assert.ok(techHtml.includes('图 01'), 'magazine-border frame should render numbered figure caption');

  const journalHtml = generateWeChatInlineHtml({
    ...DEFAULT_PROJECT,
    layoutSettings: {
      ...DEFAULT_PROJECT.layoutSettings,
      layoutFormat: 'minimal-journal',
      imageFrame: 'polaroid',
      autoNumberHeadings: false,
      showHeaderMeta: true,
    },
    storyDraft: { ...DEFAULT_PROJECT.storyDraft, content: sampleMd },
  });
  assert.ok(journalHtml.includes('✦ 核心章节 ✦'), 'minimal-journal should render centered star heading');
  assert.ok(journalHtml.includes('border: 1px dashed'), 'minimal-journal should render dashed sticky note quote');

  const newspaperHtml = generateWeChatInlineHtml({
    ...DEFAULT_PROJECT,
    layoutSettings: {
      ...DEFAULT_PROJECT.layoutSettings,
      layoutFormat: 'newspaper-column',
      autoNumberHeadings: true,
      showHeaderMeta: true,
    },
    storyDraft: { ...DEFAULT_PROJECT.storyDraft, content: sampleMd },
  });
  assert.ok(newspaperHtml.includes('01 · 核心章节'), 'newspaper-column should render numbered inverted heading');
  assert.ok(newspaperHtml.includes('文 / '), 'newspaper-column should render newspaper byline masthead');
  const newspaperApiHtml = generateWeChatInlineHtml(
    {
      ...DEFAULT_PROJECT,
      layoutSettings: {
        ...DEFAULT_PROJECT.layoutSettings,
        layoutFormat: 'newspaper-column',
        autoNumberHeadings: true,
        showHeaderMeta: true,
      },
      storyDraft: { ...DEFAULT_PROJECT.storyDraft, content: sampleMd },
    },
    { forWeChatApi: true }
  );
  assert.ok(newspaperApiHtml.includes('· 专栏'), 'newspaper-column forWeChatApi should render column meta bar');

  // Doocs formats, standard Markdown images, GFM callouts, ==highlight==, task lists, custom color & Mac code blocks
  const doocsMd = [
    '## 第一章 Doocs 排版',
    '',
    '### 小节要点',
    '',
    '支持 ==荧光高亮==、- 任务清单与本地上传图片。',
    '',
    '- [x] 已完成排版',
    '- [ ] 待推送草稿箱',
    '',
    '> [!TIP]',
    '> 这是一条 Doocs 风格的绿色小贴士提示框。',
    '',
    '![本地实拍配图](/local-images/demo-photo.png)',
    '',
    '```python',
    'print("hello wechat")',
    '```',
  ].join('\n');

  const doocsBlocks = parseMarkdownBlocks(doocsMd);
  assert.ok(doocsBlocks.some((b) => b.type === 'image' && b.url === '/local-images/demo-photo.png'));
  assert.ok(doocsBlocks.some((b) => b.type === 'callout' && b.calloutType === 'TIP'));
  assert.ok(doocsBlocks.some((b) => b.type === 'code' && b.lang === 'python'));

  const doocsHtml = generateWeChatInlineHtml({
    ...DEFAULT_PROJECT,
    layoutSettings: {
      ...DEFAULT_PROJECT.layoutSettings,
      theme: 'doocs-classic-blue',
      layoutFormat: 'doocs-classic',
      customPrimaryColor: '#FA541C',
      macCodeBlock: true,
      fontSize: '14px',
      justify: false,
      citeLinks: false,
      showImageCaption: true,
    },
    storyDraft: { ...DEFAULT_PROJECT.storyDraft, content: doocsMd },
  });
  assert.ok(doocsHtml.includes('#FA541C'), 'should apply custom primary accent color');
  assert.ok(doocsHtml.includes('<mark '), 'should render ==highlight==');
  assert.ok(doocsHtml.includes('☑'), 'should render checked task item');
  assert.ok(doocsHtml.includes('小贴士'), 'should render GFM TIP callout box');
  assert.ok(doocsHtml.includes('/local-images/demo-photo.png'), 'should render standard Markdown image');
  assert.ok(doocsHtml.includes('本地实拍配图'), 'should render image caption');
  assert.ok(doocsHtml.includes('PYTHON'), 'should show code fence language in Mac code header');
  assert.ok(doocsHtml.includes('text-align: left'), 'should honor justify: false');
});

test('runtimePaths honors APP_DATA_ROOT and APP_DIST_DIR overrides for packaged exe builds', () => {
  const prevDataRoot = process.env.APP_DATA_ROOT;
  const prevDistDir = process.env.APP_DIST_DIR;
  try {
    const fakeRoot = path.resolve(os.tmpdir(), 'story-portable-test');
    const fakeDist = path.resolve(os.tmpdir(), 'story-bundle-dist');
    process.env.APP_DATA_ROOT = fakeRoot;
    process.env.APP_DIST_DIR = fakeDist;
    assert.equal(getWritableRootDir(), fakeRoot);
    assert.equal(getLocalDataDir(), path.join(fakeRoot, '.local-data'));
    assert.equal(getEnvFilePath(), path.join(fakeRoot, '.env'));
    assert.equal(getDistDir(), fakeDist);
  } finally {
    if (prevDataRoot === undefined) delete process.env.APP_DATA_ROOT;
    else process.env.APP_DATA_ROOT = prevDataRoot;
    if (prevDistDir === undefined) delete process.env.APP_DIST_DIR;
    else process.env.APP_DIST_DIR = prevDistDir;
  }
});

test('webSearch parses Bing RSS, sanitizes URLs, blocks unsafe search endpoints, and resolves providers', () => {
  const sampleRss = `
    <rss><channel>
      <item>
        <title><![CDATA[AI 工作流新进展 &amp; 实测]]></title>
        <link>https://www.bing.com/news/apiclick.aspx?url=https%3A%2F%2Fnews.example.com%2Farticle-1</link>
        <description><![CDATA[<p>详细摘要内容</p>]]></description>
        <News:Source>示例科技报</News:Source>
      </item>
    </channel></rss>
  `;
  const parsed = parseBingNewsRss(sampleRss, 5);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].title, 'AI 工作流新进展 & 实测');
  assert.equal(parsed[0].url, 'https://news.example.com/article-1');
  assert.equal(parsed[0].snippet, '详细摘要内容');
  assert.equal(parsed[0].source, '示例科技报');

  assert.equal(sanitizeHttpUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeHttpUrl('https://bochaai.com/search'), 'https://bochaai.com/search');

  assert.equal(assertSafeSearchEndpoint('https://searx.example.com/'), 'https://searx.example.com');
  assert.throws(() => assertSafeSearchEndpoint('http://169.254.169.254/latest/meta-data/'));
  assert.throws(() => assertSafeSearchEndpoint('http://127.0.0.1:8888'));
  assert.throws(() => assertSafeSearchEndpoint('file:///etc/passwd'));

  assert.equal(resolveSearchProvider({ searchProvider: 'bocha' }), 'bocha');
  assert.equal(resolveSearchProvider({ searchProvider: 'tavily' }), 'tavily');
  assert.equal(resolveSearchProvider({ searchProvider: 'searxng' }), 'searxng');
  assert.equal(resolveSearchProvider({ searchProvider: 'none' }), 'none');
});

test('universal API helpers normalize URLs, classify discovered models, infer providers, and guard unsafe endpoints', () => {
  assert.equal(normalizeApiBaseUrl('https://api.deepseek.com/v1/chat/completions/'), 'https://api.deepseek.com/v1');
  assert.equal(normalizeApiBaseUrl('https://api.openai.com/v1/models'), 'https://api.openai.com/v1');
  assert.equal(normalizeApiBaseUrl('https://api.siliconflow.cn/v1/images/generations'), 'https://api.siliconflow.cn/v1');

  assert.equal(classifyDiscoveredModel('deepseek-chat'), 'text');
  assert.equal(classifyDiscoveredModel('Kwai-Kolors/Kolors'), 'image');
  assert.equal(classifyDiscoveredModel('dall-e-3'), 'image');
  assert.equal(classifyDiscoveredModel('text-embedding-3-small'), 'other');
  assert.equal(classifyDiscoveredModel('whisper-1'), 'other');

  assert.equal(
    inferEffectiveProvider({ baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai' }),
    'universal'
  );
  assert.equal(
    inferEffectiveProvider({ baseUrl: 'https://generativelanguage.googleapis.com' }),
    'gemini'
  );
  assert.equal(inferEffectiveProvider({ baseUrl: 'https://api.deepseek.com/v1' }), 'universal');

  assert.doesNotThrow(() => assertSafeApiEndpointUrl('https://api.deepseek.com/v1'));
  assert.doesNotThrow(() => assertSafeApiEndpointUrl('http://localhost:11434/v1'));
  assert.throws(() => assertSafeApiEndpointUrl('http://169.254.169.254/latest/meta-data'));
  assert.throws(() => assertSafeApiEndpointUrl('http://127.0.0.1:22'));
  assert.throws(() => assertSafeApiEndpointUrl('http://192.168.1.10/v1'));
});

test('local .env helper safely upserts, reads, clears, and masks temporary tokens without corrupting comments', async () => {
  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'story-env-test-'));
  const tmpEnv = path.join(tmpDir, '.env');
  const prevTok = process.env.GIT_SYNC_TOKEN;
  try {
    await fs.promises.writeFile(tmpEnv, '# Keep this comment\nPORT=3000\n', 'utf-8');
    await upsertLocalEnvVars({ GIT_SYNC_TOKEN: 'ghp_TestToken1234567890\r\nEVIL=1' }, tmpEnv);

    const raw = await fs.promises.readFile(tmpEnv, 'utf-8');
    assert.ok(raw.includes('# Keep this comment'), 'comments must be preserved');
    assert.ok(raw.includes('PORT=3000'), 'existing vars must be preserved');
    assert.ok(!raw.includes('\nEVIL=1'), 'newlines must be stripped to prevent env injection');

    const loaded = readLocalEnvVar('GIT_SYNC_TOKEN', tmpEnv);
    assert.equal(loaded, 'ghp_TestToken1234567890EVIL=1');
    assert.equal(maskSecretValue('ghp_1234567890abcd'), 'ghp_••••••abcd');
    assert.equal(sanitizeEnvValue('  abc\ndef  '), 'abcdef');

    await upsertLocalEnvVars({ GIT_SYNC_TOKEN: null }, tmpEnv);
    assert.equal(readLocalEnvVar('GIT_SYNC_TOKEN', tmpEnv), '');
  } finally {
    if (prevTok === undefined) delete process.env.GIT_SYNC_TOKEN;
    else process.env.GIT_SYNC_TOKEN = prevTok;
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Git temporary token auth strips URL credentials, scopes extraheader to origin, and redacts secrets from logs', () => {
  assert.equal(
    stripCredentialsFromGitUrl('https://user:ghp_secret123@github.com/owner/repo.git'),
    'https://github.com/owner/repo.git'
  );
  assert.equal(
    stripCredentialsFromGitUrl('git@github.com:owner/repo.git'),
    'git@github.com:owner/repo.git'
  );

  const { envPatch, secretsToRedact } = buildGitAuthEnv({
    remoteUrl: 'https://github.com/owner/repo.git',
    token: 'ghp_SuperSecretToken999',
  });
  assert.equal(envPatch.GIT_CONFIG_COUNT, '2');
  assert.equal(envPatch.GIT_CONFIG_KEY_0, 'credential.helper');
  assert.equal(envPatch.GIT_CONFIG_KEY_1, 'http.https://github.com/.extraheader');
  assert.ok(envPatch.GIT_CONFIG_VALUE_1.startsWith('AUTHORIZATION: basic '));
  assert.ok(secretsToRedact.includes('ghp_SuperSecretToken999'));

  const redacted = redactGitOutput(
    'fatal: auth failed for https://u:ghp_SuperSecretToken999@github.com/a/b with token ghp_SuperSecretToken999',
    secretsToRedact
  );
  assert.ok(!redacted.includes('ghp_SuperSecretToken999'));
  assert.ok(redacted.includes('***'));
});

test('usageTracker computes exact/model/image/free costs, persists records, recalculates pricing, and clears cleanly', async () => {
  // 1. Official reportedCostUsd takes priority over rule estimate
  const exactCost = calculateRecordCostCny(
    {
      kind: 'text',
      provider: 'OpenRouter',
      model: 'openai/gpt-4o',
      promptTokens: 1000,
      completionTokens: 500,
      imageCount: 0,
      reportedCostUsd: 0.01,
    },
    DEFAULT_PRICING_CONFIG
  );
  assert.equal(exactCost, 0.0725);

  // 2. Local Ollama is always free
  const ollamaCost = calculateRecordCostCny(
    {
      kind: 'text',
      provider: '本地 Ollama',
      model: 'qwen2.5:14b',
      promptTokens: 50000,
      completionTokens: 10000,
      imageCount: 0,
    },
    DEFAULT_PRICING_CONFIG
  );
  assert.equal(ollamaCost, 0);

  // 3. Model-specific pricing (deepseek-chat: 2 CNY/1M in, 8 CNY/1M out)
  const deepseekCost = calculateRecordCostCny(
    {
      kind: 'text',
      provider: 'DeepSeek',
      model: 'deepseek-chat',
      promptTokens: 500_000,
      completionTokens: 250_000,
      imageCount: 0,
    },
    DEFAULT_PRICING_CONFIG
  );
  assert.equal(deepseekCost, 3);

  // 4. Image model pricing (Kolors: 0.05 CNY/img)
  const imgCost = calculateRecordCostCny(
    {
      kind: 'image',
      provider: '硅基流动 SiliconFlow',
      model: 'Kwai-Kolors/Kolors',
      promptTokens: 0,
      completionTokens: 0,
      imageCount: 2,
    },
    DEFAULT_PRICING_CONFIG
  );
  assert.equal(imgCost, 0.1);

  assert.ok(estimateRoughTokensFromText('这是一段用于测试的中文公众号文章段落') > 10);

  // 5. Persisted store lifecycle in isolated temp path
  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'story-usage-test-'));
  const tmpUsageFile = path.join(tmpDir, 'ai-usage-log.json');
  try {
    await recordAiUsage(
      {
        action: 'write-story',
        actionLabel: '正文生成',
        kind: 'text',
        provider: 'DeepSeek',
        model: 'deepseek-chat',
        promptTokens: 100_000,
        completionTokens: 50_000,
        usageSource: 'api',
      },
      tmpUsageFile
    );
    await recordAiUsage(
      {
        action: 'generate-image-ai',
        actionLabel: 'AI 插图生成',
        kind: 'image',
        provider: '硅基流动 SiliconFlow',
        model: 'Kwai-Kolors/Kolors',
        imageCount: 1,
        usageSource: 'api',
      },
      tmpUsageFile
    );

    const summary = await getUsageSummary(tmpUsageFile);
    assert.equal(summary.today.calls, 2);
    assert.equal(summary.today.apiVerifiedCalls, 2);
    assert.equal(summary.today.totalTokens, 150_000);
    assert.equal(summary.today.imageCount, 1);
    assert.equal(summary.byModel.length, 2);
    // 0.1M * 2 + 0.05M * 8 = 0.6 CNY + 0.05 CNY = 0.65 CNY
    assert.equal(summary.today.estimatedCostCny, 0.65);

    // Updating pricing retroactively recalculates existing records
    await updateUsagePricing(
      {
        modelRules: [
          { pattern: 'deepseek', label: 'DeepSeek Custom', inputPer1MCny: 10, outputPer1MCny: 20, perImageCny: 0 },
          { pattern: 'kolors', label: 'Kolors Custom', inputPer1MCny: 0, outputPer1MCny: 0, perImageCny: 0.2 },
        ],
      },
      tmpUsageFile
    );
    const updated = await getUsageSummary(tmpUsageFile);
    // 0.1M * 10 + 0.05M * 20 = 2.0 + 0.2 = 2.2 CNY
    assert.equal(updated.today.estimatedCostCny, 2.2);

    await clearUsageRecords(tmpUsageFile);
    const cleared = await getUsageSummary(tmpUsageFile);
    assert.equal(cleared.allTime.calls, 0);
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  }
});

test('queryProviderBalance honestly reports unsupported providers without making network calls', async () => {
  const res = await queryProviderBalance({
    provider: 'universal',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: 'sk-test-placeholder',
  });
  assert.equal(res.supported, false);
  assert.equal(res.providerHint, 'OpenAI');
  assert.ok(res.message.includes('未开放'));
});

test('resolveImageGenerationPlan guards text-only providers, routes Gemini OpenAI-compat natively, and adds /v1 fallback', () => {
  // DeepSeek without imageEndpoint and without server GEMINI_API_KEY -> unsupported_text_only
  const dsPlan = resolveImageGenerationPlan(
    { provider: 'universal', baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk-ds', imageModel: 'dall-e-3' },
    {}
  );
  assert.equal(dsPlan.mode, 'unsupported_text_only');
  if (dsPlan.mode === 'unsupported_text_only') {
    assert.equal(dsPlan.providerName, 'DeepSeek');
  }

  // DeepSeek without imageEndpoint when server has GEMINI_API_KEY -> auto-routes to native Gemini image model
  const dsWithGeminiFallback = resolveImageGenerationPlan(
    { provider: 'universal', baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk-ds', imageModel: 'dall-e-3' },
    { GEMINI_API_KEY: 'AIzaTestServerKey' }
  );
  assert.equal(dsWithGeminiFallback.mode, 'gemini');
  if (dsWithGeminiFallback.mode === 'gemini') {
    assert.equal(dsWithGeminiFallback.apiKey, 'AIzaTestServerKey');
    assert.ok(dsWithGeminiFallback.model.startsWith('gemini'));
  }

  // Gemini OpenAI-compat Base URL routes to native Gemini image generation
  const geminiCompat = resolveImageGenerationPlan(
    {
      provider: 'universal',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
      apiKey: 'AIzaUserKey',
      imageModel: 'dall-e-3',
    },
    {}
  );
  assert.equal(geminiCompat.mode, 'gemini');
  if (geminiCompat.mode === 'gemini') {
    assert.equal(geminiCompat.apiKey, 'AIzaUserKey');
    assert.ok(geminiCompat.model.startsWith('gemini'));
  }

  // Custom imageEndpoint without /v1 prioritizes /v1/images/generations first (avoids relay SPA HTML)
  const customImg = resolveImageGenerationPlan(
    {
      provider: 'universal',
      baseUrl: 'https://api.deepseek.com/v1',
      imageEndpoint: 'https://relay.example.com',
      imageApiKey: 'sk-relay',
      imageModel: 'gpt-4o-image',
    },
    {}
  );
  assert.equal(customImg.mode, 'openai_compat');
  if (customImg.mode === 'openai_compat') {
    assert.deepEqual(customImg.candidateEndpoints, [
      'https://relay.example.com/v1/images/generations',
      'https://relay.example.com/images/generations',
    ]);
    assert.deepEqual(customImg.chatEndpoints, [
      'https://relay.example.com/v1/chat/completions',
      'https://relay.example.com/chat/completions',
    ]);
    assert.equal(customImg.preferChatFirst, true);
  }

  // Third-party relay with Gemini image model also builds Gemini HTTP fallback endpoint
  const relayGemini = resolveImageGenerationPlan(
    {
      provider: 'universal',
      baseUrl: 'https://relay.example.com/v1',
      apiKey: 'sk-relay',
      imageModel: 'gemini-2.5-flash-image-preview',
    },
    {}
  );
  assert.equal(relayGemini.mode, 'openai_compat');
  if (relayGemini.mode === 'openai_compat') {
    assert.equal(relayGemini.preferChatFirst, true);
    assert.equal(
      relayGemini.geminiHttpEndpoint,
      'https://relay.example.com/v1beta/models/gemini-2.5-flash-image-preview:generateContent'
    );
  }

  // Chat completion image extraction supports markdown URLs, data URIs, message.images, and rejects javascript:
  assert.equal(
    extractImageFromChatCompletion({
      choices: [{ message: { content: '已生成图片：\n![cover](https://cdn.relay.example.com/out/1.png)' } }],
    }),
    'https://cdn.relay.example.com/out/1.png'
  );
  assert.equal(
    extractImageFromChatCompletion({
      choices: [{ message: { images: [{ image_url: { url: 'https://cdn.relay.example.com/2.webp' } }] } }],
    }),
    'https://cdn.relay.example.com/2.webp'
  );
  assert.equal(
    extractImageFromChatCompletion({
      choices: [{ message: { content: '![bad](javascript:alert(1))' } }],
    }),
    null
  );
  assert.equal(
    extractImageFromGeminiResponse({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'AAAA' } }] } }],
    }),
    'data:image/png;base64,AAAA'
  );

  // formatApiError preserves rich diagnostic text instead of replacing it with generic 404
  const formatted = formatApiError(
    new Error('开放生图接口错误 (404): 当前地址（DeepSeek）未提供 /images/generations 生图接口')
  );
  assert.equal(formatted.status, 404);
  assert.ok(formatted.message.includes('未提供 /images/generations'));

  const userAbortErr = Object.assign(new Error('生图已手动停止'), { code: 'USER_ABORTED' });
  const formattedAbort = formatApiError(userAbortErr);
  assert.equal(formattedAbort.status, 499);
  assert.ok(formattedAbort.message.includes('已手动停止'));

  const formattedTimeout = formatApiError(new Error('Gemini 生图请求超时（75 秒未返回）'));
  assert.equal(formattedTimeout.status, 504);
  assert.ok(formattedTimeout.message.includes('75 秒未返回'));
});

test('extractImageFromAnyPayload parses relay b64_json with data prefix, string arrays, DashScope, HTML img, and SSE streams', () => {
  const samplePngB64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

  // Relay puts full data:image/png;base64,... inside b64_json -> must NOT double-prefix!
  const dupPrefix = extractImageFromAnyPayload({
    data: [{ b64_json: `data:image/png;base64,${samplePngB64}` }],
  });
  assert.equal(dupPrefix, `data:image/png;base64,${samplePngB64}`);

  // Raw base64 inside b64_json auto-detects PNG header
  const rawB64 = extractImageFromAnyPayload({
    data: [{ b64_json: samplePngB64 }],
  });
  assert.equal(rawB64, `data:image/png;base64,${samplePngB64}`);

  // SiliconFlow / Flux string array `images: ["https://..."]`
  assert.equal(
    extractImageFromAnyPayload({ images: ['https://cdn.example.com/flux-out.webp'] }),
    'https://cdn.example.com/flux-out.webp'
  );

  // DashScope output.results
  assert.equal(
    extractImageFromAnyPayload({ output: { results: [{ url: 'https://dashscope.oss.example.com/1.png' }] } }),
    'https://dashscope.oss.example.com/1.png'
  );

  // Relay returns SSE stream frames even when stream:false was sent
  const sseBody = [
    'data: {"choices":[{"delta":{"content":"正在出图..."}}]}',
    'data: {"choices":[{"delta":{"content":"![result](https://cdn.relay.example.com/gen/pic.png)"}}]}',
    'data: [DONE]',
  ].join('\n\n');
  assert.equal(extractImageFromAnyPayload(null, sseBody), 'https://cdn.relay.example.com/gen/pic.png');

  // HTML <img src="..."> inside chat reply
  assert.equal(
    extractImageFromAnyPayload({
      choices: [{ message: { content: '<p>生成结果：<img src="https://img.relay.example.com/a.jpg" /></p>' } }],
    }),
    'https://img.relay.example.com/a.jpg'
  );
});

test('generateImageUnified stops immediately when AbortSignal is already aborted', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    () =>
      generateImageUnified({
        promptEn: 'a quiet bookstore',
        apiConfig: {
          provider: 'universal',
          baseUrl: 'https://relay.example.com/v1',
          apiKey: 'sk-test',
          imageModel: 'dall-e-3',
        },
        signal: controller.signal,
      }),
    (err: any) => err?.code === 'USER_ABORTED' && String(err?.message).includes('已手动停止')
  );
});

test('documentParser imports Markdown, TXT, HTML (with XSS stripping), Paste, and real .docx ZIP with embedded image', async () => {
  // 1. Markdown with YAML frontmatter + H2 heading
  const md = parseMarkdownDocument(
    '---\ntitle: 深夜面馆的账本\nauthor: 拾光\ndigest: 一碗面背后的城市微光\n---\n\n# 深夜面馆的账本\n\n## 第一幕\n\n凌晨两点，**热汤**还在冒泡。',
    'story.md'
  );
  assert.equal(md.title, '深夜面馆的账本');
  assert.equal(md.author, '拾光');
  assert.equal(md.digest, '一碗面背后的城市微光');
  assert.ok(md.content.includes('### 第一幕'));
  assert.ok(!md.content.startsWith('# 深夜面馆的账本'));
  assert.ok(md.wordCount > 10);

  // 2. Plain TXT smart title + paragraph normalization
  const txt = parsePlainTextDocument('普通人如何用周末写专栏\n第一段内容写得非常实在。\n第二段继续展开真实案例。', 'draft.txt');
  assert.equal(txt.title, '普通人如何用周末写专栏');
  assert.ok(txt.content.includes('第一段内容写得非常实在。\n\n第二段继续展开真实案例。'));

  // 3. HTML sanitization & semantic Markdown conversion + embedded image extraction
  const tinyPngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const htmlDoc = parseHtmlDocument(
    `<html><head><title>网页标题</title><script>alert("xss")</script></head><body>
      <h1>真正的文章标题</h1>
      <h2>核心观点</h2>
      <p>这是一句<strong>重要金句</strong>，链接：<a href="javascript:alert(1)">坏链接</a></p>
      <blockquote>引用段落</blockquote>
      <img src="data:image/png;base64,${tinyPngBase64}" />
      <iframe src="https://evil.example.com"></iframe>
    </body></html>`,
    'article.html'
  );
  assert.equal(htmlDoc.title, '真正的文章标题');
  assert.ok(!htmlDoc.content.includes('alert('));
  assert.ok(!htmlDoc.content.includes('<iframe'));
  assert.ok(!htmlDoc.content.includes('javascript:'));
  assert.ok(htmlDoc.content.includes('### 核心观点'));
  assert.ok(htmlDoc.content.includes('**重要金句**'));
  assert.ok(htmlDoc.content.includes('> 引用段落'));
  assert.ok(htmlDoc.content.includes('[插图1]'));
  assert.equal(htmlDoc.extractedImages.length, 1);

  // 4. Real .docx ZIP archive built in memory with JSZip
  const zip = new JSZip();
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
     <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
       <w:body>
         <w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>Word 导入测试文章</w:t></w:r></w:p>
         <w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>实操步骤</w:t></w:r></w:p>
         <w:p><w:r><w:t>正文支持</w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>加粗重点</w:t></w:r><w:r><w:t>自动保留。</w:t></w:r></w:p>
         <w:p><w:pPr><w:numPr><w:ilvl w:val="0"/></w:numPr></w:pPr><w:r><w:t>列表项一</w:t></w:r></w:p>
         <w:p><w:r><w:drawing><a:blip xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" r:embed="rId5"/></w:drawing></w:r></w:p>
       </w:body>
     </w:document>`
  );
  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
     <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
       <Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>
     </Relationships>`
  );
  zip.file('word/media/image1.png', Buffer.from(tinyPngBase64, 'base64'));
  const docxBuffer = await zip.generateAsync({ type: 'uint8array' });

  const docxParsed = await parseDocxArrayBuffer(docxBuffer, 'demo.docx');
  assert.equal(docxParsed.title, 'Word 导入测试文章');
  assert.ok(docxParsed.content.includes('### 实操步骤'));
  assert.ok(docxParsed.content.includes('正文支持**加粗重点**自动保留。'));
  assert.ok(docxParsed.content.includes('- 列表项一'));
  assert.ok(docxParsed.content.includes('[插图1]'));
  assert.equal(docxParsed.extractedImages.length, 1);
  assert.equal(docxParsed.extractedImages[0].mimeType, 'image/png');

  // 5. Rich clipboard paste prefers HTML structure
  const pasted = parsePastedContent('纯文本', '<h1>飞书文章</h1><p>正文<strong>高亮</strong></p>');
  assert.equal(pasted.title, '飞书文章');
  assert.ok(pasted.content.includes('**高亮**'));
});

test('wechatScheduler validates inputs, persists tasks, reschedules, executes due jobs, and deletes cleanly', async () => {
  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'story-sched-test-'));
  const storeFile = path.join(tmpDir, 'wechat-schedules.json');
  const futureMs = Date.now() + 60 * 60_000;

  try {
    // Rejects past timestamps
    await assert.rejects(
      () =>
        createScheduledDraft(
          {
            scheduledAtMs: Date.now() - 5000,
            payload: {
              title: '过期任务',
              htmlContent: '<p>正文</p>',
              coverImageUrl: '/local-images/cover.png',
            },
          },
          storeFile
        ),
      /晚于当前时间/
    );

    // Rejects unsafe contentSourceUrl
    await assert.rejects(
      () =>
        createScheduledDraft(
          {
            scheduledAtMs: futureMs,
            payload: {
              title: '非法链接测试',
              htmlContent: '<p>正文</p>',
              coverImageUrl: '/local-images/cover.png',
              contentSourceUrl: 'javascript:alert(1)',
            },
          },
          storeFile
        ),
      /http/
    );

    // Create two valid scheduled tasks
    const task1 = await createScheduledDraft(
      {
        projectId: 'proj-1',
        scheduledAtMs: futureMs,
        payload: {
          title: '明早八点定时草稿',
          author: '专栏作者',
          digest: '这是一条定时推送摘要',
          htmlContent: '<p>完整排版正文</p>',
          coverImageUrl: '/local-images/cover1.png',
        },
      },
      storeFile
    );
    assert.equal(task1.status, 'pending');
    assert.equal(task1.title, '明早八点定时草稿');
    assert.equal('payload' in task1, false, 'public view must not include heavy HTML payload');

    const task2 = await createScheduledDraft(
      {
        projectId: 'proj-2',
        scheduledAtMs: futureMs + 60_000,
        payload: {
          title: '失败重试测试草稿',
          htmlContent: '<p>正文2</p>',
          coverImageUrl: '/local-images/cover2.png',
        },
      },
      storeFile
    );

    // Reschedule task1
    const rescheduledMs = futureMs + 30 * 60_000;
    const updated1 = await updateScheduledDraft(task1.id, { scheduledAtMs: rescheduledMs }, storeFile);
    assert.equal(updated1.scheduledAtMs, rescheduledMs);

    // List tasks before due time
    const listedBefore = await listScheduledDrafts(storeFile);
    assert.equal(listedBefore.pendingCount, 2);
    assert.equal(listedBefore.tasks.length, 2);

    // Process due tasks at a future clock tick (task2 succeeds? Let's fail task2 and succeed task1)
    const executed = await processDueScheduledDrafts(
      async (payload) => {
        if (payload.title === '失败重试测试草稿') {
          return {
            success: false,
            error: 'IP 不在白名单',
            whitelistIp: '1.2.3.4',
          };
        }
        return {
          success: true,
          action: 'created',
          mediaId: 'mock_media_id_12345',
          thumbMediaId: 'mock_thumb_999',
          uploadedImages: 2,
        };
      },
      storeFile,
      rescheduledMs + 1000
    );

    assert.equal(executed.length, 2);
    const done1 = executed.find((t) => t.id === task1.id)!;
    const fail2 = executed.find((t) => t.id === task2.id)!;
    assert.equal(done1.status, 'succeeded');
    assert.equal(done1.mediaId, 'mock_media_id_12345');
    assert.equal(done1.uploadedImages, 2);
    assert.equal(fail2.status, 'failed');
    assert.equal(fail2.whitelistIp, '1.2.3.4');

    // Run failed task2 immediately via runScheduledDraftNow -> succeeds on retry
    const retried = await runScheduledDraftNow(
      task2.id,
      async () => ({
        success: true,
        action: 'created',
        mediaId: 'mock_media_retry_ok',
        uploadedImages: 0,
      }),
      storeFile
    );
    assert.equal(retried.status, 'succeeded');
    assert.equal(retried.mediaId, 'mock_media_retry_ok');

    // Delete task2
    const removed = await deleteScheduledDraft(task2.id, storeFile);
    assert.equal(removed, true);
    const listedAfter = await listScheduledDrafts(storeFile);
    assert.equal(listedAfter.tasks.length, 1);
    assert.equal(listedAfter.pendingCount, 0);
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  }
});

test('saveWeChatCredentialsConfig validates format, persists to local .env, preserves secret on partial update, and clears cleanly', async () => {
  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'story-wx-cfg-'));
  const tmpEnv = path.join(tmpDir, '.env');
  const prevId = process.env.WECHAT_APP_ID;
  const prevSecret = process.env.WECHAT_APP_SECRET;

  try {
    // Rejects invalid AppID characters (e.g. newline/space injection)
    await assert.rejects(
      () => saveWeChatCredentialsConfig({ appId: 'wx12345 bad', appSecret: 'abcdef1234567890abcdef1234567890' }, tmpEnv),
      /AppID 格式无效/
    );
    // Rejects too-short AppSecret
    await assert.rejects(
      () => saveWeChatCredentialsConfig({ appId: 'wx1234567890abcdef', appSecret: 'short' }, tmpEnv),
      /AppSecret 格式无效/
    );

    // Save valid credentials
    const saved = await saveWeChatCredentialsConfig(
      {
        appId: 'wx1234567890abcdef',
        appSecret: 'secret1234567890abcdef1234567890',
      },
      tmpEnv
    );
    assert.equal(saved.configured, true);
    assert.equal(saved.maskedAppId, 'wx12****cdef');
    assert.ok(!saved.maskedAppSecret.includes('secret1234567890'));
    assert.equal(readLocalEnvVar('WECHAT_APP_ID', tmpEnv), 'wx1234567890abcdef');

    // Updating only AppID keeps existing saved AppSecret intact
    const updated = await saveWeChatCredentialsConfig({ appId: 'wx9999888877776666' }, tmpEnv);
    assert.equal(updated.configured, true);
    assert.equal(updated.maskedAppId, 'wx99****6666');
    assert.equal(readLocalEnvVar('WECHAT_APP_SECRET', tmpEnv), 'secret1234567890abcdef1234567890');

    // Clear removes both keys from .env and process.env
    await clearWeChatCredentialsConfig(tmpEnv);
    assert.equal(readLocalEnvVar('WECHAT_APP_ID', tmpEnv), '');
    assert.equal(readLocalEnvVar('WECHAT_APP_SECRET', tmpEnv), '');
  } finally {
    if (prevId === undefined) delete process.env.WECHAT_APP_ID;
    else process.env.WECHAT_APP_ID = prevId;
    if (prevSecret === undefined) delete process.env.WECHAT_APP_SECRET;
    else process.env.WECHAT_APP_SECRET = prevSecret;
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  }
});

test('appUpdater validates semver, GitHub repo slugs, HTTPS download allowlist, checksums, hot-bundle Zip-Slip defense, and repo config', async () => {
  // 1. Semver comparison & normalization
  assert.equal(normalizeSemver('v1.2.3-beta.1'), '1.2.3');
  assert.equal(normalizeSemver('2.1'), '2.1.0');
  assert.equal(compareSemver('1.1.0', '1.0.0'), 1);
  assert.equal(compareSemver('v1.0.0', '1.0.0'), 0);
  assert.equal(compareSemver('1.0.9', '1.0.10'), -1);

  // 2. GitHub repo slug parsing
  assert.equal(parseGitHubRepoSlug('alice/everything-has-a-story'), 'alice/everything-has-a-story');
  assert.equal(parseGitHubRepoSlug('https://github.com/alice/story-app.git'), 'alice/story-app');
  assert.equal(parseGitHubRepoSlug('git@github.com:alice/story-app.git'), 'alice/story-app');
  assert.equal(parseGitHubRepoSlug('not-a-repo'), null);
  assert.equal(parseGitHubRepoSlug('alice/repo/extra/path'), null);
  assert.equal(parseGitHubRepoSlug('https://evil.example.com/alice/repo'), null);

  // 3. Strict HTTPS + GitHub official host allowlist
  assert.equal(
    assertSafeUpdateDownloadUrl('https://github.com/alice/repo/releases/download/v1.1.0/update.zip'),
    'https://github.com/alice/repo/releases/download/v1.1.0/update.zip'
  );
  assert.equal(
    assertSafeUpdateDownloadUrl('https://objects.githubusercontent.com/github-production-release-asset/123'),
    'https://objects.githubusercontent.com/github-production-release-asset/123'
  );
  assert.throws(() => assertSafeUpdateDownloadUrl('http://github.com/alice/repo/a.zip'), /HTTPS/);
  assert.throws(() => assertSafeUpdateDownloadUrl('https://evil.example.com/update.zip'), /非 GitHub/);
  assert.throws(() => assertSafeUpdateDownloadUrl('http://127.0.0.1:8080/update.zip'), /HTTPS/);

  // 4. SHA256SUMS parsing & release asset classification
  const sums = parseSha256Sums(
    'a'.repeat(64) + '  everything-has-a-story-update-1.2.0.zip\n' +
    'b'.repeat(64) + ' *release/StoryApp-Setup-1.2.0.exe\n'
  );
  assert.equal(sums['everything-has-a-story-update-1.2.0.zip'], 'a'.repeat(64));
  assert.equal(sums['StoryApp-Setup-1.2.0.exe'], 'b'.repeat(64));

  assert.equal(classifyReleaseAsset('everything-has-a-story-update-1.2.0.zip'), 'hot_bundle');
  assert.equal(classifyReleaseAsset('万物皆可故事-Setup-1.2.0.exe'), 'installer');
  assert.equal(classifyReleaseAsset('万物皆可故事-Portable-1.2.0.exe'), 'portable');
  assert.equal(classifyReleaseAsset('SHA256SUMS.txt'), 'checksum');
  assert.equal(classifyReleaseAsset('README.md'), 'other');

  // 5. Safe hot-bundle extraction + Zip-Slip / unauthorized path defense
  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'story-updater-test-'));
  const hotRoot = path.join(tmpDir, 'hot-update');
  const tmpEnv = path.join(tmpDir, '.env');
  const prevRepoEnv = process.env.UPDATE_GITHUB_REPO;

  try {
    const validZip = new JSZip();
    validZip.file('dist/index.html', '<!doctype html><html><body>v1.2.0</body></html>');
    validZip.file('dist/assets/app.js', 'console.log("ok");');
    validZip.file('dist-server/server.cjs', 'module.exports = {};');
    validZip.file('version.json', JSON.stringify({ version: '1.2.0', repo: 'demo-user/my-story-app' }));
    const validBuf = await validZip.generateAsync({ type: 'nodebuffer' });

    const extracted = await extractAndActivateHotBundle(validBuf, 'v1.2.0', hotRoot);
    assert.equal(extracted.version, '1.2.0');
    assert.equal(extracted.fileCount, 4);
    assert.ok(fs.existsSync(path.join(hotRoot, 'versions', '1.2.0', 'dist', 'index.html')));
    const installedMeta = JSON.parse(
      await fs.promises.readFile(path.join(hotRoot, 'versions', '1.2.0', 'version.json'), 'utf-8')
    );
    assert.equal(installedMeta.repo, 'demo-user/my-story-app');

    // SVG data URL must be rejected from local image upload
    await assert.rejects(
      () => saveDataUrlToLocalDisk('data:image/svg+xml;base64,PHN2Zy8+'),
      /仅支持 PNG、JPG、WEBP/
    );

    const activeJson = JSON.parse(await fs.promises.readFile(path.join(hotRoot, 'active.json'), 'utf-8'));
    assert.equal(activeJson.version, '1.2.0');

    // Zip-Slip path traversal must be rejected
    const slipZip = new JSZip();
    slipZip.file('dist/index.html', '<html></html>');
    slipZip.file('dist-server/server.cjs', '');
    slipZip.file('dist/../../evil.txt', 'pwned');
    const slipBuf = await slipZip.generateAsync({ type: 'nodebuffer' });
    await assert.rejects(() => extractAndActivateHotBundle(slipBuf, '1.2.1', hotRoot), /未授权路径|路径穿越/);

    // Unauthorized file outside dist/ & dist-server/server.cjs must be rejected
    const badPathZip = new JSZip();
    badPathZip.file('dist/index.html', '<html></html>');
    badPathZip.file('dist-server/server.cjs', '');
    badPathZip.file('evil.exe', 'MZ...');
    const badPathBuf = await badPathZip.generateAsync({ type: 'nodebuffer' });
    await assert.rejects(() => extractAndActivateHotBundle(badPathBuf, '1.2.2', hotRoot), /未授权路径/);

    // Incomplete bundle missing dist-server/server.cjs must be rejected
    const incompleteZip = new JSZip();
    incompleteZip.file('dist/index.html', '<html></html>');
    const incompleteBuf = await incompleteZip.generateAsync({ type: 'nodebuffer' });
    await assert.rejects(() => extractAndActivateHotBundle(incompleteBuf, '1.2.3', hotRoot), /不完整/);

    // 6. Repo config save/read/clear in isolated .env
    const savedSlug = await saveUpdateRepoConfig('https://github.com/demo-user/my-story-app.git', tmpEnv);
    assert.equal(savedSlug, 'demo-user/my-story-app');
    assert.equal(getConfiguredUpdateRepo(tmpEnv), 'demo-user/my-story-app');

    await assert.rejects(() => saveUpdateRepoConfig('invalid repo!!', tmpEnv), /仓库格式无效/);
    await saveUpdateRepoConfig('', tmpEnv);
    assert.equal(readLocalEnvVar('UPDATE_GITHUB_REPO', tmpEnv), '');
  } finally {
    if (prevRepoEnv === undefined) delete process.env.UPDATE_GITHUB_REPO;
    else process.env.UPDATE_GITHUB_REPO = prevRepoEnv;
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  }
});

test('localDb normalizes legacy multi-account workbench-db.json into single-user workspace and sanitizes persona', () => {
  const sanitized = sanitizeWritingPersona({
    identity: '  城市独立观察者  ',
    audience: '职场年轻人',
    tone: '克制细腻',
    enabled: 1,
  });
  assert.deepEqual(sanitized, {
    identity: '城市独立观察者',
    audience: '职场年轻人',
    tone: '克制细腻',
    enabled: true,
  });
  assert.equal(sanitizeWritingPersona(null), undefined);

  // Legacy format with accounts[] and stories keyed by accountId should merge cleanly without data loss
  const migrated = normalizeLocalDbPayload({
    accounts: [
      { id: 'local-1', persona: sanitized },
      { id: 'local-2' },
    ],
    stories: {
      'local-1': [
        { id: 'story-a', updatedAtMs: 1000, title: '旧版 A' },
        { id: 'story-b', updatedAtMs: 3000, title: '旧版 B' },
      ],
      'local-2': [
        { id: 'story-a', updatedAtMs: 2000, title: '新版 A' },
        { id: 'story-c', updatedAtMs: 1500, title: '故事 C' },
      ],
    },
  });

  assert.equal(migrated.stories.length, 3);
  assert.equal(migrated.stories[0].id, 'story-b');
  assert.equal(migrated.stories[1].id, 'story-a');
  assert.equal(migrated.stories[1].title, '新版 A');
  assert.equal(migrated.stories[2].id, 'story-c');
  assert.deepEqual(migrated.persona, sanitized);

  // Direct single-user flat array format stays intact
  const direct = normalizeLocalDbPayload({
    stories: [{ id: 'single-1', updatedAtMs: 5000, title: '单人草稿' }],
    persona: { identity: '独行写作者', audience: '读者', tone: '平实', enabled: false },
  });
  assert.equal(direct.stories.length, 1);
  assert.equal(direct.stories[0].id, 'single-1');
  assert.equal(direct.persona?.identity, '独行写作者');
  assert.equal(direct.persona?.enabled, false);
});

test('httpFetch routes non-loopback requests via Electron net.fetch hook, bypasses loopback, and formats network causes', async () => {
  assert.equal(isLoopbackHttpUrl('http://127.0.0.1:11434/v1/chat/completions'), true);
  assert.equal(isLoopbackHttpUrl('http://localhost:1234/v1'), true);
  assert.equal(isLoopbackHttpUrl('http://[::1]:3000/api'), true);
  assert.equal(isLoopbackHttpUrl('https://relay.example.com/v1/images/generations'), false);

  const prevHook = (globalThis as any).__ELECTRON_NET_FETCH__;
  const prevGlobalFetch = globalThis.fetch;
  const calledElectron: string[] = [];
  const calledGlobal: string[] = [];

  try {
    resetElectronFetchCacheForTest();
    (globalThis as any).__ELECTRON_NET_FETCH__ = async (url: string) => {
      calledElectron.push(url);
      return new Response(JSON.stringify({ via: 'electron' }), { status: 200 });
    };
    globalThis.fetch = (async (url: any) => {
      calledGlobal.push(String(url));
      return new Response(JSON.stringify({ via: 'node' }), { status: 200 });
    }) as typeof globalThis.fetch;

    const r1 = await appFetch('https://relay.example.com/v1/images/generations', { method: 'POST' });
    assert.deepEqual(await r1.json(), { via: 'electron' });
    assert.deepEqual(calledElectron, ['https://relay.example.com/v1/images/generations']);

    const r2 = await appFetch('http://127.0.0.1:11434/v1/models');
    assert.deepEqual(await r2.json(), { via: 'node' });
    assert.deepEqual(calledGlobal, ['http://127.0.0.1:11434/v1/models']);

    // Manual redirect inside Electron must route via net.request and return real 302 + Location
    const prevReqHook = (globalThis as any).__ELECTRON_NET_REQUEST__;
    try {
      resetElectronFetchCacheForTest();
      (globalThis as any).__ELECTRON_NET_REQUEST__ = () => {
        const listeners: Record<string, Array<(...args: any[]) => void>> = {};
        return {
          setHeader() {},
          write() {},
          abort() {},
          on(ev: string, fn: (...args: any[]) => void) {
            (listeners[ev] ||= []).push(fn);
          },
          end() {
            // Simulate Electron ClientRequest (Writable) firing 'close' right after end() before redirect arrives
            for (const fn of listeners.close || []) {
              fn();
            }
            for (const fn of listeners.redirect || []) {
              fn(302, 'GET', 'https://objects.githubusercontent.com/release/bundle.zip', {});
            }
          },
        };
      };
      const r3 = await appFetch('https://github.com/org/repo/releases/download/v1.1.9/update.zip', {
        redirect: 'manual',
      });
      assert.equal(r3.status, 302);
      assert.equal(r3.headers.get('location'), 'https://objects.githubusercontent.com/release/bundle.zip');
    } finally {
      if (prevReqHook === undefined) delete (globalThis as any).__ELECTRON_NET_REQUEST__;
      else (globalThis as any).__ELECTRON_NET_REQUEST__ = prevReqHook;
    }
  } finally {
    if (prevHook === undefined) delete (globalThis as any).__ELECTRON_NET_FETCH__;
    else (globalThis as any).__ELECTRON_NET_FETCH__ = prevHook;
    globalThis.fetch = prevGlobalFetch;
    resetElectronFetchCacheForTest();
  }

  const opaqueErr = new TypeError('fetch failed');
  (opaqueErr as any).cause = Object.assign(new Error('connect ETIMEDOUT 1.2.3.4:443'), { code: 'ETIMEDOUT' });
  const detail = formatFetchErrorDetail(opaqueErr);
  assert.ok(detail.includes('ETIMEDOUT'));
  assert.ok(detail.includes('系统代理'));

  const proxyErr = new Error('net::ERR_PROXY_CONNECTION_FAILED');
  assert.ok(formatFetchErrorDetail(proxyErr).includes('ERR_PROXY_CONNECTION_FAILED'));
});

test('WeChat HTML generator honors global 2em paragraph indent and preserves user-typed leading spaces', () => {
  const md = [
    '  行首两个半角空格段落',
    '　　行首两个全角空格段落',
    '\t行首制表符段落',
    '普通无空格段落',
    '  ### 缩进后的小标题',
    '  - 缩进后的列表项',
    '  > 缩进后的引用块',
  ].join('\n');

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks[0].type, 'paragraph');
  assert.equal(blocks[0].leadingIndent, '  ');
  assert.equal(blocks[0].text, '行首两个半角空格段落');

  assert.equal(blocks[1].type, 'paragraph');
  assert.equal(blocks[1].leadingIndent, '\u3000\u3000');

  assert.equal(blocks[2].type, 'paragraph');
  assert.equal(blocks[2].leadingIndent, '\t');

  assert.equal(blocks[3].type, 'paragraph');
  assert.equal(blocks[3].leadingIndent, undefined);

  assert.equal(blocks[4].type, 'heading');
  assert.equal(blocks[5].type, 'list');
  assert.equal(blocks[6].type, 'quote');

  const htmlIndentOff = generateWeChatInlineHtml(
    {
      ...DEFAULT_PROJECT,
      layoutSettings: { ...DEFAULT_PROJECT.layoutSettings, indent: false },
      storyDraft: { ...DEFAULT_PROJECT.storyDraft, content: md },
    },
    { forWeChatApi: true }
  );
  assert.ok(htmlIndentOff.includes('text-indent: 0;'), 'should disable auto text-indent when indent is false');
  assert.ok(!htmlIndentOff.includes('text-indent: 2em;'), 'should not emit 2em when indent is false');
  assert.ok(htmlIndentOff.includes('&ensp;&ensp;行首两个半角空格段落'), 'two ASCII spaces must render as visible non-collapsing &ensp;');
  assert.ok(htmlIndentOff.includes('&#12288;&#12288;行首两个全角空格段落'), 'full-width spaces must render as &#12288;');
  assert.ok(htmlIndentOff.includes('&#12288;&#12288;行首制表符段落'), 'tab must render as 2em &#12288;&#12288;');

  const htmlIndentOn = generateWeChatInlineHtml(
    {
      ...DEFAULT_PROJECT,
      layoutSettings: { ...DEFAULT_PROJECT.layoutSettings, indent: true },
      storyDraft: { ...DEFAULT_PROJECT.storyDraft, content: '普通段落测试\n\n第二段正文' },
    },
    { forWeChatApi: true }
  );
  assert.ok(htmlIndentOn.includes('text-indent: 2em;'), 'should apply text-indent: 2em when indent is true');
  assert.ok(!htmlIndentOn.includes('text-indent: 0;'), 'paragraphs should all receive 2em when indent is true');
});

test('publishAuditSync detects stale titles/digest from previously uploaded articles while preserving valid audits', () => {
  // 1. Real user screenshot scenario: stale imported audit on a brand new article
  const staleProject = {
    ...DEFAULT_PROJECT,
    id: 'project-user-real',
    title: '厕所天天满员，今天差点拉裤兜',
    storyDraft: {
      ...DEFAULT_PROJECT.storyDraft,
      title: '厕所天天满员，今天差点拉裤兜',
      content:
        '今天早上刚到公司喝了半杯冰美式，肚子突然一阵绞痛。我赶紧冲向楼层卫生间，结果三个坑位全都红灯满员。排队的同事眼神都很绝望，我连跑两层楼才勉强找到空位，差点就在走廊社死。以后上班真不能空腹喝冰咖啡了。',
    },
    publishAudit: {
      titles: {
        narrative: '《截天剑》开发对话录 02 | 免费素材全是日本武士、2D 拼出僵硬大饼',
        emotional: '《截天剑》开发对话录 02 | 免费素材全是日本武士、2D 拼出僵硬大饼',
        suspense: '《截天剑》开发对话录 02 | 免费素材全是日本武士、2D 拼出僵硬大饼',
      },
      digest:
        '共创署名：策划 & 制作：莫岚 | AI 协创 & 执笔：青墨 备选标题参考：1. 《一人一 AI 做独立游戏 02：AI 画完水墨大饼转头塞给我日本武士》',
      interactiveQuestion: '',
      complianceTips: [],
    },
  };

  assert.equal(
    isPublishAuditStale(
      staleProject.publishAudit,
      staleProject.storyDraft.title,
      staleProject.storyDraft.content
    ),
    true,
    'must flag stale titles/digest from a previous imported article'
  );
  assert.equal(getFreshPublishAudit(staleProject), undefined);

  // 2. Valid DEFAULT_PROJECT audit without fingerprint must NOT be flagged stale
  assert.equal(
    isPublishAuditStale(
      DEFAULT_PROJECT.publishAudit,
      DEFAULT_PROJECT.storyDraft.title,
      DEFAULT_PROJECT.storyDraft.content
    ),
    false,
    'valid demo project audit should remain fresh'
  );
  assert.ok(getFreshPublishAudit(DEFAULT_PROJECT)?.digest.includes('水枪'));

  // 3. Anchored auto-audit refreshes cleanly when body is edited and resets on full rewrite
  const anchored = buildAnchoredAutoAudit(
    '厕所天天满员，今天差点拉裤兜',
    staleProject.storyDraft.content
  );
  assert.equal(anchored.titles.emotional, '');
  assert.equal(anchored.titles.suspense, '');
  assert.equal(anchored.sourceContentHash, hashArticleContent(staleProject.storyDraft.content));

  const updatedAudit = syncPublishAuditAfterDraftChange(
    { ...staleProject, publishAudit: anchored },
    '厕所天天满员，今天差点拉裤兜',
    '修改后的全新开头段落：早上九点整，写字楼十五层男厕排起了长队。'
  );
  assert.ok(updatedAudit?.digest.includes('修改后的全新开头段落'));

  const resetAudit = syncPublishAuditAfterDraftChange(
    { ...staleProject, publishAudit: anchored },
    '新文章',
    '新正文',
    { resetAudit: true }
  );
  assert.equal(resetAudit, undefined);
});

test('coverCrop computes exact WeChat 2.35:1 & 1:1 normalized coords, zoom, CSS projection, and URL scoping', () => {
  const srcRatio = 16 / 9;

  const rect235 = buildDefaultCropRect(srcRatio, TARGET_RATIO_235, 'top', 1);
  assert.equal(rect235.x1, 0);
  assert.equal(rect235.x2, 1);
  assert.equal(rect235.y1, 0);
  const actualPixelRatio235 = ((rect235.x2 - rect235.x1) * 1600) / ((rect235.y2 - rect235.y1) * 900);
  assert.ok(Math.abs(actualPixelRatio235 - TARGET_RATIO_235) < 0.01);

  const zoomed235 = zoomCropRect(rect235, 2, srcRatio, TARGET_RATIO_235);
  assert.ok(Math.abs((zoomed235.x2 - zoomed235.x1) - 0.5) < 0.001);
  const encoded = formatCropRect(zoomed235);
  const decoded = parseCropRect(encoded);
  assert.ok(decoded, 'encoded crop string must parse cleanly');

  const style = getCroppedImgStyle(encoded);
  assert.ok(style && style.width === '200%', '2x zoomed width should project to 200%');

  const synced11 = syncCropCenterToTarget(zoomed235, srcRatio, TARGET_RATIO_1_1, 1);
  const actualPixelRatio11 = ((synced11.x2 - synced11.x1) * 1600) / ((synced11.y2 - synced11.y1) * 900);
  assert.ok(Math.abs(actualPixelRatio11 - 1) < 0.01);

  // Scoping: custom crop only applies when coverCropSourceUrl matches current cover URL
  const matching = resolveActiveCoverCrops(
    {
      picCrop235_1: encoded,
      picCrop1_1: formatCropRect(synced11),
      coverCropSourceUrl: '/local-images/cover-a.png',
    },
    '/local-images/cover-a.png'
  );
  assert.equal(matching.picCrop235_1, encoded);

  const mismatched = resolveActiveCoverCrops(
    {
      picCrop235_1: encoded,
      picCrop1_1: formatCropRect(synced11),
      coverCropSourceUrl: '/local-images/cover-a.png',
    },
    '/local-images/cover-b.png'
  );
  assert.equal(mismatched.picCrop235_1, undefined);
  assert.equal(mismatched.picCrop1_1, undefined);
});

test('readImageDimensions & resolveSafeWeChatCropCoords prevent WeChat 53401 on mismatched ratios and tight zooms', () => {
  // 1. PNG header (1536x1024 - standard GPT landscape output)
  const pngBuf = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(pngBuf, 0);
  pngBuf.writeUInt32BE(1536, 16);
  pngBuf.writeUInt32BE(1024, 20);
  assert.deepEqual(readImageDimensions(pngBuf), { width: 1536, height: 1024 });

  // 2. JPEG SOF0 header (1024x1024)
  const jpegBuf = Buffer.from([
    0xff, 0xd8, // SOI
    0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, // APP0 dummy
    0xff, 0xc0, 0x00, 0x0b, 0x08, // SOF0, len 11, precision 8
    0x04, 0x00, // height = 1024
    0x04, 0x00, // width = 1024
    0x03, 0x01, 0x11, 0x00,
    0xff, 0xd9, // EOI
  ]);
  assert.deepEqual(readImageDimensions(jpegBuf), { width: 1024, height: 1024 });

  // 3. GIF header (900x383)
  const gifBuf = Buffer.alloc(10);
  gifBuf.write('GIF89a', 0, 'ascii');
  gifBuf.writeUInt16LE(900, 6);
  gifBuf.writeUInt16LE(383, 8);
  assert.deepEqual(readImageDimensions(gifBuf), { width: 900, height: 383 });

  // 4. WebP VP8X header (1200x675)
  const webpBuf = Buffer.alloc(30);
  webpBuf.write('RIFF', 0, 'ascii');
  webpBuf.write('WEBP', 8, 'ascii');
  webpBuf.write('VP8X', 12, 'ascii');
  const wMinus1 = 1200 - 1;
  const hMinus1 = 675 - 1;
  webpBuf[24] = wMinus1 & 0xff;
  webpBuf[25] = (wMinus1 >> 8) & 0xff;
  webpBuf[26] = (wMinus1 >> 16) & 0xff;
  webpBuf[27] = hMinus1 & 0xff;
  webpBuf[28] = (hMinus1 >> 8) & 0xff;
  webpBuf[29] = (hMinus1 >> 16) & 0xff;
  assert.deepEqual(readImageDimensions(webpBuf), { width: 1200, height: 675 });

  // 5. Mismatched UI label ('2.35:1') vs actual GPT 1536x1024 pixels must NOT send 0_0_1_1
  const resolvedDefault = resolveSafeWeChatCropCoords({
    dims: { width: 1536, height: 1024 },
    fallbackAspectRatio: '2.35:1',
    focusY: 'center',
  });
  const [x1, y1, x2, y2] = resolvedDefault.pic_crop_235_1.split('_').map(Number);
  const actual235Ratio = ((x2 - x1) * 1536) / ((y2 - y1) * 1024);
  assert.ok(Math.abs(actual235Ratio - 2.35) < 0.01, `expected 2.35 ratio, got ${actual235Ratio}`);
  const [sx1, sy1, sx2, sy2] = resolvedDefault.pic_crop_1_1.split('_').map(Number);
  const actual11Ratio = ((sx2 - sx1) * 1536) / ((sy2 - sy1) * 1024);
  assert.ok(Math.abs(actual11Ratio - 1) < 0.01, `expected 1.0 ratio, got ${actual11Ratio}`);

  // 6. Mismatched custom crop (computed from 16:9 placeholder on a 1536x1024 image) gets auto-reconciled
  const wrong169Crop = computeWeChatCropCoords('16:9', 'top');
  const repaired = resolveSafeWeChatCropCoords({
    dims: { width: 1536, height: 1024 },
    fallbackAspectRatio: '16:9',
    focusY: 'top',
    picCrop235_1: wrong169Crop.pic_crop_235_1,
    picCrop1_1: wrong169Crop.pic_crop_1_1,
  });
  assert.equal(repaired.adjusted, true);
  const [rx1, ry1, rx2, ry2] = repaired.pic_crop_235_1.split('_').map(Number);
  const repairedRatio = ((rx2 - rx1) * 1536) / ((ry2 - ry1) * 1024);
  assert.ok(Math.abs(repairedRatio - 2.35) < 0.01);

  // 7. Overly zoomed-in crop (< 470x200 on 1024x1024) gets safely widened to meet WeChat minimum pixels
  const tinyZoom = resolveSafeWeChatCropCoords({
    dims: { width: 1024, height: 1024 },
    fallbackAspectRatio: '1:1',
    focusY: 'center',
    picCrop235_1: '0.35_0.43617_0.65_0.56383', // 307x131 px -> too small for WeChat!
  });
  assert.equal(tinyZoom.adjusted, true);
  const [tx1, ty1, tx2, ty2] = tinyZoom.pic_crop_235_1.split('_').map(Number);
  assert.ok((tx2 - tx1) * 1024 >= 469, 'widened 2.35:1 crop width should meet WeChat minimum');
  assert.ok((ty2 - ty1) * 1024 >= 199, 'widened 2.35:1 crop height should meet WeChat minimum');

  // 8. Frontend reconcileCropRectForRatio fixes a 16:9 rect when real image is 3:2
  const reconciledFront = reconcileCropRectForRatio(
    { x1: 0, y1: 0, x2: 1, y2: 0.7565 },
    1536 / 1024,
    TARGET_RATIO_235
  );
  const frontRatio =
    ((reconciledFront.x2 - reconciledFront.x1) * 1536) /
    ((reconciledFront.y2 - reconciledFront.y1) * 1024);
  assert.ok(Math.abs(frontRatio - TARGET_RATIO_235) < 0.01);
});

test('aiSmellDetector catches heavy AI prose clichés/structures and scores natural human prose cleanly', () => {
  const heavyAiText = `在这个快节奏的时代，当夜幕降临的时候，城市的褶皱里空气中弥漫着一种难以言说的焦虑。
当他推开门的时候，他深吸一口气，嘴角微微上扬，缓缓开口。
值得注意的是，这不仅是一次失误，而且不是能力不足，而是底层逻辑出了问题。
总而言之，这背后折射出的是成年人的崩溃，愿我们都能学会与自己和解。`;

  const heavyReport = detectAiSmell(heavyAiText);
  assert.equal(heavyReport.grade, 'heavy');
  assert.ok(heavyReport.score >= 50, `expected heavy AI score >= 50, got ${heavyReport.score}`);
  assert.ok(heavyReport.issues.length >= 6, `expected >= 6 flagged issues, got ${heavyReport.issues.length}`);

  const checklist = buildTargetedDeAiChecklist(heavyReport);
  assert.ok(checklist.includes('城市的褶皱') || checklist.includes('不是'));

  const naturalHumanText = `晚上十一点多回到出租屋，鞋都没脱就在沙发上干坐了十分钟。
冰箱里只剩半盒凉掉的炒饭，我懒得热，倒了杯白开水喝完就去洗漱了。
楼下那家打印店上个月换成了卖卤味的，老板去哪儿了我也不知道，前两天清手机内存，把以前存的报错截图也顺手删了。`;

  const naturalReport = detectAiSmell(naturalHumanText);
  assert.equal(naturalReport.grade, 'natural');
  assert.equal(naturalReport.score, 0);
  assert.equal(naturalReport.issues.length, 0);

  const registerPrompt = formatVoiceRegisterPrompt('casual_chat', 'life_essay');
  assert.ok(registerPrompt.includes('熟人聊天'));
  assert.ok(UNIVERSAL_ANTI_AI_RULES.includes('❌ AI腔') && UNIVERSAL_ANTI_AI_RULES.includes('✅ 真人'));
});

test('WritingPersona styleSamples sanitize cleanly and inject Few-Shot Style DNA into prompts', () => {
  const sanitized = sanitizeWritingPersona({
    identity: '普通上班族',
    audience: '25-40岁读者',
    tone: '大白话',
    enabled: true,
    styleSamples: [
      { id: 's1', title: '我的随笔', excerpt: '   晚上十一点回到家，懒得开大灯，就借着阳台透进来的路灯光把鞋踢了。这周连着加了三天班，脑子像塞了一团湿棉花。   ' },
      { id: 's2', title: '空白应丢弃', excerpt: '   ' },
      { id: 's3', title: '样文2', excerpt: '我从来不信什么一夜暴富的秘籍，真能把小日子过顺的，往往就是每天记两笔账、少买几样冲动消费的东西。' },
      { id: 's4', title: '样文3', excerpt: '前两天跟老周吃饭，他说现在最怕开那种两小时没结论的会，听得我直点头。' },
      { id: 's5', title: '超过3段应截断', excerpt: '这一段超过上限了，不应被保留在最终持久化数据里。' },
    ],
  });

  assert.ok(sanitized);
  assert.equal(sanitized.styleSamples?.length, 3, 'should drop empty samples and cap at 3');
  assert.equal(sanitized.styleSamples?.[0]?.title, '我的随笔');

  const promptBlock = formatPersonaPrompt(sanitized);
  assert.ok(promptBlock.includes('作者个人范文 DNA'));
  assert.ok(promptBlock.includes('范文样段 1（我的随笔）'));
  assert.ok(promptBlock.includes('脑子像塞了一团湿棉花'));
  assert.ok(promptBlock.includes('绝不可照抄样文中的具体故事事实或人名'));

  // Disabled persona returns empty string even with samples
  assert.equal(formatPersonaPrompt({ ...sanitized, enabled: false }), '');
});






