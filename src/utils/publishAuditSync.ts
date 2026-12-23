import { PublishAudit, StoryProject } from '../types/story';
import { buildAutoDigest } from './documentParser';

const STOP_BIGRAMS = new Set([
  '我们', '自己', '一个', '没有', '什么', '这个', '那个', '可以', '因为', '所以',
  '但是', '如果', '就是', '还是', '已经', '其实', '真的', '时候', '感觉', '生活',
  '文章', '故事', '今天', '现在', '这样', '那样', '一下', '一点', '不是', '而是',
  '大家', '知道', '觉得', '可能', '应该', '需要', '开始', '出来', '起来', '下去',
  '进去', '回来', '怎么', '为什么', '很多', '所有', '有些', '一种', '这里', '那里',
  '那么', '这么', '只是', '不会', '不要', '不能', '一直', '最后', '然后', '或者',
  '甚至', '其实', '每天', '一样', '普通', '工作', '时间', '问题', '地方', '人们',
]);

/** Fast deterministic FNV-1a 32-bit hash for normalized article content */
export function hashArticleContent(content: string): string {
  const normalized = (content || '').replace(/\r\n?/g, '\n').trim();
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${(hash >>> 0).toString(16).padStart(8, '0')}-${normalized.length}`;
}

function extractMeaningfulBigrams(raw: string): Set<string> {
  const cleaned = (raw || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[插图\d+\]/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .toLowerCase();

  const out = new Set<string>();

  // Extract CJK character bigrams from contiguous CJK runs
  const cjkRuns = cleaned.match(/[\u4e00-\u9fff]{2,}/g) || [];
  for (const run of cjkRuns) {
    for (let i = 0; i < run.length - 1; i++) {
      const bg = run.slice(i, i + 2);
      if (!STOP_BIGRAMS.has(bg)) {
        out.add(bg);
      }
    }
  }

  // Extract alphanumeric words of length >= 3 (e.g. "wechat", "agent", "gpt4")
  const latinWords = cleaned.match(/[a-z0-9]{3,}/g) || [];
  for (const w of latinWords) {
    out.add(w);
  }

  return out;
}

function computeOverlapRatio(query: Set<string>, corpus: Set<string>): number {
  if (query.size === 0 || corpus.size === 0) return 1;
  let hits = 0;
  for (const token of query) {
    if (corpus.has(token)) hits++;
  }
  return hits / query.size;
}

/**
 * Determines whether a stored PublishAudit belongs to an older / different article.
 * Handles both fingerprinted audits (new) and legacy saved projects without fingerprints.
 */
export function isPublishAuditStale(
  audit: PublishAudit | undefined,
  draftTitle: string,
  draftContent: string
): boolean {
  if (!audit) return false;

  const cleanTitle = (draftTitle || '').trim();
  const cleanContent = (draftContent || '').trim();
  if (!cleanTitle && !cleanContent) return false;

  const currentHash = hashArticleContent(cleanContent);

  // If explicitly anchored to this exact draft content & title, never treat as stale
  if (
    audit.sourceContentHash &&
    audit.sourceContentHash === currentHash &&
    (!audit.sourceTitle || audit.sourceTitle.trim() === cleanTitle)
  ) {
    return false;
  }

  const t1 = (audit.titles?.narrative || '').trim();
  const t2 = (audit.titles?.emotional || '').trim();
  const t3 = (audit.titles?.suspense || '').trim();
  const digest = (audit.digest || '').trim();

  // Signature 1: Legacy DocumentImportModal / QuickDraftModal copied the exact same title into all 3 slots,
  // and the project's title has since changed to a different article.
  if (t1 && t1 === t2 && t2 === t3 && cleanTitle && t1 !== cleanTitle) {
    return true;
  }

  // Signature 2: Explicit sourceTitle exists and is completely unrelated to the current title
  if (audit.sourceTitle && cleanTitle && audit.sourceTitle.trim() !== cleanTitle) {
    const srcTitleBigrams = extractMeaningfulBigrams(audit.sourceTitle);
    const curTitleBigrams = extractMeaningfulBigrams(cleanTitle);
    if (srcTitleBigrams.size >= 3 && curTitleBigrams.size >= 3) {
      if (computeOverlapRatio(srcTitleBigrams, curTitleBigrams) === 0) {
        // Also verify against body so minor creative title rewrites on the same body are preserved
        const corpusBigrams = extractMeaningfulBigrams(`${cleanTitle}\n${cleanContent}`);
        const auditTextBigrams = extractMeaningfulBigrams(`${t1}\n${t2}\n${t3}\n${digest}`);
        if (auditTextBigrams.size >= 6 && computeOverlapRatio(auditTextBigrams, corpusBigrams) < 0.12) {
          return true;
        }
      }
    }
  }

  // Signature 3: Semantic bigram overlap check (catches legacy projects saved before fingerprinting)
  if (cleanContent.length >= 30 || cleanTitle.length >= 6) {
    const corpusBigrams = extractMeaningfulBigrams(`${cleanTitle}\n${cleanContent}`);
    if (corpusBigrams.size >= 8) {
      const combinedAuditBigrams = extractMeaningfulBigrams(`${t1}\n${t2}\n${t3}\n${digest}`);
      const digestBigrams = extractMeaningfulBigrams(digest);
      const titleBigrams = extractMeaningfulBigrams(`${t1}\n${t2}\n${t3}`);

      const combinedRatio = computeOverlapRatio(combinedAuditBigrams, corpusBigrams);
      if (combinedAuditBigrams.size >= 8 && combinedRatio < 0.08) {
        return true;
      }

      if (
        digestBigrams.size >= 8 &&
        computeOverlapRatio(digestBigrams, corpusBigrams) < 0.06 &&
        (titleBigrams.size < 4 || computeOverlapRatio(titleBigrams, corpusBigrams) < 0.1)
      ) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Returns the project's PublishAudit only if it is fresh for the current article.
 * If stale (left over from an earlier imported/written article), returns undefined.
 */
export function getFreshPublishAudit(project: StoryProject): PublishAudit | undefined {
  const title = project.storyDraft?.title || project.title || '';
  const content = project.storyDraft?.content || '';
  if (!project.publishAudit) return undefined;
  if (isPublishAuditStale(project.publishAudit, title, content)) {
    return undefined;
  }
  return project.publishAudit;
}

/**
 * Builds an auto-synced baseline PublishAudit anchored to the given title & content.
 * Leaves emotional/suspense titles empty until AI Publish Audit generates real variants.
 */
export function buildAnchoredAutoAudit(
  title: string,
  content: string,
  customDigest?: string
): PublishAudit {
  const cleanTitle = (title || '').trim();
  const digest = (customDigest?.trim() || buildAutoDigest(content || '', 112)).slice(0, 120);
  return {
    titles: {
      narrative: '',
      emotional: '',
      suspense: '',
    },
    digest,
    interactiveQuestion: '',
    complianceTips: [],
    sourceTitle: cleanTitle,
    sourceContentHash: hashArticleContent(content || ''),
    isAutoGenerated: true,
  };
}

/**
 * Keeps publishAudit aligned whenever the user edits title or content in Module 2 / Module 4.
 * - Drops stale audits from older articles.
 * - Automatically refreshes auto-extracted digests when the body changes.
 * - Preserves freshly AI-generated audits during minor typo edits on the same article.
 */
export function syncPublishAuditAfterDraftChange(
  prev: StoryProject,
  nextTitle: string,
  nextContent: string,
  options?: { resetAudit?: boolean }
): PublishAudit | undefined {
  if (options?.resetAudit) {
    return undefined;
  }

  const prevAudit = prev.publishAudit;
  if (!prevAudit) return undefined;

  const prevDigest = (prevAudit.digest || '').trim();
  const prevAuto112 = buildAutoDigest(prev.storyDraft?.content || '', 112);
  const prevAuto110 = buildAutoDigest(prev.storyDraft?.content || '', 110);
  const isDigestAutoDerived =
    Boolean(prevAudit.isAutoGenerated) ||
    !prevDigest ||
    prevDigest === prevAuto112 ||
    prevDigest === prevAuto110;

  if (isDigestAutoDerived && !prevAudit.interactiveQuestion && !(prevAudit.complianceTips?.length)) {
    const nextDigest = buildAutoDigest(nextContent, 112);
    const prevTitle = (prev.storyDraft?.title || prev.title || '').trim();
    const titlesWereCopyOfPrev =
      prevAudit.titles?.narrative === prevTitle &&
      (!prevAudit.titles?.emotional || prevAudit.titles.emotional === prevTitle) &&
      (!prevAudit.titles?.suspense || prevAudit.titles.suspense === prevTitle);

    return {
      ...prevAudit,
      titles:
        titlesWereCopyOfPrev || prevAudit.isAutoGenerated
          ? { narrative: '', emotional: '', suspense: '' }
          : prevAudit.titles,
      digest: nextDigest,
      sourceTitle: nextTitle.trim(),
      sourceContentHash: hashArticleContent(nextContent),
      isAutoGenerated: true,
    };
  }

  if (isPublishAuditStale(prevAudit, nextTitle, nextContent)) {
    return undefined;
  }

  return prevAudit;
}
