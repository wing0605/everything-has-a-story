import { StoryProject } from '../types/story';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderInlineMarkdown(text: string, accentColor: string): string {
  const escaped = escapeHtml(text);
  return escaped
    .replace(/\*\*(.+?)\*\*/g, `<strong style="font-weight: 700; color: ${accentColor};">$1</strong>`)
    .replace(/`([^`]+)`/g, '<code style="background-color: rgba(0,0,0,0.06); padding: 2px 5px; border-radius: 3px; font-family: monospace; font-size: 0.9em;">$1</code>');
}

export function generateWeChatInlineHtml(project: StoryProject): string {
  const settings = project.layoutSettings;
  const draft = project.storyDraft;
  const illustrations = project.illustrations || [];

  const themes = {
    'warm-paper': {
      bg: '#FBF9F2',
      containerBg: '#FFFFFF',
      textColor: '#292524',
      primaryAccent: '#B45309',
      quoteBg: '#F7F4EB',
      quoteBorder: '#D97706',
      dividerColor: '#E7E2D4',
      fontFamily: 'Noto Serif SC, Songti SC, STSong, Georgia, serif',
    },
    'magazine-mono': {
      bg: '#F8F9FA',
      containerBg: '#FFFFFF',
      textColor: '#1A1A1A',
      primaryAccent: '#000000',
      quoteBg: '#F3F4F6',
      quoteBorder: '#000000',
      dividerColor: '#E5E7EB',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Hiragino Sans GB", sans-serif',
    },
    'literary-clean': {
      bg: '#FDFBF7',
      containerBg: '#FFFFFF',
      textColor: '#334155',
      primaryAccent: '#0F766E',
      quoteBg: '#F0FDFA',
      quoteBorder: '#14B8A6',
      dividerColor: '#E2E8F0',
      fontFamily: 'Noto Serif SC, -apple-system, "PingFang SC", serif',
    },
  };

  const currentTheme = themes[settings.theme] || themes['warm-paper'];

  let dividerHtml = '';
  if (settings.dividerStyle === 'hairline') {
    dividerHtml = `<div style="text-align: center; margin: 28px auto; width: 60px; height: 1px; background-color: ${currentTheme.dividerColor};"></div>`;
  } else if (settings.dividerStyle === 'asterisk') {
    dividerHtml = `<div style="text-align: center; margin: 28px auto; color: ${currentTheme.primaryAccent}; font-size: 14px; letter-spacing: 6px;">* * *</div>`;
  } else if (settings.dividerStyle === 'diamond') {
    dividerHtml = `<div style="text-align: center; margin: 28px auto; color: ${currentTheme.primaryAccent}; font-size: 12px; letter-spacing: 4px;">◆ ◆ ◆</div>`;
  }

  const coverImage = illustrations.find((ill) => ill.type === 'cover');
  let coverHtml = '';
  if (settings.showCoverInBody && coverImage?.generatedImageUrl) {
    coverHtml = `
      <div style="margin: 0 0 24px 0; text-align: center;">
        <img src="${coverImage.generatedImageUrl}" style="max-width: 100%; width: 100%; border-radius: 6px; display: block; margin: 0 auto;" alt="封面图" />
      </div>
    `;
  }

  // Parse blocks including fenced code blocks (essential for AI Tutorial mode)
  const rawLines = (draft.content || '').split('\n');
  const blocks: { type: 'code' | 'heading' | 'quote' | 'list' | 'paragraph'; text: string }[] = [];
  let inCodeBlock = false;
  let codeLines: string[] = [];

  for (const line of rawLines) {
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

  const articleIllustrations = illustrations.filter((ill) => ill.type === 'article' && ill.generatedImageUrl);
  let illIndex = 0;

  const contentHtml = blocks
    .map((block, bIdx) => {
      let blockHtml = '';
      if (block.type === 'code') {
        blockHtml = `<pre style="background-color: #1E1E1E; color: #F4F4F5; padding: 14px 16px; border-radius: 6px; font-size: 13px; line-height: 1.6; overflow-x: auto; font-family: Menlo, Monaco, Consolas, monospace; margin: 18px 0; white-space: pre-wrap; word-break: break-word;">${escapeHtml(block.text)}</pre>`;
      } else if (block.type === 'heading') {
        blockHtml = `<h2 style="font-size: 18px; font-weight: bold; color: ${currentTheme.primaryAccent}; font-family: ${currentTheme.fontFamily}; margin: 26px 0 12px 0; line-height: 1.4;">${escapeHtml(block.text)}</h2>`;
      } else if (block.type === 'quote') {
        blockHtml = `<blockquote style="margin: 18px 0; padding: 12px 16px; background-color: ${currentTheme.quoteBg}; border-left: 3px solid ${currentTheme.quoteBorder}; color: ${currentTheme.textColor}; font-size: 14px; line-height: 1.75; font-family: ${currentTheme.fontFamily};">${renderInlineMarkdown(block.text, currentTheme.primaryAccent)}</blockquote>`;
      } else if (block.type === 'list') {
        blockHtml = `<p style="font-size: ${settings.fontSize}; line-height: ${settings.lineHeight}; color: ${currentTheme.textColor}; font-family: ${currentTheme.fontFamily}; margin: 0 0 10px 0; padding-left: 8px;">${renderInlineMarkdown(block.text, currentTheme.primaryAccent)}</p>`;
      } else {
        const indentStyle = settings.indent ? 'text-indent: 2em;' : 'text-indent: 0;';
        blockHtml = `<p style="font-size: ${settings.fontSize}; line-height: ${settings.lineHeight}; color: ${currentTheme.textColor}; font-family: ${currentTheme.fontFamily}; text-align: justify; letter-spacing: 0.5px; margin: 0 0 16px 0; ${indentStyle}">${renderInlineMarkdown(block.text, currentTheme.primaryAccent)}</p>`;
      }

      if ((bIdx === 3 || bIdx === 8) && illIndex < articleIllustrations.length) {
        const ill = articleIllustrations[illIndex++];
        blockHtml += `
          <div style="margin: 24px 0; text-align: center;">
            <img src="${ill.generatedImageUrl}" style="max-width: 100%; width: 100%; border-radius: 6px; display: block; margin: 0 auto;" alt="${escapeHtml(ill.sceneDescription)}" />
            <p style="font-size: 12px; color: #888888; margin-top: 8px; font-family: ${currentTheme.fontFamily};">${escapeHtml(ill.sceneDescription)}</p>
          </div>
        `;
      }

      if (bIdx === Math.floor(blocks.length / 2) && settings.dividerStyle !== 'none') {
        blockHtml += dividerHtml;
      }

      return blockHtml;
    })
    .join('\n');

  const audit = project.publishAudit;
  let footerHtml = '';
  if (audit?.interactiveQuestion) {
    footerHtml = `
      <div style="margin: 36px 0 20px 0; padding: 18px 20px; background-color: ${currentTheme.quoteBg}; border-left: 3px solid ${currentTheme.primaryAccent}; border-radius: 0 6px 6px 0;">
        <p style="margin: 0; font-size: 14px; font-weight: bold; color: ${currentTheme.primaryAccent}; font-family: ${currentTheme.fontFamily};">✦ 读者互动：</p>
        <p style="margin: 8px 0 0 0; font-size: 14px; line-height: 1.8; color: ${currentTheme.textColor}; font-family: ${currentTheme.fontFamily};">${escapeHtml(audit.interactiveQuestion)}</p>
      </div>
    `;
  }

  const disclaimerMap: Record<string, string> = {
    finance: '声明：本文为个人理财观察与财商故事分享，所涉金额与案例仅供讨论，不构成任何具体投资建议，市场有风险，决策需谨慎。',
    ai_tutorial: '声明：本文工作流及提示词均基于撰稿时实测流程整理，AI模型输出具有一定随机性，请根据实际业务场景校验结果并注意隐私脱敏。',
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

  return `
<section style="background-color: ${currentTheme.containerBg}; padding: 24px 16px; max-width: 677px; margin: 0 auto; box-sizing: border-box; font-family: ${currentTheme.fontFamily};">
  <div style="margin-bottom: 24px;">
    <h1 style="font-size: 22px; font-weight: bold; line-height: 1.4; color: ${currentTheme.textColor}; margin: 0 0 12px 0; letter-spacing: 0.5px;">${escapeHtml(draft.title || project.title)}</h1>
    <div style="font-size: 13px; color: #888888; display: flex; align-items: center; gap: 8px;">
      <span style="color: ${currentTheme.primaryAccent}; font-weight: 500;">${escapeHtml(settings.authorName || '老陈')}</span>
      <span>·</span>
      <span>${escapeHtml(settings.accountName || '市井小说家')}</span>
    </div>
  </div>

  ${coverHtml}

  <div style="margin-top: 16px;">
    ${contentHtml}
  </div>

  ${footerHtml}
  ${disclaimerHtml}
</section>
  `.trim();
}
