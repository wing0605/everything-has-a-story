import type JSZip from 'jszip';
import type { StoryProject } from '../types/story';
import { generateWeChatInlineHtml } from './wechatHtmlGenerator';

const formats: Record<string, string> = {
  jpeg: 'jpg', jpg: 'jpg', png: 'png', webp: 'webp', gif: 'gif', avif: 'avif',
};
function extensionFor(subtype: string): string {
  return Object.hasOwn(formats, subtype) ? formats[subtype] : '';
}

export function publishArchiveName(title: string, date: string): string {
  const safeTitle = title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim()
    .replace(/^[. ]+|[. ]+$/g, '').slice(0, 80).trimEnd();
  return `${safeTitle || '发布包'}_${date}`;
}

/** Package the images beside the HTML so the downloaded article opens offline. */
export async function addPortableArticle(
  folder: JSZip,
  project: StoryProject,
  fetchImage: typeof fetch = fetch,
): Promise<string[]> {
  const warnings: string[] = [];
  const paths = new Map<string, string>();
  for (const [index, image] of project.illustrations.entries()) {
    const url = image.generatedImageUrl;
    if (!url || paths.has(url)) continue;
    try {
      const dataUrl = /^data:image\/([a-z0-9]+);base64,([a-z0-9+/=]+)$/i.exec(url);
      let ext: string;
      let bytes: Uint8Array;
      if (dataUrl) {
        ext = extensionFor(dataUrl[1].toLowerCase());
        bytes = Uint8Array.from(atob(dataUrl[2]), (char) => char.charCodeAt(0));
      } else {
        const response = await fetchImage(url, { signal: AbortSignal.timeout(8000) });
        if (!response.ok) throw new Error('image unavailable');
        const blob = await response.blob();
        const mime = blob.type.toLowerCase().split(';')[0];
        if (!mime.startsWith('image/')) throw new Error('not an image');
        ext = extensionFor(mime.slice(6));
        bytes = new Uint8Array(await blob.arrayBuffer());
      }
      if (!ext || !bytes.length) throw new Error('unsupported or empty image');
      const name = `配图素材/${image.type === 'cover' ? '封面' : '插图'}-${index + 1}.${ext}`;
      folder.file(name, bytes);
      paths.set(url, `./${name}`);
    } catch {
      warnings.push(image.placement || image.sceneDescription || `第 ${index + 1} 张图片`);
      paths.set(url, '');
    }
  }
  folder.file('公众号排版.html', generateWeChatInlineHtml(project, (url) => paths.get(url) || ''));
  if (warnings.length) {
    folder.file('配图导出提醒.txt', `以下图片未打包，离线 HTML 中已省略。请回工作台重新上传原图后再导出。\n\n${warnings.join('\n')}`);
  }
  return warnings;
}
