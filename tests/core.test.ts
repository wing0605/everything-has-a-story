import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';

import fs from 'node:fs';
import {
  extractJsonFromText,
  normalizeApiBaseUrl,
  classifyDiscoveredModel,
  inferEffectiveProvider,
  assertSafeApiEndpointUrl,
} from '../server/services/llm.js';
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
import { mergeStoryListsServer } from '../server/services/localDb.js';
import { getModeGuidelines, formatPersonaPrompt } from '../server/prompts/styleModes.js';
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
  sanitizeWeChatHtml,
  assertSafeRemoteImageUrl,
  extractWhitelistIpFromError,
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

  const limits = checkWeChatHardLimits({
    title: 'a'.repeat(35),
    author: '老陈',
    digest: '短摘要',
    content: '正文内容',
  });
  assert.equal(limits.titleOk, false);
  assert.equal(limits.authorOk, true);
  assert.equal(limits.digestOk, true);
  assert.equal(limits.contentOk, true);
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
    '<p onclick="alert(1)">Hello</p><script>evil()</script><iframe src="x"></iframe><a href="javascript:void(0)">x</a>'
  );
  assert.ok(!cleaned.includes('<script'));
  assert.ok(!cleaned.includes('<iframe'));
  assert.ok(!cleaned.includes('onclick='));
  assert.ok(!cleaned.includes('javascript:'));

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

test('all 8 WeChat themes and new divider styles render valid inline HTML', () => {
  assert.equal(WECHAT_THEME_LIST.length, 8);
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

test('all 6 structural layout formats, 4 image frames, and 6 presets produce distinct structural HTML', () => {
  assert.equal(WECHAT_LAYOUT_FORMATS.length, 6);
  assert.equal(WECHAT_IMAGE_FRAMES.length, 4);
  assert.equal(WECHAT_STYLE_PRESETS.length, 6);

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





