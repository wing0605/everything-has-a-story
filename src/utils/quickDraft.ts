import { STYLE_MODES } from '../data/defaultData';
import type { StoryProject, StoryStyleMode } from '../types/story';

function cleanString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function parseQuickDraft(value: unknown) {
  if (!value || typeof value !== 'object') return null;
  const fields = value as Record<string, unknown>;
  const title = cleanString(fields.title);
  const content = cleanString(fields.content);
  if (!title || !content) return null;
  return {
    title,
    content,
    digest: cleanString(fields.digest),
    coverSubtitle: cleanString(fields.coverSubtitle),
    interactiveQuestion: cleanString(fields.interactiveQuestion),
    topicTags: Array.isArray(fields.topicTags)
      ? fields.topicTags.map(cleanString).filter(Boolean)
      : [],
  };
}

export function fillQuickDraft(
  blank: StoryProject,
  result: NonNullable<ReturnType<typeof parseQuickDraft>>,
  options: { idea: string; styleMode: StoryStyleMode; coverUrl: string },
): StoryProject {
  const { idea, styleMode, coverUrl } = options;
  const { title, content, digest, coverSubtitle, interactiveQuestion, topicTags } = result;
  const modeMeta = STYLE_MODES[styleMode];
  return {
    ...blank,
    title,
    styleMode,
    currentStep: 4,
    trendSource: { mode: 'manual', manualText: idea, category: modeMeta.categories[0]?.id || 'social' },
    adaptation: { allAngles: [] },
    storyDraft: {
      title,
      content,
      protagonist: '',
      outline: [],
      wordCount: content.length,
      readingTimeMinutes: Math.max(1, Math.ceil(content.length / 400)),
    },
    illustrations: coverUrl ? [{
      id: `cover-${blank.id}`,
      type: 'cover',
      placement: '公众号顶部封面（900×383）',
      sceneDescription: coverSubtitle || title,
      promptZh: title,
      promptEn: 'Minimalist editorial magazine cover',
      stylePreset: modeMeta.defaultStylePreset,
      aspectRatio: '2.35:1',
      generatedImageUrl: coverUrl,
    }] : [],
    publishAudit: {
      titles: { narrative: title, emotional: title, suspense: title },
      digest: digest || content.slice(0, 100),
      interactiveQuestion,
      complianceTips: [
        '这是待审草稿，请核对事实、链接和引用，再决定是否发布。',
        coverUrl ? '已生成 900×383 文字封面，可在封面工坊更换。' : '文字封面未生成；正文已保留，可在封面工坊补做。',
      ],
      topicTags,
    },
  };
}
