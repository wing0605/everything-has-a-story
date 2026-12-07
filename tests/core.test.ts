import test from 'node:test';
import assert from 'node:assert/strict';

import { extractJsonFromText } from '../server/services/llm.js';
import { mergeStoryListsServer } from '../server/services/localDb.js';
import { getModeGuidelines, formatPersonaPrompt } from '../server/prompts/styleModes.js';
import {
  parseMarkdownBlocks,
  generateWeChatInlineHtml,
} from '../src/utils/wechatHtmlGenerator.js';
import {
  scanWeChatSensitiveWords,
  checkWeChatHardLimits,
} from '../src/utils/sensitiveWordScanner.js';
import { DEFAULT_PROJECT } from '../src/data/defaultData.js';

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
