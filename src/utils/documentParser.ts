import JSZip from 'jszip';

export type ImportedDocumentFormat = 'docx' | 'markdown' | 'txt' | 'html' | 'paste';

export interface ExtractedDocImage {
  placeholder: string;
  dataUrl: string;
  filename: string;
  mimeType: string;
}

export interface ParsedImportedDocument {
  title: string;
  content: string;
  digest: string;
  author?: string;
  wordCount: number;
  readingTimeMinutes: number;
  paragraphCount: number;
  sourceFormat: ImportedDocumentFormat;
  sourceFileName: string;
  extractedImages: ExtractedDocImage[];
  warnings: string[];
}

export const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024; // 15MB raw upload cap
const MAX_XML_UNCOMPRESSED_CHARS = 12_000_000; // Anti ZIP-bomb guard
const MAX_EXTRACTED_IMAGES = 15;
const MAX_SINGLE_IMAGE_BYTES = 8 * 1024 * 1024;

const ALLOWED_IMAGE_MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

function stripFileExtension(fileName: string): string {
  const base = (fileName || '')
    .replace(/^.*[/\\]/, '')
    .replace(/\.[^.]+$/, '')
    .trim();
  return base || '导入的文章草稿';
}

export function decodeXmlAndHtmlEntities(input: string): string {
  if (!input) return '';
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&mdash;/gi, '——')
    .replace(/&ndash;/gi, '—')
    .replace(/&hellip;/gi, '……')
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&lsquo;|&rsquo;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

export function countArticleWords(content: string): number {
  if (!content) return 0;
  const plain = content
    .replace(/\[插图\d+\]/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[`#>*_\-~|]/g, '')
    .replace(/\s+/g, '');
  return plain.length;
}

export function buildAutoDigest(content: string, maxLen = 112): string {
  const cleaned = (content || '')
    .replace(/^#{1,6}\s+.*$/gm, '')
    .replace(/\[插图\d+\]/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/[`>*_~#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trim()}…`;
}

function normalizeMarkdownBody(raw: string): string {
  return (raw || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\*\*\s*\*\*/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function finalizeDocument(params: {
  title: string;
  content: string;
  digest?: string;
  author?: string;
  sourceFormat: ImportedDocumentFormat;
  sourceFileName: string;
  extractedImages?: ExtractedDocImage[];
  warnings?: string[];
}): ParsedImportedDocument {
  const warnings = [...(params.warnings || [])];
  const content = normalizeMarkdownBody(params.content);
  let title = (params.title || '').replace(/\s+/g, ' ').trim();
  if (!title) {
    title = stripFileExtension(params.sourceFileName);
  }
  if (title.length > 64) {
    warnings.push(`原标题共 ${title.length} 字，超过微信公众号 64 字上限，建议在下方精简后再推送。`);
  }

  const wordCount = countArticleWords(content);
  const readingTimeMinutes = Math.max(1, Math.round(wordCount / 400));
  const paragraphCount = content
    ? content.split(/\n\s*\n/).filter((p) => p.trim().length > 0).length
    : 0;
  const digest = (params.digest || '').trim() || buildAutoDigest(content);

  if (wordCount === 0) {
    warnings.push('未能从文档中提取到有效正文文字，请检查文件是否为扫描图片型文档。');
  }

  return {
    title,
    content,
    digest: digest.slice(0, 120),
    author: params.author?.trim() || undefined,
    wordCount,
    readingTimeMinutes,
    paragraphCount,
    sourceFormat: params.sourceFormat,
    sourceFileName: params.sourceFileName,
    extractedImages: params.extractedImages || [],
    warnings,
  };
}

function parseYamlFrontmatter(text: string): {
  meta: Record<string, string>;
  body: string;
} {
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) return { meta: {}, body: normalized };

  const meta: Record<string, string> = {};
  const lines = match[1].split('\n');
  for (const line of lines) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    let val = line.slice(idx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key && val) {
      meta[key] = val;
    }
  }
  return { meta, body: match[2] };
}

export function parseMarkdownDocument(
  rawText: string,
  fileName = 'imported.md',
  sourceFormat: ImportedDocumentFormat = 'markdown'
): ParsedImportedDocument {
  const warnings: string[] = [];
  const extractedImages: ExtractedDocImage[] = [];
  const { meta, body: initialBody } = parseYamlFrontmatter(rawText || '');

  let title = meta.title || '';
  let author = meta.author || '';
  const digest = meta.digest || meta.description || meta.summary || '';
  let body = initialBody.trim();

  // Extract first Markdown H1 heading as title if not set in frontmatter
  const h1Match = body.match(/^#\s+([^\n]+)(?:\n+|$)/);
  if (h1Match) {
    if (!title) {
      title = h1Match[1].replace(/[*_`]/g, '').trim();
    }
    body = body.slice(h1Match[0].length).trim();
  }

  // Convert embedded base64 data-URL images in Markdown into [插图N] slots
  body = body.replace(/!\[([^\]]*)\]\((data:image\/([a-zA-Z0-9+.-]+);base64,[^)\s]+)\)/g, (full, _alt, dataUrl, subtype) => {
    if (extractedImages.length >= MAX_EXTRACTED_IMAGES) {
      return '';
    }
    const cleanSubtype = String(subtype || 'png').toLowerCase().replace('jpeg', 'jpg');
    const mime = ALLOWED_IMAGE_MIME_BY_EXT[cleanSubtype];
    if (!mime) return '';
    const idx = extractedImages.length + 1;
    const placeholder = `[插图${idx}]`;
    extractedImages.push({
      placeholder,
      dataUrl,
      filename: `imported-${idx}.${cleanSubtype}`,
      mimeType: mime,
    });
    return `\n\n${placeholder}\n\n`;
  });

  // Normalize H1/H2 inside body into H3 subheadings suitable for WeChat renderer
  body = body.replace(/^#{1,2}\s+([^\n]+)$/gm, '### $1');

  if (!title) {
    const firstLine = body.split('\n').find((l) => l.trim().length > 0)?.trim() || '';
    if (
      firstLine &&
      !firstLine.startsWith('#') &&
      !firstLine.startsWith('>') &&
      !firstLine.startsWith('-') &&
      firstLine.length <= 36 &&
      !/[。，；：,;]$/.test(firstLine)
    ) {
      title = firstLine.replace(/[*_`]/g, '').trim();
      body = body.replace(firstLine, '').trim();
    } else {
      title = stripFileExtension(fileName);
    }
  }

  return finalizeDocument({
    title,
    content: body,
    digest,
    author,
    sourceFormat,
    sourceFileName: fileName,
    extractedImages,
    warnings,
  });
}

export function parsePlainTextDocument(
  rawText: string,
  fileName = 'imported.txt',
  sourceFormat: ImportedDocumentFormat = 'txt'
): ParsedImportedDocument {
  const normalized = (rawText || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim();

  const rawLines = normalized.split('\n').map((l) => l.trim());
  const nonEmptyLines = rawLines.filter((l) => l.length > 0);

  let title = '';
  let contentLines = [...rawLines];

  if (nonEmptyLines.length >= 2) {
    const first = nonEmptyLines[0];
    if (first.length <= 40 && !/[。，；：,;]$/.test(first)) {
      title = first.replace(/^#+\s*/, '').trim();
      const firstIdx = contentLines.findIndex((l) => l === first);
      if (firstIdx >= 0) {
        contentLines.splice(firstIdx, 1);
      }
    }
  }

  if (!title) {
    title = stripFileExtension(fileName);
  }

  // Group paragraphs cleanly: if the file uses single newlines as paragraph separators, expand to double newlines
  const joined = contentLines.join('\n').trim();
  const hasDoubleBreaks = /\n\s*\n/.test(joined);
  const content = hasDoubleBreaks
    ? joined.replace(/\n{3,}/g, '\n\n')
    : joined
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .join('\n\n');

  return finalizeDocument({
    title,
    content,
    sourceFormat,
    sourceFileName: fileName,
  });
}

export function parseHtmlDocument(
  rawHtml: string,
  fileName = 'imported.html',
  sourceFormat: ImportedDocumentFormat = 'html'
): ParsedImportedDocument {
  const warnings: string[] = [];
  const extractedImages: ExtractedDocImage[] = [];
  let html = (rawHtml || '').replace(/^\uFEFF/, '');

  // Capture <title> before removing <head>
  const docTitleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  let title = docTitleMatch ? decodeXmlAndHtmlEntities(docTitleMatch[1].replace(/<[^>]+>/g, '')).trim() : '';

  // Remove dangerous / non-content containers strictly
  html = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, '')
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object\b[^>]*>[\s\S]*?<\/object>/gi, '')
    .replace(/<embed\b[^>]*>/gi, '')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, '')
    .replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, '');

  // Prefer first <h1> as title and remove it from body
  const h1Match = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1Match) {
    const h1Text = decodeXmlAndHtmlEntities(h1Match[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
    if (h1Text) {
      title = h1Text;
    }
    html = html.replace(h1Match[0], '');
  }

  // Handle images safely
  html = html.replace(/<img\b[^>]*>/gi, (tag) => {
    const srcMatch =
      tag.match(/\bsrc\s*=\s*"([^"]+)"/i) ||
      tag.match(/\bsrc\s*=\s*'([^']+)'/i) ||
      tag.match(/\bdata-src\s*=\s*"([^"]+)"/i) ||
      tag.match(/\bdata-src\s*=\s*'([^']+)'/i);
    const src = srcMatch ? decodeXmlAndHtmlEntities(srcMatch[1]).trim() : '';
    if (!src) return '';

    const dataMatch = src.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=\s]+)$/);
    if (dataMatch) {
      if (extractedImages.length >= MAX_EXTRACTED_IMAGES) {
        return '';
      }
      const subtype = dataMatch[1].toLowerCase().replace('jpeg', 'jpg');
      const mime = ALLOWED_IMAGE_MIME_BY_EXT[subtype];
      if (!mime) return '';
      const approxBytes = Math.floor((dataMatch[2].length * 3) / 4);
      if (approxBytes > MAX_SINGLE_IMAGE_BYTES) {
        warnings.push('已跳过超过 8MB 的超大内嵌图片。');
        return '';
      }
      const idx = extractedImages.length + 1;
      const placeholder = `[插图${idx}]`;
      extractedImages.push({
        placeholder,
        dataUrl: src,
        filename: `html-img-${idx}.${subtype}`,
        mimeType: mime,
      });
      return `\n\n${placeholder}\n\n`;
    }

    if (/^https?:\/\//i.test(src)) {
      const altMatch = tag.match(/\balt\s*=\s*["']([^"']*)["']/i);
      const alt = altMatch ? decodeXmlAndHtmlEntities(altMatch[1]).trim() : '插图';
      return `\n\n![${alt || '插图'}](${src})\n\n`;
    }

    return '';
  });

  // Semantic block conversions
  html = html
    .replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_m, inner) => {
      const code = decodeXmlAndHtmlEntities(inner.replace(/<[^>]+>/g, '')).trim();
      return `\n\n\`\`\`\n${code}\n\`\`\`\n\n`;
    })
    .replace(/<h[2-6]\b[^>]*>([\s\S]*?)<\/h[2-6]>/gi, (_m, inner) => {
      const text = decodeXmlAndHtmlEntities(inner.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
      return text ? `\n\n### ${text}\n\n` : '\n\n';
    })
    .replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner) => {
      const text = decodeXmlAndHtmlEntities(inner.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''))
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => `> ${l}`)
        .join('\n');
      return text ? `\n\n${text}\n\n` : '\n\n';
    })
    .replace(/<hr\b[^>]*\/?>/gi, '\n\n---\n\n')
    .replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_m, inner) => {
      const text = inner.replace(/<\/?(p|div)\b[^>]*>/gi, ' ').trim();
      return `\n- ${text}\n`;
    })
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _t, inner) => {
      const clean = inner.replace(/<[^>]+>/g, '').trim();
      return clean ? `**${clean}**` : '';
    })
    .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _t, inner) => {
      const clean = inner.replace(/<[^>]+>/g, '').trim();
      return clean ? `*${clean}*` : '';
    })
    .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_m, inner) => {
      const clean = inner.replace(/<[^>]+>/g, '').trim();
      return clean ? `\`${clean}\`` : '';
    })
    .replace(/<a\b[^>]*href\s*=\s*["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href, inner) => {
      const text = inner.replace(/<[^>]+>/g, '').trim();
      return text ? `[${text}](${href})` : href;
    })
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|article|tr|header|footer|ul|ol)>/gi, '\n\n');

  // Strip every remaining HTML tag
  const plainMarkdown = decodeXmlAndHtmlEntities(html.replace(/<[^>]+>/g, ''));

  return finalizeDocument({
    title: title || stripFileExtension(fileName),
    content: plainMarkdown,
    sourceFormat,
    sourceFileName: fileName,
    extractedImages,
    warnings,
  });
}

function parseDocxRels(relsXml: string): Record<string, string> {
  const map: Record<string, string> = {};
  const relRegex = /<Relationship\b([^>]*?)\/>/gi;
  let match: RegExpExecArray | null;
  while ((match = relRegex.exec(relsXml)) !== null) {
    const attrs = match[1];
    const idMatch = attrs.match(/\bId="([^"]+)"/i);
    const targetMatch = attrs.match(/\bTarget="([^"]+)"/i);
    if (idMatch && targetMatch) {
      map[idMatch[1]] = targetMatch[1];
    }
  }
  return map;
}

function normalizeWordMediaPath(target: string): string {
  const cleaned = target.replace(/\\/g, '/').replace(/^\/+/, '');
  if (cleaned.startsWith('word/')) return cleaned;
  if (cleaned.startsWith('../')) return cleaned.replace(/^\.\.\//, '');
  return `word/${cleaned}`;
}

export async function parseDocxArrayBuffer(
  buffer: ArrayBuffer | Uint8Array,
  fileName = 'imported.docx'
): Promise<ParsedImportedDocument> {
  const byteLength = buffer instanceof ArrayBuffer ? buffer.byteLength : buffer.byteLength;
  if (byteLength > MAX_DOCUMENT_BYTES) {
    throw new Error('文档体积超过 15MB 限制，请压缩图片后再导入。');
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error('无法解析该 Word 文件，请确认它是标准的 .docx 格式（不支持旧版 .doc 二进制格式）。');
  }

  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('该 .docx 文件缺少正文结构（word/document.xml），可能已损坏。');
  }

  const documentXml = await docFile.async('string');
  if (documentXml.length > MAX_XML_UNCOMPRESSED_CHARS) {
    throw new Error('文档解析内容过大，已安全中止导入。');
  }

  const relsFile = zip.file('word/_rels/document.xml.rels');
  const relsMap = relsFile ? parseDocxRels(await relsFile.async('string')) : {};

  const warnings: string[] = [];
  const extractedImages: ExtractedDocImage[] = [];
  const rIdToPlaceholder = new Map<string, string>();

  const extractImageByRelId = async (rId: string): Promise<string | null> => {
    if (rIdToPlaceholder.has(rId)) return rIdToPlaceholder.get(rId)!;
    const target = relsMap[rId];
    if (!target || /^https?:\/\//i.test(target)) return null;

    const zipPath = normalizeWordMediaPath(target);
    const ext = zipPath.split('.').pop()?.toLowerCase() || '';
    const mime = ALLOWED_IMAGE_MIME_BY_EXT[ext];
    if (!mime) return null;

    if (extractedImages.length >= MAX_EXTRACTED_IMAGES) {
      if (!warnings.some((w) => w.includes('最多提取'))) {
        warnings.push(`文档包含超过 ${MAX_EXTRACTED_IMAGES} 张图片，已自动提取前 ${MAX_EXTRACTED_IMAGES} 张插图。`);
      }
      return null;
    }

    const mediaEntry = zip.file(zipPath);
    if (!mediaEntry) return null;
    const u8 = await mediaEntry.async('uint8array');
    if (u8.byteLength > MAX_SINGLE_IMAGE_BYTES) {
      warnings.push(`已跳过体积超过 8MB 的图片（${zipPath.split('/').pop()}）。`);
      return null;
    }

    const base64 = await mediaEntry.async('base64');
    const idx = extractedImages.length + 1;
    const placeholder = `[插图${idx}]`;
    extractedImages.push({
      placeholder,
      dataUrl: `data:${mime};base64,${base64}`,
      filename: zipPath.split('/').pop() || `docx-img-${idx}.${ext}`,
      mimeType: mime,
    });
    rIdToPlaceholder.set(rId, placeholder);
    return placeholder;
  };

  // Extract body XML (fallback to full documentXml if <w:body> missing)
  const bodyMatch = documentXml.match(/<w:body\b[^>]*>([\s\S]*?)<\/w:body>/i);
  const bodyXml = bodyMatch ? bodyMatch[1] : documentXml;

  // Iterate all <w:p> paragraphs in document order
  const paragraphMatches = bodyXml.match(/<w:p\b[\s\S]*?<\/w:p>/gi) || [];
  let title = '';
  const blocks: string[] = [];

  for (const pXml of paragraphMatches) {
    const styleMatch = pXml.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/i);
    const styleVal = (styleMatch ? styleMatch[1] : '').trim();
    const styleLower = styleVal.toLowerCase();
    const isListItem = /<w:numPr\b/i.test(pXml);
    const isTitleStyle =
      styleLower === 'title' ||
      styleLower === 'heading1' ||
      styleLower === '1' ||
      styleVal === '标题' ||
      styleVal === '标题 1';
    const isSubHeadingStyle =
      /^heading[2-6]$/.test(styleLower) ||
      /^[2-6]$/.test(styleLower) ||
      styleLower === 'subtitle' ||
      styleVal.startsWith('标题');
    const isQuoteStyle =
      styleLower.includes('quote') || styleVal.includes('引用');

    // Parse runs <w:r>...</w:r>
    const runMatches = pXml.match(/<w:r\b[\s\S]*?<\/w:r>/gi) || [];
    let pText = '';
    const pImages: string[] = [];

    for (const rXml of runMatches) {
      // Check for embedded images inside drawing / pict
      const embedRegex = /\b(?:r:embed|r:id)="([^"]+)"/gi;
      let embedMatch: RegExpExecArray | null;
      while ((embedMatch = embedRegex.exec(rXml)) !== null) {
        const placeholder = await extractImageByRelId(embedMatch[1]);
        if (placeholder && !pImages.includes(placeholder)) {
          pImages.push(placeholder);
        }
      }

      // Check run formatting
      const rPrMatch = rXml.match(/<w:rPr\b[^>]*>([\s\S]*?)<\/w:rPr>/i);
      const rPr = rPrMatch ? rPrMatch[1] : '';
      const isBold =
        /<w:b(?:\s+[^>]*)?\/>|<w:b\b[^>]*>/.test(rPr) &&
        !/<w:b\b[^>]*w:val="(?:0|false)"/i.test(rPr);
      const isItalic =
        /<w:i(?:\s+[^>]*)?\/>|<w:i\b[^>]*>/.test(rPr) &&
        !/<w:i\b[^>]*w:val="(?:0|false)"/i.test(rPr);

      // Collect text tokens, tabs, and line breaks in order
      let runText = '';
      const tokenRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:br\b[^>]*\/>|<w:tab\b[^>]*\/>/gi;
      let tok: RegExpExecArray | null;
      while ((tok = tokenRegex.exec(rXml)) !== null) {
        if (tok[1] !== undefined) {
          runText += decodeXmlAndHtmlEntities(tok[1]);
        } else if (/^<w:br/i.test(tok[0])) {
          runText += '\n';
        } else if (/^<w:tab/i.test(tok[0])) {
          runText += '  ';
        }
      }

      if (!runText) continue;

      if (!isTitleStyle && !isSubHeadingStyle && runText.trim()) {
        const leadSpace = runText.match(/^\s*/)?.[0] || '';
        const trailSpace = runText.match(/\s*$/)?.[0] || '';
        const core = runText.trim();
        if (isBold && isItalic) {
          runText = `${leadSpace}***${core}***${trailSpace}`;
        } else if (isBold) {
          runText = `${leadSpace}**${core}**${trailSpace}`;
        } else if (isItalic) {
          runText = `${leadSpace}*${core}*${trailSpace}`;
        }
      }

      pText += runText;
    }

    // Merge adjacent bold markers caused by Word splitting runs mid-sentence
    const cleanedText = pText
      .replace(/\*\*\*\*/g, '')
      .replace(/\*\*\s+\*\*/g, ' ')
      .trim();

    if (cleanedText) {
      if (!title && isTitleStyle) {
        title = cleanedText.replace(/[*_`]/g, '').trim();
      } else if (!title && blocks.length === 0 && cleanedText.length <= 38 && !/[。，；：,;]$/.test(cleanedText)) {
        title = cleanedText.replace(/[*_`]/g, '').trim();
      } else if (isTitleStyle || isSubHeadingStyle) {
        blocks.push(`### ${cleanedText.replace(/[*_`]/g, '').trim()}`);
      } else if (isQuoteStyle) {
        blocks.push(
          cleanedText
            .split('\n')
            .map((l) => `> ${l.trim()}`)
            .join('\n')
        );
      } else if (isListItem) {
        blocks.push(`- ${cleanedText}`);
      } else {
        blocks.push(cleanedText);
      }
    }

    for (const imgPlaceholder of pImages) {
      blocks.push(imgPlaceholder);
    }
  }

  return finalizeDocument({
    title: title || stripFileExtension(fileName),
    content: blocks.join('\n\n'),
    sourceFormat: 'docx',
    sourceFileName: fileName,
    extractedImages,
    warnings,
  });
}

export async function parseDocumentFile(file: File): Promise<ParsedImportedDocument> {
  if (!file) {
    throw new Error('未选择任何文件');
  }
  if (file.size > MAX_DOCUMENT_BYTES) {
    throw new Error('文件大小不能超过 15MB，请压缩后重试。');
  }

  const ext = (file.name.split('.').pop() || '').toLowerCase();

  if (ext === 'doc') {
    throw new Error('暂不支持旧版 .doc 二进制文件，请在 Word / WPS 中「另存为 .docx」后导入，或直接全选复制粘贴到「直接粘贴文章」标签页。');
  }
  if (ext === 'docx') {
    const buffer = await file.arrayBuffer();
    return parseDocxArrayBuffer(buffer, file.name);
  }
  if (ext === 'md' || ext === 'markdown') {
    const text = await file.text();
    return parseMarkdownDocument(text, file.name, 'markdown');
  }
  if (ext === 'html' || ext === 'htm') {
    const html = await file.text();
    return parseHtmlDocument(html, file.name, 'html');
  }
  if (ext === 'txt' || ext === '') {
    const text = await file.text();
    return parsePlainTextDocument(text, file.name, 'txt');
  }

  throw new Error(`暂不支持 .${ext} 格式，当前支持 .docx、.md、.txt、.html 文档或直接粘贴正文。`);
}

export function parsePastedContent(rawText: string, rawHtml?: string): ParsedImportedDocument {
  const htmlTrimmed = (rawHtml || '').trim();
  const hasRichStructure =
    htmlTrimmed.length > 0 &&
    /<(h[1-6]|p|strong|b|blockquote|ul|ol|li|img|section|article)\b/i.test(htmlTrimmed);

  if (hasRichStructure) {
    return parseHtmlDocument(htmlTrimmed, '粘贴的文章', 'paste');
  }

  const text = (rawText || '').trim();
  const looksLikeMarkdown =
    /^#{1,3}\s+/m.test(text) ||
    /\*\*[^*\n]+\*\*/.test(text) ||
    /^>\s+/m.test(text) ||
    /^---\n[\s\S]+?\n---/.test(text);

  if (looksLikeMarkdown) {
    return parseMarkdownDocument(text, '粘贴的文章', 'paste');
  }

  return parsePlainTextDocument(text, '粘贴的文章', 'paste');
}
