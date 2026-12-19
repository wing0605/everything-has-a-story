import test from 'node:test';
import assert from 'node:assert/strict';

import { extractJsonFromText } from '../server/services/llm.js';
import { mergeStoryListsServer } from '../server/services/localDb.js';
import { getModeGuidelines, formatPersonaPrompt } from '../server/prompts/styleModes.js';
import {
  parseMarkdownBlocks,
  generateWeChatInlineHtml,
  WECHAT_THEME_LIST,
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


