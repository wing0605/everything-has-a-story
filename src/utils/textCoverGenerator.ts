export interface TextCoverTemplate {
  id: string;
  name: string;
  bgStart: string;
  bgEnd: string;
  titleColor: string;
  subtitleColor: string;
  accentColor: string;
  badgeBg: string;
}

export const TEXT_COVER_TEMPLATES: TextCoverTemplate[] = [
  {
    id: 'warm_paper',
    name: '暖纸书卷',
    bgStart: '#FBF7EE',
    bgEnd: '#F2E8D5',
    titleColor: '#292524',
    subtitleColor: '#78716C',
    accentColor: '#B45309',
    badgeBg: 'rgba(180, 83, 9, 0.12)',
  },
  {
    id: 'deep_ocean',
    name: '深海极简',
    bgStart: '#0F172A',
    bgEnd: '#1E293B',
    titleColor: '#F8FAFC',
    subtitleColor: '#94A3B8',
    accentColor: '#F59E0B',
    badgeBg: 'rgba(245, 158, 11, 0.18)',
  },
  {
    id: 'mist_teal',
    name: '晨雾青绿',
    bgStart: '#F0FDFA',
    bgEnd: '#CCFBF1',
    titleColor: '#134E4A',
    subtitleColor: '#0F766E',
    accentColor: '#0D9488',
    badgeBg: 'rgba(13, 148, 136, 0.14)',
  },
  {
    id: 'sunset_amber',
    name: '日落暖橘',
    bgStart: '#7C2D12',
    bgEnd: '#C2410C',
    titleColor: '#FFFBEB',
    subtitleColor: '#FDE68A',
    accentColor: '#FCD34D',
    badgeBg: 'rgba(255, 251, 235, 0.16)',
  },
  {
    id: 'ink_minimal',
    name: '墨韵留白',
    bgStart: '#FAFAFA',
    bgEnd: '#E7E5E4',
    titleColor: '#18181B',
    subtitleColor: '#52525B',
    accentColor: '#18181B',
    badgeBg: 'rgba(24, 24, 27, 0.08)',
  },
];

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const chars = Array.from((text || '').trim());
  const lines: string[] = [];
  let current = '';

  for (const ch of chars) {
    const test = current + ch;
    if (ctx.measureText(test).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch;
      if (lines.length >= maxLines - 1) {
        // Fill last line with remaining text truncated gracefully
        break;
      }
    } else {
      current = test;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines.slice(0, maxLines);
}

/**
 * Generate a crisp 900x383 (2.35:1 WeChat Headliner Cover) image completely locally
 * using HTML5 Canvas — 0 API cost, works even with text-only API keys.
 */
export function renderTextCoverDataUrl(opts: {
  title: string;
  subtitle?: string;
  tag?: string;
  author?: string;
  templateId?: string;
}): string {
  const width = 900;
  const height = 383;
  const tpl =
    TEXT_COVER_TEMPLATES.find((t) => t.id === opts.templateId) || TEXT_COVER_TEMPLATES[0];

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // 1. Background gradient
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, tpl.bgStart);
  grad.addColorStop(1, tpl.bgEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // 2. Subtle decorative circle glow
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = tpl.accentColor;
  ctx.beginPath();
  ctx.arc(width - 90, 70, 180, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(100, height - 30, 130, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 3. Editorial hairline frame
  ctx.strokeStyle = tpl.accentColor;
  ctx.globalAlpha = 0.25;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(24, 24, width - 48, height - 48);
  ctx.globalAlpha = 1;

  // 4. Category tag pill (top-left)
  const tagText = (opts.tag || '公众号精选').trim().slice(0, 12);
  ctx.font = '600 18px "PingFang SC", "Microsoft YaHei", sans-serif';
  const tagWidth = ctx.measureText(tagText).width + 28;
  ctx.fillStyle = tpl.badgeBg;
  ctx.beginPath();
  ctx.roundRect(56, 48, tagWidth, 34, 8);
  ctx.fill();

  ctx.fillStyle = tpl.accentColor;
  ctx.textBaseline = 'middle';
  ctx.fillText(tagText, 70, 65);

  // 5. Main Title (centered vertically in upper-middle safe area to avoid bottom 1/3 title mask)
  const cleanTitle = (opts.title || '未命名公众号文章').trim();
  const titleFontSize = cleanTitle.length > 20 ? 38 : 44;
  ctx.font = `700 ${titleFontSize}px "Noto Serif SC", "Songti SC", "Microsoft YaHei", serif`;
  ctx.fillStyle = tpl.titleColor;
  const lines = wrapTextLines(ctx, cleanTitle, width - 120, 2);

  const lineHeight = titleFontSize * 1.38;
  const startY = lines.length === 1 ? 168 : 146;
  lines.forEach((line, i) => {
    ctx.fillText(line, 56, startY + i * lineHeight);
  });

  // 6. Accent short rule
  const ruleY = startY + lines.length * lineHeight + 10;
  ctx.fillStyle = tpl.accentColor;
  ctx.fillRect(56, ruleY, 54, 4);

  // 7. Subtitle & Author
  if (opts.subtitle?.trim()) {
    ctx.font = '400 20px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = tpl.subtitleColor;
    const subLine = wrapTextLines(ctx, opts.subtitle.trim(), width - 120, 1)[0] || '';
    ctx.fillText(subLine, 56, ruleY + 34);
  }

  if (opts.author?.trim()) {
    ctx.font = '500 16px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = tpl.subtitleColor;
    ctx.textAlign = 'right';
    ctx.fillText(`文 / ${opts.author.trim()}`, width - 56, height - 48);
    ctx.textAlign = 'left';
  }

  return canvas.toDataURL('image/jpeg', 0.92);
}

export async function generateAndSaveTextCover(opts: {
  title: string;
  subtitle?: string;
  tag?: string;
  author?: string;
  templateId?: string;
}): Promise<string> {
  const dataUrl = renderTextCoverDataUrl(opts);
  if (!dataUrl) return '';
  try {
    const res = await fetch('/api/local/upload-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl, prefix: 'textcover' }),
    });
    const data = await res.json();
    if (data?.success && data.imageUrl) {
      return data.imageUrl;
    }
  } catch {
    // Fallback to DataURL
  }
  return dataUrl;
}
