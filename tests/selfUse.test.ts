import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { DEFAULT_PROJECT } from '../src/data/defaultData.js';
import { fillQuickDraft, parseQuickDraft } from '../src/utils/quickDraft.js';
import { addPortableArticle, publishArchiveName } from '../src/utils/publishArchive.js';

test('quick draft requires real title and body, and keeps out the previous story data', () => {
  for (const input of [null, {}, { title: '标题', content: ' ' }, { title: '标题', content: {} }]) {
    assert.equal(parseQuickDraft(input), null);
  }
  const result = parseQuickDraft({ title: ' 新稿 ', content: ' 正文 ', topicTags: [null, ' 标签 ', 42] });
  assert.ok(result);
  const oldDraft = structuredClone(DEFAULT_PROJECT);
  const newDraft = fillQuickDraft({ ...oldDraft, id: 'new-draft' }, result,
    { idea: '排障过程', styleMode: 'practical_guide', coverUrl: '' });
  assert.equal(newDraft.id, 'new-draft');
  assert.equal(newDraft.currentStep, 4);
  assert.equal(newDraft.storyDraft.content, '正文');
  assert.equal(newDraft.trendSource.manualText, '排障过程');
  assert.equal(newDraft.trendSource.selectedTrend, undefined);
  assert.deepEqual(newDraft.storyDraft.outline, []);
  assert.deepEqual(newDraft.adaptation.allAngles, []);
  assert.deepEqual(newDraft.publishAudit?.topicTags, ['标签']);
  assert.deepEqual(newDraft.illustrations, []);
  assert.deepEqual(oldDraft, DEFAULT_PROJECT);
});

test('ZIP uses offline image paths and does not move later images to missing slots', async () => {
  const zip = new JSZip();
  const project = structuredClone(DEFAULT_PROJECT);
  const img = project.illustrations[0];
  project.illustrations = [
    { ...img, type: 'cover', generatedImageUrl: 'data:image/jpeg;base64,AQID' },
    { ...img, type: 'article', placement: '失效插图', generatedImageUrl: '/local-images/missing.png' },
    { ...img, type: 'article', sceneDescription: '第二张原图', generatedImageUrl: '/local-images/ok.png' },
  ];
  project.layoutSettings.showCoverInBody = true;
  project.storyDraft.content = '第一段\n\n[插图1]\n\n第二段\n\n[插图2]';
  const mockFetch = (async (url) => url === '/local-images/ok.png'
    ? new Response(new Uint8Array([4,5,6]), { headers: { 'Content-Type': 'image/png' } })
    : new Response(null, { status: 404 })) as typeof fetch;
  assert.deepEqual(await addPortableArticle(zip, project, mockFetch), ['失效插图']);
  const loaded = await JSZip.loadAsync(await zip.generateAsync({ type: 'uint8array' }));
  const html = await loaded.file('公众号排版.html')!.async('string');
  assert.match(html, /src="\.\/配图素材\/封面-1\.jpg"/);
  assert.match(html, /第二段[\s\S]*src="\.\/配图素材\/插图-3\.png"/);
  assert.doesNotMatch(html, /local-images/);
  assert.deepEqual([...await loaded.file('配图素材/插图-3.png')!.async('uint8array')], [4,5,6]);
  assert.match(await loaded.file('配图导出提醒.txt')!.async('string'), /失效插图/);
  assert.equal(project.illustrations[2].generatedImageUrl, '/local-images/ok.png');
});

test('ZIP folder names do not use article titles as paths', () => {
  assert.equal(publishArchiveName('安装/排障: 笔记', '2026-12-14'), '安装_排障_ 笔记_2026-12-14');
  assert.equal(publishArchiveName(' .. ', '2026-12-14'), '发布包_2026-12-14');
});
