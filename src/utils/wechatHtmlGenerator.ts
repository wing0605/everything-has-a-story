import {
  StoryProject,
  StoryStyleMode,
  WeChatImageFrame,
  WeChatLayoutFormat,
  WeChatTheme,
} from '../types/story';
import { withBasePath } from './assetUrl';

export type WeChatThemeCategory = 'story' | 'guide' | 'tech_finance' | 'classic_emotion';

export interface WeChatThemeStyle {
  id: WeChatTheme;
  name: string;
  category: WeChatThemeCategory;
  desc: string;
  styleHint: string;
  bg: string;
  containerBg: string;
  textColor: string;
  primaryAccent: string;
  secondaryAccent?: string;
  quoteBg: string;
  quoteBorder: string;
  dividerColor: string;
  fontFamily: string;
  isSerif: boolean;
  headingStyle:
    | 'underline-short'
    | 'editorial-border'
    | 'centered-ornament'
    | 'accent-bar'
    | 'terminal-badge'
    | 'gold-rule'
    | 'seal-title'
    | 'soft-tint';
  quoteStyle: 'left-bar' | 'soft-card' | 'top-bottom-rule' | 'editorial-indent';
}

export const WECHAT_THEMES: Record<WeChatTheme, WeChatThemeStyle> = {
  'warm-paper': {
    id: 'warm-paper',
    name: '暖黄纸质书',
    category: 'story',
    desc: '仿手工纸与古籍书页，温润耐看，适合故事长篇阅读',
    styleHint: '底部短线标题 · 衬线宋体',
    bg: '#FBF9F2',
    containerBg: '#FFFDF8',
    textColor: '#292524',
    primaryAccent: '#B45309',
    quoteBg: '#F7F4EB',
    quoteBorder: '#D97706',
    dividerColor: '#E7E2D4',
    fontFamily: 'Noto Serif SC, Songti SC, STSong, Georgia, serif',
    isSerif: true,
    headingStyle: 'underline-short',
    quoteStyle: 'left-bar',
  },
  'magazine-mono': {
    id: 'magazine-mono',
    name: '独立杂志黑白',
    category: 'guide',
    desc: '现代独立杂志排版，黑白对比克制，适合深度评论与专栏',
    styleHint: '通栏底线标题 · 现代无衬线',
    bg: '#F8F9FA',
    containerBg: '#FFFFFF',
    textColor: '#1A1A1A',
    primaryAccent: '#111111',
    quoteBg: '#F3F4F6',
    quoteBorder: '#111111',
    dividerColor: '#E5E7EB',
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Hiragino Sans GB", sans-serif',
    isSerif: false,
    headingStyle: 'editorial-border',
    quoteStyle: 'editorial-indent',
  },
  'literary-clean': {
    id: 'literary-clean',
    name: '清新青黛留白',
    category: 'story',
    desc: '开阔行间距与青黛点缀，适合生活随笔、散文与微奇幻',
    styleHint: '居中雅致标题 · 青黛点缀',
    bg: '#FDFBF7',
    containerBg: '#FFFFFF',
    textColor: '#334155',
    primaryAccent: '#0F766E',
    quoteBg: '#F0FDFA',
    quoteBorder: '#14B8A6',
    dividerColor: '#E2E8F0',
    fontFamily: 'Noto Serif SC, -apple-system, "PingFang SC", serif',
    isSerif: true,
    headingStyle: 'centered-ornament',
    quoteStyle: 'left-bar',
  },
  'wechat-forest': {
    id: 'wechat-forest',
    name: '微信原生翡翠',
    category: 'guide',
    desc: '贴合微信生态阅读习惯，层次分明，适合干货清单与大众科普',
    styleHint: '左侧竖条标题 · 清爽卡片引用',
    bg: '#F7FBF8',
    containerBg: '#FFFFFF',
    textColor: '#222222',
    primaryAccent: '#079652',
    secondaryAccent: '#07C160',
    quoteBg: '#F2FAF5',
    quoteBorder: '#07C160',
    dividerColor: '#DCEEE3',
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", "Microsoft YaHei", sans-serif',
    isSerif: false,
    headingStyle: 'accent-bar',
    quoteStyle: 'soft-card',
  },
  'tech-slate': {
    id: 'tech-slate',
    name: '极客科技深蓝',
    category: 'tech_finance',
    desc: '理性冷静的科技蓝与代码块层次，适合 AI 教程与产品复盘',
    styleHint: '深蓝徽标标题 · 工程师清晰风',
    bg: '#F5F8FC',
    containerBg: '#FFFFFF',
    textColor: '#1E293B',
    primaryAccent: '#1D4ED8',
    secondaryAccent: '#0F172A',
    quoteBg: '#EFF6FF',
    quoteBorder: '#2563EB',
    dividerColor: '#CBD5E1',
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", Roboto, sans-serif',
    isSerif: false,
    headingStyle: 'terminal-badge',
    quoteStyle: 'left-bar',
  },
  'finance-navy': {
    id: 'finance-navy',
    name: '财经研报藏青',
    category: 'tech_finance',
    desc: '沉稳藏青配暖金细线，专业可信赖，适合理财观察与行业研报',
    styleHint: '暖金底线标题 · 报刊上下线引用',
    bg: '#F8F7F4',
    containerBg: '#FCFBF9',
    textColor: '#1F2937',
    primaryAccent: '#1E3A5F',
    secondaryAccent: '#B0894C',
    quoteBg: '#F4F1EA',
    quoteBorder: '#B0894C',
    dividerColor: '#DDD6C8',
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", Georgia, serif',
    isSerif: false,
    headingStyle: 'gold-rule',
    quoteStyle: 'top-bottom-rule',
  },
  'cinnabar-ink': {
    id: 'cinnabar-ink',
    name: '朱砂古风书简',
    category: 'classic_emotion',
    desc: '宣纸米底配印泥朱砂红，适合国风故事、修仙奇谭与人文史话',
    styleHint: '朱砂印章标题 · 古籍双线引用',
    bg: '#FAF6EE',
    containerBg: '#FDFBF5',
    textColor: '#2B2623',
    primaryAccent: '#9E2A2B',
    secondaryAccent: '#7F1D1D',
    quoteBg: '#F8EFEA',
    quoteBorder: '#9E2A2B',
    dividerColor: '#E4D5C7',
    fontFamily: 'Noto Serif SC, Songti SC, STSong, "KaiTi", serif',
    isSerif: true,
    headingStyle: 'seal-title',
    quoteStyle: 'top-bottom-rule',
  },
  'rose-editorial': {
    id: 'rose-editorial',
    name: '柔雾玫瑰情感志',
    category: 'classic_emotion',
    desc: '克制优雅的干枯玫瑰色，温柔细腻，适合情感治愈与成长随笔',
    styleHint: '柔雾浅底标题 · 圆角暖心引用',
    bg: '#FDF8F8',
    containerBg: '#FFFDFD',
    textColor: '#3B2F32',
    primaryAccent: '#9D4452',
    secondaryAccent: '#C97B84',
    quoteBg: '#FDF2F4',
    quoteBorder: '#C97B84',
    dividerColor: '#EEDCE0',
    fontFamily: 'Noto Serif SC, "PingFang SC", Georgia, serif',
    isSerif: true,
    headingStyle: 'soft-tint',
    quoteStyle: 'soft-card',
  },
};

export const WECHAT_THEME_LIST: WeChatThemeStyle[] = Object.values(WECHAT_THEMES);

export interface WeChatLayoutFormatMeta {
  id: WeChatLayoutFormat;
  name: string;
  tagline: string;
  desc: string;
  recommendedFrame: WeChatImageFrame;
  defaultAutoNumber: boolean;
}

export const WECHAT_LAYOUT_FORMATS: WeChatLayoutFormatMeta[] = [
  {
    id: 'classic-book',
    name: '书卷长文',
    tagline: '沉浸叙事 · 首行缩进',
    desc: '经典书刊长文结构，重点突出行文节奏与细腻情绪，不喧宾夺主',
    recommendedFrame: 'clean',
    defaultAutoNumber: false,
  },
  {
    id: 'numbered-magazine',
    name: '杂志编号专栏',
    tagline: '大序号 01 · 拉引金句',
    desc: '仿《人物》《三联》刊物版式：双线刊头、超大章节序号与大引号金句',
    recommendedFrame: 'magazine-border',
    defaultAutoNumber: true,
  },
  {
    id: 'card-digest',
    name: '卡片模块化干货',
    tagline: '要点提示卡 · 清单条目',
    desc: '顶部导读卡 + 实心标题徽标 + 高亮要点卡片，适合攻略与方法论',
    recommendedFrame: 'soft-shadow',
    defaultAutoNumber: true,
  },
  {
    id: 'newspaper-column',
    name: '报刊社论双线',
    tagline: '反白栏目标 · 双线刊头',
    desc: '传统财经/时评大报格式：粗细双线刊头、反白方正栏目标题与居中拉引',
    recommendedFrame: 'magazine-border',
    defaultAutoNumber: true,
  },
  {
    id: 'minimal-journal',
    name: '手账拍立得',
    tagline: '居中花饰 · 虚线便签',
    desc: '居中对称标题、虚线手账便签引用与拍立得宽边相框，清新治愈',
    recommendedFrame: 'polaroid',
    defaultAutoNumber: false,
  },
  {
    id: 'tech-doc',
    name: '极客技术文档',
    tagline: '终端代码窗 · NOTE提示框',
    desc: '等宽元信息头栏、macOS 三点代码窗口与工程 Note 提示盒，硬核清晰',
    recommendedFrame: 'soft-shadow',
    defaultAutoNumber: true,
  },
];

export const WECHAT_IMAGE_FRAMES: { id: WeChatImageFrame; name: string; hint: string }[] = [
  { id: 'clean', name: '简洁圆角', hint: '无边框通透展示' },
  { id: 'magazine-border', name: '杂志画框', hint: '细边框 + 图01编号' },
  { id: 'polaroid', name: '拍立得相纸', hint: '白色宽底手账图注' },
  { id: 'soft-shadow', name: '浮雕卡片', hint: '柔和阴影 + 底部注条' },
];

export interface WeChatStylePreset {
  id: string;
  name: string;
  subtitle: string;
  theme: WeChatTheme;
  layoutFormat: WeChatLayoutFormat;
  imageFrame: WeChatImageFrame;
  dividerStyle: 'hairline' | 'asterisk' | 'diamond' | 'dots' | 'wave' | 'none';
  autoNumberHeadings: boolean;
  showHeaderMeta: boolean;
  indent: boolean;
}

export const WECHAT_STYLE_PRESETS: WeChatStylePreset[] = [
  {
    id: 'preset-sanlian',
    name: '人物志 · 深度杂志',
    subtitle: '编号专栏 + 独立黑白',
    theme: 'magazine-mono',
    layoutFormat: 'numbered-magazine',
    imageFrame: 'magazine-border',
    dividerStyle: 'hairline',
    autoNumberHeadings: true,
    showHeaderMeta: true,
    indent: false,
  },
  {
    id: 'preset-drygoods',
    name: '高赞干货 · 卡片清单',
    subtitle: '卡片模块 + 微信翡翠',
    theme: 'wechat-forest',
    layoutFormat: 'card-digest',
    imageFrame: 'soft-shadow',
    dividerStyle: 'dots',
    autoNumberHeadings: true,
    showHeaderMeta: true,
    indent: false,
  },
  {
    id: 'preset-finance',
    name: '华尔街 · 财经大报',
    subtitle: '报刊双线 + 研报藏青',
    theme: 'finance-navy',
    layoutFormat: 'newspaper-column',
    imageFrame: 'magazine-border',
    dividerStyle: 'diamond',
    autoNumberHeadings: true,
    showHeaderMeta: true,
    indent: false,
  },
  {
    id: 'preset-tech',
    name: '极客实战 · AI 教程',
    subtitle: '技术文档 + 科技深蓝',
    theme: 'tech-slate',
    layoutFormat: 'tech-doc',
    imageFrame: 'soft-shadow',
    dividerStyle: 'hairline',
    autoNumberHeadings: true,
    showHeaderMeta: true,
    indent: false,
  },
  {
    id: 'preset-journal',
    name: '治愈手账 · 拍立得',
    subtitle: '手账格式 + 柔雾玫瑰',
    theme: 'rose-editorial',
    layoutFormat: 'minimal-journal',
    imageFrame: 'polaroid',
    dividerStyle: 'wave',
    autoNumberHeadings: false,
    showHeaderMeta: true,
    indent: false,
  },
  {
    id: 'preset-classic',
    name: '古韵书卷 · 故事长文',
    subtitle: '书卷格式 + 朱砂古风',
    theme: 'cinnabar-ink',
    layoutFormat: 'classic-book',
    imageFrame: 'magazine-border',
    dividerStyle: 'asterisk',
    autoNumberHeadings: false,
    showHeaderMeta: false,
    indent: true,
  },
];

export function recommendThemeForStyleMode(mode?: StoryStyleMode): WeChatTheme {
  switch (mode) {
    case 'ai_tutorial':
      return 'tech-slate';
    case 'finance':
      return 'finance-navy';
    case 'practical_guide':
      return 'wechat-forest';
    case 'xianxia':
      return 'cinnabar-ink';
    case 'life_essay':
      return 'literary-clean';
    case 'micro_fantasy':
      return 'rose-editorial';
    case 'urban_realism':
    default:
      return 'warm-paper';
  }
}

export interface MarkdownBlock {
  type: 'code' | 'heading' | 'quote' | 'list' | 'table' | 'hr' | 'image_slot' | 'paragraph';
  text: string;
  rows?: string[][];
  slotIndex?: number;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sanitizeImgSrc(rawUrl: string): string {
  const resolved = withBasePath((rawUrl || '').trim());
  if (!resolved) return '';
  if (
    resolved.startsWith('https://') ||
    resolved.startsWith('http://') ||
    resolved.startsWith('/') ||
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(resolved)
  ) {
    return escapeHtml(resolved);
  }
  return '';
}

export interface WeChatHtmlOptions {
  /**
   * When true, omits the in-body <h1> title & author block because WeChat's
   * Official Account draft API renders title and author natively above content.
   */
  forWeChatApi?: boolean;
}

export interface WeChatReadabilityMetrics {
  titleLen: number;
  titleStatus: 'empty' | 'ideal' | 'warn' | 'over';
  firstParagraphLen: number;
  firstParagraphOk: boolean;
  paragraphCount: number;
  longParagraphCount: number;
  headingCount: number;
  boldCount: number;
  wordCount: number;
  estimatedReadMin: number;
}

export function analyzeWeChatReadability(content: string, title: string): WeChatReadabilityMetrics {
  const trimmedTitle = (title || '').trim();
  const titleLen = trimmedTitle.length;
  const titleStatus: WeChatReadabilityMetrics['titleStatus'] =
    titleLen === 0 ? 'empty' : titleLen <= 24 ? 'ideal' : titleLen <= 32 ? 'warn' : 'over';

  const blocks = parseMarkdownBlocks(content || '');
  const paragraphs = blocks.filter((b) => b.type === 'paragraph');
  const firstParagraphLen = paragraphs[0]?.text.replace(/\s+/g, '').length || 0;
  const longParagraphCount = paragraphs.filter((p) => p.text.replace(/\s+/g, '').length > 110).length;
  const headingCount = blocks.filter((b) => b.type === 'heading').length;
  const boldMatches = (content || '').match(/\*\*[^*]+\*\*/g);
  const boldCount = boldMatches ? boldMatches.length : 0;
  const wordCount = (content || '').replace(/\s+/g, '').length;
  const estimatedReadMin = Math.max(1, Math.round(wordCount / 360));

  return {
    titleLen,
    titleStatus,
    firstParagraphLen,
    firstParagraphOk: firstParagraphLen > 0 && firstParagraphLen <= 85,
    paragraphCount: paragraphs.length,
    longParagraphCount,
    headingCount,
    boldCount,
    wordCount,
    estimatedReadMin,
  };
}

interface FootnoteLink {
  index: number;
  label: string;
  url: string;
}

function renderInlineMarkdown(
  text: string,
  accentColor: string,
  footnotes: FootnoteLink[]
): string {
  // Extract markdown links first so URLs aren't mangled by emphasis regexes
  const linkPlaceholders: string[] = [];
  const withLinkTokens = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label, url) => {
    const existing = footnotes.find((f) => f.url === url);
    let idx: number;
    if (existing) {
      idx = existing.index;
    } else {
      idx = footnotes.length + 1;
      footnotes.push({ index: idx, label, url });
    }
    const token = `__WECHAT_LINK_${linkPlaceholders.length}__`;
    linkPlaceholders.push(
      `<span style="color: ${accentColor}; border-bottom: 1px dashed ${accentColor};">${escapeHtml(
        label
      )}</span><sup style="color: ${accentColor}; font-size: 11px; margin-left: 2px;">[${idx}]</sup>`
    );
    return token;
  });

  let html = escapeHtml(withLinkTokens);
  html = html
    .replace(
      /`([^`]+)`/g,
      '<code style="background-color: rgba(0,0,0,0.06); padding: 2px 5px; border-radius: 3px; font-family: Menlo, Monaco, Consolas, monospace; font-size: 0.9em;">$1</code>'
    )
    .replace(/\*\*(.+?)\*\*/g, `<strong style="font-weight: 700; color: ${accentColor};">$1</strong>`)
    .replace(/~~(.+?)~~/g, '<del style="color: #888888; text-decoration: line-through;">$1</del>')
    .replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '<em style="font-style: italic;">$1</em>');

  linkPlaceholders.forEach((rendered, i) => {
    html = html.replace(`__WECHAT_LINK_${i}__`, rendered);
  });

  return html;
}

export function parseMarkdownBlocks(content: string): MarkdownBlock[] {
  const rawLines = (content || '').split('\n');
  const blocks: MarkdownBlock[] = [];
  let inCodeBlock = false;
  let codeLines: string[] = [];

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      if (!inCodeBlock) {
        inCodeBlock = true;
        codeLines = [];
      } else {
        inCodeBlock = false;
        blocks.push({ type: 'code', text: codeLines.join('\n') });
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(line);
      continue;
    }

    if (!trimmed) continue;

    // Explicit illustration placeholder: [插图1] or [插图 2]
    const slotMatch = /^\[插图\s*(\d+)\]$/.exec(trimmed);
    if (slotMatch) {
      blocks.push({
        type: 'image_slot',
        text: trimmed,
        slotIndex: Math.max(0, parseInt(slotMatch[1], 10) - 1),
      });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr', text: '' });
      continue;
    }

    // Markdown Table detection
    if (trimmed.includes('|') && i + 1 < rawLines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(rawLines[i + 1])) {
      const parseRow = (rowLine: string) =>
        rowLine
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((cell) => cell.trim());

      const rows: string[][] = [parseRow(trimmed)];
      i += 2; // skip header & separator
      while (i < rawLines.length && rawLines[i].trim().includes('|')) {
        rows.push(parseRow(rawLines[i]));
        i++;
      }
      i--; // compensate outer loop increment
      blocks.push({ type: 'table', text: '', rows });
      continue;
    }

    if (/^#{1,3}\s+/.test(trimmed)) {
      blocks.push({ type: 'heading', text: trimmed.replace(/^#{1,3}\s+/, '') });
    } else if (trimmed.startsWith('>')) {
      blocks.push({ type: 'quote', text: trimmed.replace(/^>\s*/, '') });
    } else if (/^([-*]|\d+\.)\s+/.test(trimmed)) {
      blocks.push({ type: 'list', text: trimmed });
    } else {
      blocks.push({ type: 'paragraph', text: trimmed });
    }
  }

  // Close unclosed code fence gracefully
  if (inCodeBlock && codeLines.length > 0) {
    blocks.push({ type: 'code', text: codeLines.join('\n') });
  }

  return blocks;
}

export function generateWeChatInlineHtml(
  project: StoryProject,
  options?: WeChatHtmlOptions
): string {
  const settings = project.layoutSettings;
  const draft = project.storyDraft;
  const illustrations = project.illustrations || [];
  const currentTheme = WECHAT_THEMES[settings.theme] || WECHAT_THEMES['warm-paper'];
  const layoutFormat: WeChatLayoutFormat = settings.layoutFormat || 'classic-book';
  const formatMeta =
    WECHAT_LAYOUT_FORMATS.find((f) => f.id === layoutFormat) || WECHAT_LAYOUT_FORMATS[0];
  const imageFrame: WeChatImageFrame = settings.imageFrame || formatMeta.recommendedFrame;
  const autoNumberHeadings =
    settings.autoNumberHeadings !== undefined
      ? settings.autoNumberHeadings
      : formatMeta.defaultAutoNumber;
  const showHeaderMeta = settings.showHeaderMeta ?? layoutFormat !== 'classic-book';

  const wordCount = draft.wordCount || (draft.content || '').replace(/\s+/g, '').length;
  const readMin = Math.max(1, Math.round(wordCount / 360));
  const accent2 = currentTheme.secondaryAccent || currentTheme.primaryAccent;

  let dividerHtml = '';
  if (settings.dividerStyle === 'hairline') {
    dividerHtml = `<div style="text-align: center; margin: 28px auto; width: 60px; height: 1px; background-color: ${currentTheme.dividerColor};"></div>`;
  } else if (settings.dividerStyle === 'asterisk') {
    dividerHtml = `<div style="text-align: center; margin: 28px auto; color: ${currentTheme.primaryAccent}; font-size: 14px; letter-spacing: 6px;">* * *</div>`;
  } else if (settings.dividerStyle === 'diamond') {
    dividerHtml = `<div style="text-align: center; margin: 28px auto; color: ${currentTheme.primaryAccent}; font-size: 12px; letter-spacing: 4px;">◆ ◆ ◆</div>`;
  } else if (settings.dividerStyle === 'dots') {
    dividerHtml = `<div style="text-align: center; margin: 28px auto; color: ${currentTheme.primaryAccent}; font-size: 16px; letter-spacing: 10px; opacity: 0.75;">· · ·</div>`;
  } else if (settings.dividerStyle === 'wave') {
    dividerHtml = `<div style="text-align: center; margin: 28px auto; color: ${currentTheme.primaryAccent}; font-size: 13px; letter-spacing: 6px; opacity: 0.8;">〰 〰 〰</div>`;
  }

  const renderHeadingHtml = (renderedText: string, headingIndex: number): string => {
    const numStr = String(headingIndex).padStart(2, '0');
    const baseFont = `font-family: ${currentTheme.fontFamily}; line-height: 1.45;`;

    if (layoutFormat === 'numbered-magazine') {
      return `
        <section style="margin: 34px 0 16px 0; padding-bottom: 10px; border-bottom: 1px solid ${currentTheme.dividerColor};">
          ${
            autoNumberHeadings
              ? `<div style="font-size: 26px; font-weight: 800; color: ${currentTheme.primaryAccent}; opacity: 0.28; line-height: 1; font-family: Georgia, serif; letter-spacing: 1px; margin-bottom: -4px;">${numStr}</div>`
              : ''
          }
          <h2 style="font-size: 18px; font-weight: bold; color: ${currentTheme.textColor}; ${baseFont} margin: 0; letter-spacing: 0.5px;">
            <span style="color: ${currentTheme.primaryAccent}; margin-right: 6px;">▍</span>${renderedText}
          </h2>
        </section>
      `;
    }

    if (layoutFormat === 'card-digest') {
      return `
        <section style="margin: 30px 0 14px 0; background-color: ${currentTheme.quoteBg}; border-radius: 8px; padding: 10px 14px; border-left: 4px solid ${currentTheme.primaryAccent};">
          <h2 style="font-size: 16px; font-weight: bold; color: ${currentTheme.textColor}; ${baseFont} margin: 0;">
            ${
              autoNumberHeadings
                ? `<span style="display: inline-block; background-color: ${currentTheme.primaryAccent}; color: #FFFFFF; font-size: 12px; font-family: Menlo, Monaco, monospace; padding: 1px 7px; border-radius: 4px; margin-right: 8px; vertical-align: 1px;">${numStr}</span>`
                : ''
            }<span>${renderedText}</span>
          </h2>
        </section>
      `;
    }

    if (layoutFormat === 'newspaper-column') {
      return `
        <section style="margin: 32px 0 16px 0; border-bottom: 2px solid ${currentTheme.primaryAccent};">
          <h2 style="font-size: 15px; font-weight: bold; ${baseFont} margin: 0; display: inline-block; background-color: ${currentTheme.primaryAccent}; color: #FFFFFF; padding: 5px 14px; letter-spacing: 1px;">
            ${autoNumberHeadings ? `${numStr} · ` : ''}${renderedText}
          </h2>
        </section>
      `;
    }

    if (layoutFormat === 'minimal-journal') {
      return `
        <section style="margin: 32px 0 16px 0; text-align: center;">
          <h2 style="font-size: 16px; font-weight: bold; color: ${currentTheme.primaryAccent}; ${baseFont} margin: 0; letter-spacing: 1.5px; display: inline-block; padding: 4px 14px; border-top: 1px dashed ${currentTheme.dividerColor}; border-bottom: 1px dashed ${currentTheme.dividerColor};">
            ✦ ${autoNumberHeadings ? `${numStr} · ` : ''}${renderedText} ✦
          </h2>
        </section>
      `;
    }

    if (layoutFormat === 'tech-doc') {
      return `
        <section style="margin: 30px 0 14px 0; padding: 6px 12px; background-color: ${currentTheme.quoteBg}; border-left: 3px solid ${currentTheme.primaryAccent}; border-radius: 0 4px 4px 0;">
          <h2 style="font-size: 16px; font-weight: bold; color: ${currentTheme.textColor}; ${baseFont} margin: 0;">
            <span style="color: ${currentTheme.primaryAccent}; font-family: Menlo, Monaco, Consolas, monospace; font-size: 14px; margin-right: 8px;">##${autoNumberHeadings ? ` ${numStr}` : ''}</span>${renderedText}
          </h2>
        </section>
      `;
    }

    // classic-book: respects theme's native heading style + optional numbering
    const prefix = autoNumberHeadings
      ? `<span style="font-family: Georgia, serif; opacity: 0.75; margin-right: 6px;">${numStr}.</span>`
      : '';
    switch (currentTheme.headingStyle) {
      case 'accent-bar':
        return `<h2 style="font-size: 17px; font-weight: bold; color: ${currentTheme.textColor}; ${baseFont} margin: 28px 0 14px 0; padding-left: 11px; border-left: 4px solid ${currentTheme.primaryAccent};">${prefix}${renderedText}</h2>`;
      case 'editorial-border':
        return `<h2 style="font-size: 18px; font-weight: bold; color: ${currentTheme.primaryAccent}; ${baseFont} margin: 28px 0 14px 0; padding-bottom: 8px; border-bottom: 1px solid ${currentTheme.dividerColor}; letter-spacing: 0.5px;">${prefix}${renderedText}</h2>`;
      case 'centered-ornament':
        return `<h2 style="font-size: 17px; font-weight: bold; color: ${currentTheme.primaryAccent}; ${baseFont} margin: 30px 0 16px 0; text-align: center; letter-spacing: 1px;"><span style="display: inline-block; padding: 0 12px; border-bottom: 1px solid ${currentTheme.dividerColor}; padding-bottom: 6px;">${prefix}${renderedText}</span></h2>`;
      case 'terminal-badge':
        return `<h2 style="font-size: 16px; font-weight: bold; color: ${currentTheme.primaryAccent}; ${baseFont} margin: 28px 0 14px 0;"><span style="display: inline-block; background-color: ${currentTheme.quoteBg}; color: ${currentTheme.primaryAccent}; border-left: 3px solid ${currentTheme.primaryAccent}; padding: 5px 12px; border-radius: 0 4px 4px 0;">${prefix}${renderedText}</span></h2>`;
      case 'gold-rule':
        return `<h2 style="font-size: 17px; font-weight: bold; color: ${currentTheme.primaryAccent}; ${baseFont} margin: 28px 0 14px 0; padding-bottom: 7px; border-bottom: 2px solid ${accent2};">${prefix}${renderedText}</h2>`;
      case 'seal-title':
        return `<h2 style="font-size: 17px; font-weight: bold; color: ${currentTheme.primaryAccent}; ${baseFont} margin: 30px 0 16px 0; text-align: center; letter-spacing: 1.5px;"><span style="color: ${currentTheme.primaryAccent}; opacity: 0.7; margin-right: 8px;">「</span>${prefix}${renderedText}<span style="color: ${currentTheme.primaryAccent}; opacity: 0.7; margin-left: 8px;">」</span></h2>`;
      case 'soft-tint':
        return `<h2 style="font-size: 17px; font-weight: bold; color: ${currentTheme.primaryAccent}; ${baseFont} margin: 28px 0 14px 0;"><span style="display: inline-block; background-color: ${currentTheme.quoteBg}; padding: 4px 12px; border-radius: 4px;">${prefix}${renderedText}</span></h2>`;
      case 'underline-short':
      default:
        return `<h2 style="font-size: 18px; font-weight: bold; color: ${currentTheme.primaryAccent}; ${baseFont} margin: 28px 0 14px 0;"><span>${prefix}${renderedText}</span><span style="display: block; width: 32px; height: 2px; background-color: ${currentTheme.primaryAccent}; margin-top: 6px; opacity: 0.65;"></span></h2>`;
    }
  };

  const renderQuoteHtml = (renderedText: string): string => {
    const base = `color: ${currentTheme.textColor}; font-size: 14px; line-height: 1.85; font-family: ${currentTheme.fontFamily};`;

    if (layoutFormat === 'numbered-magazine') {
      return `
        <blockquote style="margin: 24px 0; padding: 14px 18px 16px 18px; background-color: ${currentTheme.quoteBg}; border-radius: 4px; ${base}">
          <div style="font-size: 30px; line-height: 1; color: ${currentTheme.primaryAccent}; opacity: 0.45; font-family: Georgia, serif; margin-bottom: 4px;">“</div>
          <p style="margin: 0; font-style: italic;">${renderedText}</p>
        </blockquote>
      `;
    }

    if (layoutFormat === 'card-digest') {
      return `
        <blockquote style="margin: 20px 0; padding: 14px 16px; background-color: ${currentTheme.quoteBg}; border: 1px solid ${currentTheme.dividerColor}; border-radius: 10px; ${base}">
          <p style="margin: 0 0 6px 0; font-size: 12px; font-weight: bold; color: ${currentTheme.primaryAccent}; letter-spacing: 0.5px;">✦ 核心要点</p>
          <p style="margin: 0;">${renderedText}</p>
        </blockquote>
      `;
    }

    if (layoutFormat === 'newspaper-column') {
      return `
        <blockquote style="margin: 24px 10px; padding: 14px 16px; border-top: 2px solid ${currentTheme.primaryAccent}; border-bottom: 1px solid ${currentTheme.primaryAccent}; text-align: center; ${base}">
          <p style="margin: 0; font-size: 15px; font-weight: 500; color: ${currentTheme.primaryAccent};">${renderedText}</p>
        </blockquote>
      `;
    }

    if (layoutFormat === 'minimal-journal') {
      return `
        <blockquote style="margin: 22px 0; padding: 14px 16px; background-color: ${currentTheme.quoteBg}; border: 1px dashed ${currentTheme.quoteBorder}; border-radius: 8px; ${base}">
          <p style="margin: 0;">${renderedText}</p>
        </blockquote>
      `;
    }

    if (layoutFormat === 'tech-doc') {
      return `
        <blockquote style="margin: 20px 0; padding: 12px 16px; background-color: ${currentTheme.quoteBg}; border-left: 4px solid ${currentTheme.primaryAccent}; border-radius: 0 6px 6px 0; ${base}">
          <p style="margin: 0 0 4px 0; font-size: 11px; font-weight: bold; font-family: Menlo, Monaco, Consolas, monospace; color: ${currentTheme.primaryAccent}; letter-spacing: 1px;">NOTE // 提示</p>
          <p style="margin: 0;">${renderedText}</p>
        </blockquote>
      `;
    }

    switch (currentTheme.quoteStyle) {
      case 'soft-card':
        return `<blockquote style="margin: 20px 0; padding: 14px 16px; background-color: ${currentTheme.quoteBg}; border-radius: 8px; border: 1px solid ${currentTheme.dividerColor}; ${base}">${renderedText}</blockquote>`;
      case 'top-bottom-rule':
        return `<blockquote style="margin: 22px 0; padding: 12px 14px; background-color: ${currentTheme.quoteBg}; border-top: 1px solid ${currentTheme.quoteBorder}; border-bottom: 1px solid ${currentTheme.quoteBorder}; ${base}">${renderedText}</blockquote>`;
      case 'editorial-indent':
        return `<blockquote style="margin: 20px 0; padding: 8px 16px; border-left: 2px solid ${currentTheme.quoteBorder}; color: #52525B; font-size: 14px; line-height: 1.8; font-family: ${currentTheme.fontFamily};">${renderedText}</blockquote>`;
      case 'left-bar':
      default:
        return `<blockquote style="margin: 18px 0; padding: 12px 16px; background-color: ${currentTheme.quoteBg}; border-left: 3px solid ${currentTheme.quoteBorder}; ${base}">${renderedText}</blockquote>`;
    }
  };

  const renderListHtml = (rawListLine: string): string => {
    const cleanText = rawListLine.replace(/^([-*]|\d+\.)\s+/, '');
    const rendered = renderInlineMarkdown(cleanText, currentTheme.primaryAccent, footnotes);
    const numPrefixMatch = /^(\d+\.)\s+/.exec(rawListLine);

    if (layoutFormat === 'card-digest') {
      const marker = numPrefixMatch ? numPrefixMatch[1].replace('.', '') : '✓';
      return `
        <div style="margin: 0 0 10px 0; padding: 10px 12px; background-color: ${currentTheme.quoteBg}; border-radius: 6px; font-size: ${settings.fontSize}; line-height: ${settings.lineHeight}; color: ${currentTheme.textColor}; font-family: ${currentTheme.fontFamily};">
          <span style="display: inline-block; min-width: 18px; text-align: center; font-size: 11px; font-weight: bold; color: #FFFFFF; background-color: ${currentTheme.primaryAccent}; border-radius: 4px; padding: 0 4px; margin-right: 8px; vertical-align: 1px;">${marker}</span>${rendered}
        </div>
      `;
    }

    if (layoutFormat === 'tech-doc') {
      const marker = numPrefixMatch ? numPrefixMatch[1] : '▸';
      return `<p style="font-size: ${settings.fontSize}; line-height: ${settings.lineHeight}; color: ${currentTheme.textColor}; font-family: ${currentTheme.fontFamily}; margin: 0 0 10px 0; padding-left: 8px;"><span style="color: ${currentTheme.primaryAccent}; font-family: Menlo, Monaco, monospace; font-weight: bold; margin-right: 8px;">${marker}</span>${rendered}</p>`;
    }

    const bullet =
      numPrefixMatch?.[1] ||
      (layoutFormat === 'newspaper-column'
        ? '▪'
        : layoutFormat === 'minimal-journal'
        ? '◦'
        : '•');
    return `<p style="font-size: ${settings.fontSize}; line-height: ${settings.lineHeight}; color: ${currentTheme.textColor}; font-family: ${currentTheme.fontFamily}; margin: 0 0 10px 0; padding-left: 10px;"><span style="color: ${currentTheme.primaryAccent}; font-weight: bold; margin-right: 7px;">${bullet}</span>${rendered}</p>`;
  };

  const renderCodeHtml = (codeText: string): string => {
    if (layoutFormat === 'tech-doc') {
      return `
        <section style="margin: 20px 0; border-radius: 8px; overflow: hidden; background-color: #18181B; border: 1px solid #27272A;">
          <div style="padding: 8px 12px; background-color: #27272A; font-size: 11px; color: #A1A1AA; font-family: Menlo, Monaco, Consolas, monospace; letter-spacing: 1px;">
            <span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background-color: #FF5F56; margin-right: 5px;"></span>
            <span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background-color: #FFBD2E; margin-right: 5px;"></span>
            <span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background-color: #27C93F; margin-right: 10px;"></span>
            CODE
          </div>
          <pre style="background-color: #18181B; color: #F4F4F5; padding: 14px 16px; font-size: 13px; line-height: 1.65; overflow-x: auto; font-family: Menlo, Monaco, Consolas, monospace; margin: 0; white-space: pre-wrap; word-break: break-word;">${escapeHtml(codeText)}</pre>
        </section>
      `;
    }
    return `<pre style="background-color: #1E1E1E; color: #F4F4F5; padding: 14px 16px; border-radius: 6px; font-size: 13px; line-height: 1.6; overflow-x: auto; font-family: Menlo, Monaco, Consolas, monospace; margin: 18px 0; white-space: pre-wrap; word-break: break-word;">${escapeHtml(codeText)}</pre>`;
  };

  const coverImage = illustrations.find((ill) => ill.type === 'cover');
  let coverHtml = '';
  const safeCoverSrc = coverImage?.generatedImageUrl ? sanitizeImgSrc(coverImage.generatedImageUrl) : '';
  if (settings.showCoverInBody && safeCoverSrc) {
    coverHtml = `
      <div style="margin: 0 0 24px 0; text-align: center;">
        <img src="${safeCoverSrc}" style="max-width: 100%; width: 100%; border-radius: 6px; display: block; margin: 0 auto;" alt="封面图" />
      </div>
    `;
  }

  const blocks = parseMarkdownBlocks(draft.content || '');
  const articleIllustrations = illustrations.filter((ill) => ill.type === 'article' && ill.generatedImageUrl);
  const footnotes: FootnoteLink[] = [];

  // Track which illustrations were explicitly placed via [插图N] placeholders
  const placedIndices = new Set<number>();
  blocks.forEach((b) => {
    if (b.type === 'image_slot' && b.slotIndex !== undefined && b.slotIndex < articleIllustrations.length) {
      placedIndices.add(b.slotIndex);
    }
  });

  // Compute target block indices for remaining inline illustrations
  const insertionMap = new Map<number, number[]>();
  const nonSlotCount = blocks.length;
  articleIllustrations.forEach((ill, illIdx) => {
    if (placedIndices.has(illIdx)) return;
    let targetIdx: number;
    if (typeof ill.insertAfterBlock === 'number' && ill.insertAfterBlock >= 0) {
      targetIdx = Math.min(Math.max(0, nonSlotCount - 1), ill.insertAfterBlock);
    } else if (nonSlotCount <= 4) {
      targetIdx = Math.min(nonSlotCount - 1, illIdx + 1);
    } else {
      const ratio = (illIdx + 1) / (articleIllustrations.length + 1);
      targetIdx = Math.max(0, Math.min(nonSlotCount - 1, Math.floor(nonSlotCount * ratio)));
    }
    const list = insertionMap.get(targetIdx) || [];
    list.push(illIdx);
    insertionMap.set(targetIdx, list);
  });

  const renderIllustrationHtml = (illIdx: number) => {
    const ill = articleIllustrations[illIdx];
    const safeSrc = ill?.generatedImageUrl ? sanitizeImgSrc(ill.generatedImageUrl) : '';
    if (!ill || !safeSrc) return '';
    const figNum = String(illIdx + 1).padStart(2, '0');
    const caption = escapeHtml(ill.sceneDescription);

    if (imageFrame === 'magazine-border') {
      return `
        <section style="margin: 26px 0; padding: 8px; border: 1px solid ${currentTheme.dividerColor}; background-color: ${currentTheme.containerBg};">
          <img src="${safeSrc}" style="max-width: 100%; width: 100%; display: block; margin: 0 auto;" alt="${caption}" />
          <p style="font-size: 12px; color: #666666; margin: 8px 2px 2px 2px; text-align: left; font-family: ${currentTheme.fontFamily}; line-height: 1.5;">
            <strong style="color: ${currentTheme.primaryAccent}; font-family: Georgia, serif; margin-right: 6px;">图 ${figNum}</strong>${caption}
          </p>
        </section>
      `;
    }

    if (imageFrame === 'polaroid') {
      return `
        <section style="margin: 28px auto; max-width: 96%; padding: 10px 10px 20px 10px; background-color: #FFFFFF; border: 1px solid #E5E7EB; box-shadow: 0 4px 14px rgba(0,0,0,0.06); text-align: center;">
          <img src="${safeSrc}" style="max-width: 100%; width: 100%; display: block; margin: 0 auto;" alt="${caption}" />
          <p style="font-size: 12px; color: #78716C; margin: 12px 6px 0 6px; font-style: italic; font-family: ${currentTheme.fontFamily}; line-height: 1.5;">${caption}</p>
        </section>
      `;
    }

    if (imageFrame === 'soft-shadow') {
      return `
        <section style="margin: 26px 0; border-radius: 10px; overflow: hidden; border: 1px solid ${currentTheme.dividerColor}; box-shadow: 0 3px 10px rgba(0,0,0,0.05); background-color: ${currentTheme.quoteBg};">
          <img src="${safeSrc}" style="max-width: 100%; width: 100%; display: block; margin: 0 auto;" alt="${caption}" />
          <p style="font-size: 12px; color: #666666; margin: 0; padding: 9px 12px; text-align: center; font-family: ${currentTheme.fontFamily}; line-height: 1.5;">${caption}</p>
        </section>
      `;
    }

    return `
      <div style="margin: 24px 0; text-align: center;">
        <img src="${safeSrc}" style="max-width: 100%; width: 100%; border-radius: 6px; display: block; margin: 0 auto;" alt="${caption}" />
        <p style="font-size: 12px; color: #888888; margin-top: 8px; font-family: ${currentTheme.fontFamily};">${caption}</p>
      </div>
    `;
  };

  let headingCounter = 0;

  const contentHtml = blocks
    .map((block, bIdx) => {
      let blockHtml = '';
      if (block.type === 'image_slot' && block.slotIndex !== undefined) {
        blockHtml = renderIllustrationHtml(block.slotIndex);
      } else if (block.type === 'hr') {
        blockHtml =
          dividerHtml ||
          `<div style="text-align: center; margin: 24px auto; width: 60px; height: 1px; background-color: ${currentTheme.dividerColor};"></div>`;
      } else if (block.type === 'code') {
        blockHtml = renderCodeHtml(block.text);
      } else if (block.type === 'heading') {
        headingCounter++;
        blockHtml = renderHeadingHtml(
          renderInlineMarkdown(block.text, currentTheme.primaryAccent, footnotes),
          headingCounter
        );
      } else if (block.type === 'quote') {
        blockHtml = renderQuoteHtml(renderInlineMarkdown(block.text, currentTheme.primaryAccent, footnotes));
      } else if (block.type === 'list') {
        blockHtml = renderListHtml(block.text);
      } else if (block.type === 'table' && block.rows && block.rows.length > 0) {
        const [headerRow, ...bodyRows] = block.rows;
        const thead = `<tr>${headerRow
          .map(
            (cell) =>
              `<th style="border: 1px solid ${currentTheme.dividerColor}; background-color: ${currentTheme.quoteBg}; padding: 8px 10px; text-align: left; font-size: 13px; font-weight: bold; color: ${currentTheme.textColor};">${renderInlineMarkdown(cell, currentTheme.primaryAccent, footnotes)}</th>`
          )
          .join('')}</tr>`;
        const tbody = bodyRows
          .map(
            (row) =>
              `<tr>${row
                .map(
                  (cell) =>
                    `<td style="border: 1px solid ${currentTheme.dividerColor}; padding: 8px 10px; font-size: 13px; color: ${currentTheme.textColor};">${renderInlineMarkdown(cell, currentTheme.primaryAccent, footnotes)}</td>`
                )
                .join('')}</tr>`
          )
          .join('');
        blockHtml = `<table style="width: 100%; border-collapse: collapse; margin: 18px 0; font-family: ${currentTheme.fontFamily};"><thead>${thead}</thead><tbody>${tbody}</tbody></table>`;
      } else {
        const indentStyle = settings.indent ? 'text-indent: 2em;' : 'text-indent: 0;';
        const paraBottom = layoutFormat === 'minimal-journal' ? '20px' : '16px';
        blockHtml = `<p style="font-size: ${settings.fontSize}; line-height: ${settings.lineHeight}; color: ${currentTheme.textColor}; font-family: ${currentTheme.fontFamily}; text-align: justify; letter-spacing: 0.5px; margin: 0 0 ${paraBottom} 0; ${indentStyle}">${renderInlineMarkdown(block.text, currentTheme.primaryAccent, footnotes)}</p>`;
      }

      const autoIlls = insertionMap.get(bIdx);
      if (autoIlls) {
        autoIlls.forEach((illIdx) => {
          blockHtml += renderIllustrationHtml(illIdx);
        });
      }

      if (bIdx === Math.floor(blocks.length / 2) && settings.dividerStyle !== 'none' && block.type !== 'hr') {
        blockHtml += dividerHtml;
      }

      return blockHtml;
    })
    .join('\n');

  const footnotesHtml =
    footnotes.length > 0
      ? `
      <div style="margin: 28px 0 16px 0; padding: 14px 16px; background-color: ${currentTheme.quoteBg}; border-radius: 6px; font-family: ${currentTheme.fontFamily};">
        <p style="margin: 0 0 8px 0; font-size: 12px; font-weight: bold; color: ${currentTheme.primaryAccent};">参考链接（公众号外链转脚注）</p>
        ${footnotes
          .map(
            (f) =>
              `<p style="margin: 4px 0; font-size: 11px; color: #666666; line-height: 1.5; word-break: break-all;">[${f.index}] ${escapeHtml(f.label)}：${escapeHtml(f.url)}</p>`
          )
          .join('')}
      </div>
    `
      : '';

  const audit = project.publishAudit;
  let footerHtml = '';
  if (audit?.interactiveQuestion) {
    footerHtml = `
      <div style="margin: 32px 0 20px 0; padding: 18px 20px; background-color: ${currentTheme.quoteBg}; border-left: 3px solid ${currentTheme.primaryAccent}; border-radius: 0 6px 6px 0;">
        <p style="margin: 0; font-size: 14px; font-weight: bold; color: ${currentTheme.primaryAccent}; font-family: ${currentTheme.fontFamily};">✦ 读者互动：</p>
        <p style="margin: 8px 0 0 0; font-size: 14px; line-height: 1.8; color: ${currentTheme.textColor}; font-family: ${currentTheme.fontFamily};">${escapeHtml(audit.interactiveQuestion)}</p>
      </div>
    `;
  }

  const disclaimerMap: Record<string, string> = {
    finance:
      '声明：本文为个人理财观察与财商故事分享，所涉金额与案例仅供讨论，不构成任何具体投资建议，市场有风险，决策需谨慎。',
    ai_tutorial:
      '声明：本文工作流及提示词均基于撰稿时实测流程整理，AI模型输出具有一定随机性，请根据实际业务场景校验结果并注意隐私脱敏。',
  };
  const disclaimerText =
    disclaimerMap[project.styleMode || 'urban_realism'] ||
    '声明：本文系基于真实社会热点及人物见闻进行小说化艺术创作，人物与部分场景系虚构脱敏处理。';

  const disclaimerHtml = `
    <div style="margin-top: 28px; padding-top: 16px; border-top: 1px dashed ${currentTheme.dividerColor}; text-align: center;">
      <p style="font-size: 11px; color: #999999; line-height: 1.6; margin: 0; font-family: ${currentTheme.fontFamily};">
        ${disclaimerText}
      </p>
    </div>
  `;

  const renderMetaBarHtml = (): string => {
    if (!showHeaderMeta) return '';
    const authorEsc = escapeHtml(settings.authorName || '老陈');
    const accountEsc = escapeHtml(settings.accountName || '市井小说家');

    if (layoutFormat === 'newspaper-column') {
      return `
        <section style="margin-bottom: 20px; border-top: 2px solid ${currentTheme.primaryAccent}; border-bottom: 1px solid ${currentTheme.dividerColor}; padding: 8px 0; font-size: 12px; color: #666666; display: flex; justify-content: space-between; align-items: center;">
          <span style="color: ${currentTheme.primaryAccent}; font-weight: bold; letter-spacing: 1px;">${accountEsc} · 专栏</span>
          <span>全文约 ${wordCount} 字 · 阅读 ${readMin} 分钟</span>
        </section>
      `;
    }

    if (layoutFormat === 'card-digest') {
      return `
        <section style="margin-bottom: 22px; background-color: ${currentTheme.quoteBg}; border-top: 3px solid ${currentTheme.primaryAccent}; border-radius: 6px; padding: 12px 14px; font-size: 12px; color: #555555;">
          <div style="font-weight: bold; color: ${currentTheme.primaryAccent}; margin-bottom: 4px;">📌 阅读导览 · 全文 ${wordCount} 字（预计 ${readMin} 分钟）</div>
          <div style="color: #666666; line-height: 1.6;">作者：${authorEsc} · 出品：${accountEsc}</div>
        </section>
      `;
    }

    if (layoutFormat === 'tech-doc') {
      return `
        <section style="margin-bottom: 20px; padding: 10px 14px; background-color: ${currentTheme.quoteBg}; border-left: 3px solid ${currentTheme.primaryAccent}; font-family: Menlo, Monaco, Consolas, monospace; font-size: 11px; color: ${currentTheme.primaryAccent};">
          DOC // ${accountEsc} · ${wordCount} CHARS · ~${readMin} MIN READ
        </section>
      `;
    }

    if (layoutFormat === 'minimal-journal') {
      return `
        <section style="margin-bottom: 20px; text-align: center; font-size: 12px; color: #888888; letter-spacing: 1px;">
          <span style="color: ${currentTheme.primaryAccent};">✦</span>
          <span style="margin: 0 8px;">${accountEsc} · 约 ${readMin} 分钟慢读</span>
          <span style="color: ${currentTheme.primaryAccent};">✦</span>
        </section>
      `;
    }

    // numbered-magazine or classic-book with showHeaderMeta
    return `
      <section style="margin-bottom: 20px; padding-bottom: 10px; border-bottom: 1px solid ${currentTheme.dividerColor}; font-size: 12px; color: #78716C; display: flex; justify-content: space-between;">
        <span style="color: ${currentTheme.primaryAccent}; font-weight: 600;">${accountEsc}</span>
        <span>约 ${wordCount} 字 · ${readMin} 分钟阅读</span>
      </section>
    `;
  };

  const renderHeaderBlockHtml = (): string => {
    if (options?.forWeChatApi) {
      return renderMetaBarHtml();
    }
    const safeTitle = escapeHtml(draft.title || project.title);
    const authorEsc = escapeHtml(settings.authorName || '老陈');
    const accountEsc = escapeHtml(settings.accountName || '市井小说家');

    if (layoutFormat === 'newspaper-column') {
      return `
        <div style="margin-bottom: 22px; border-top: 3px solid ${currentTheme.primaryAccent}; border-bottom: 1px solid ${currentTheme.primaryAccent}; padding: 14px 0 12px 0;">
          <div style="font-size: 11px; color: ${currentTheme.primaryAccent}; font-weight: bold; letter-spacing: 2px; margin-bottom: 8px; display: flex; justify-content: space-between;">
            <span>${accountEsc}</span>
            <span>约 ${wordCount} 字 · ${readMin} 分钟</span>
          </div>
          <h1 style="font-size: 22px; font-weight: bold; line-height: 1.4; color: ${currentTheme.textColor}; margin: 0 0 8px 0;">${safeTitle}</h1>
          <div style="font-size: 12px; color: #777777;">文 / ${authorEsc}</div>
        </div>
      `;
    }

    if (layoutFormat === 'minimal-journal') {
      return `
        <div style="margin-bottom: 24px; text-align: center;">
          <div style="color: ${currentTheme.primaryAccent}; font-size: 14px; margin-bottom: 8px;">✦</div>
          <h1 style="font-size: 21px; font-weight: bold; line-height: 1.45; color: ${currentTheme.textColor}; margin: 0 0 10px 0; letter-spacing: 0.8px;">${safeTitle}</h1>
          <div style="font-size: 12px; color: #888888;">${authorEsc} · ${accountEsc} · ${readMin} 分钟慢读</div>
        </div>
      `;
    }

    return `
      <div style="margin-bottom: 20px;">
        <h1 style="font-size: 22px; font-weight: bold; line-height: 1.4; color: ${currentTheme.textColor}; margin: 0 0 12px 0; letter-spacing: 0.5px;">${safeTitle}</h1>
        <div style="font-size: 13px; color: #888888; display: flex; align-items: center; gap: 8px;">
          <span style="color: ${currentTheme.primaryAccent}; font-weight: 500;">${authorEsc}</span>
          <span>·</span>
          <span>${accountEsc}</span>
        </div>
      </div>
      ${renderMetaBarHtml()}
    `;
  };

  return `
<section style="background-color: ${currentTheme.containerBg}; padding: ${options?.forWeChatApi ? '16px 12px' : '24px 16px'}; max-width: 677px; margin: 0 auto; box-sizing: border-box; font-family: ${currentTheme.fontFamily};">
  ${renderHeaderBlockHtml()}

  ${coverHtml}

  <div style="margin-top: ${options?.forWeChatApi ? '4px' : '16px'};">
    ${contentHtml}
  </div>

  ${footnotesHtml}
  ${footerHtml}
  ${disclaimerHtml}
</section>
  `.trim();
}
