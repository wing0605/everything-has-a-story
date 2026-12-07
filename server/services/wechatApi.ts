import fs from 'fs';
import path from 'path';
import type { Express, Request, Response } from 'express';
import { LOCAL_IMAGES_DIR } from './localDb.js';

interface CachedToken {
  token: string;
  expiresAt: number;
}

const tokenCache = new Map<string, CachedToken>();

async function getWeChatAccessToken(appId: string, appSecret: string): Promise<string> {
  const cacheKey = `${appId}:${appSecret.slice(0, 6)}`;
  const cached = tokenCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt - 60_000) {
    return cached.token;
  }

  const url = `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(
    appId
  )}&secret=${encodeURIComponent(appSecret)}`;

  const res = await fetch(url);
  const data: any = await res.json();
  if (!data?.access_token) {
    throw new Error(
      `获取微信 access_token 失败 (${data?.errcode || res.status}): ${
        data?.errmsg || '请检查 AppID / AppSecret 及微信公众平台 IP 白名单配置'
      }`
    );
  }

  const expiresInMs = (Number(data.expires_in) || 7200) * 1000;
  tokenCache.set(cacheKey, {
    token: data.access_token,
    expiresAt: Date.now() + expiresInMs,
  });
  return data.access_token;
}

async function resolveImageToBuffer(src: string): Promise<{ buffer: Buffer; mime: string; filename: string } | null> {
  if (!src) return null;

  // 1. data:image/*;base64,...
  const dataMatch = /^data:image\/([a-zA-Z0-9.+-]+);base64,(.+)$/.exec(src);
  if (dataMatch) {
    const ext = dataMatch[1] === 'jpeg' ? 'jpg' : dataMatch[1];
    return {
      buffer: Buffer.from(dataMatch[2], 'base64'),
      mime: `image/${dataMatch[1]}`,
      filename: `image.${ext}`,
    };
  }

  // 2. Local disk image (/local-images/<name>)
  if (src.startsWith('/local-images/')) {
    const baseName = path.basename(src);
    const fullPath = path.resolve(LOCAL_IMAGES_DIR, baseName);
    if (fullPath.startsWith(LOCAL_IMAGES_DIR + path.sep) && fs.existsSync(fullPath)) {
      const buffer = await fs.promises.readFile(fullPath);
      const ext = path.extname(baseName).replace('.', '').toLowerCase() || 'jpg';
      const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
      return { buffer, mime, filename: baseName };
    }
  }

  // 3. Static asset under /src/assets/
  if (src.startsWith('/src/assets/')) {
    const rel = src.replace(/^\/+/, '');
    const fullPath = path.resolve(process.cwd(), rel);
    const allowedBase = path.resolve(process.cwd(), 'src', 'assets') + path.sep;
    if (fullPath.startsWith(allowedBase) && fs.existsSync(fullPath)) {
      const buffer = await fs.promises.readFile(fullPath);
      const ext = path.extname(fullPath).replace('.', '').toLowerCase() || 'jpg';
      const mime = ext === 'png' ? 'image/png' : 'image/jpeg';
      return { buffer, mime, filename: path.basename(fullPath) };
    }
  }

  // 4. Remote HTTP(S) image
  if (/^https?:\/\//i.test(src)) {
    const res = await fetch(src);
    if (!res.ok) return null;
    const arrayBuf = await res.arrayBuffer();
    const mime = res.headers.get('content-type') || 'image/jpeg';
    const ext = mime.includes('png') ? 'png' : 'jpg';
    return { buffer: Buffer.from(arrayBuf), mime, filename: `remote.${ext}` };
  }

  return null;
}

async function uploadWeChatThumb(
  accessToken: string,
  img: { buffer: Buffer; mime: string; filename: string }
): Promise<string> {
  const formData = new FormData();
  const blob = new Blob([new Uint8Array(img.buffer)], { type: img.mime });
  formData.append('media', blob, img.filename);

  const res = await fetch(
    `https://api.weixin.qq.com/cgi-bin/material/add_material?access_token=${encodeURIComponent(
      accessToken
    )}&type=image`,
    {
      method: 'POST',
      body: formData,
    }
  );
  const data: any = await res.json();
  if (!data?.media_id) {
    throw new Error(`上传微信封面素材失败 (${data?.errcode || res.status}): ${data?.errmsg || '未知错误'}`);
  }
  return data.media_id;
}

async function uploadWeChatInlineImage(
  accessToken: string,
  img: { buffer: Buffer; mime: string; filename: string }
): Promise<string> {
  const formData = new FormData();
  const blob = new Blob([new Uint8Array(img.buffer)], { type: img.mime });
  formData.append('media', blob, img.filename);

  const res = await fetch(
    `https://api.weixin.qq.com/cgi-bin/media/uploadimg?access_token=${encodeURIComponent(accessToken)}`,
    {
      method: 'POST',
      body: formData,
    }
  );
  const data: any = await res.json();
  if (!data?.url) {
    throw new Error(`上传微信正文图片失败 (${data?.errcode || res.status}): ${data?.errmsg || '未知错误'}`);
  }
  return data.url;
}

export function registerWeChatRoutes(app: Express) {
  app.get('/api/wechat/status', (_req: Request, res: Response) => {
    res.json({
      configured: Boolean(process.env.WECHAT_APP_ID && process.env.WECHAT_APP_SECRET),
    });
  });

  app.post('/api/wechat/push-draft', async (req: Request, res: Response) => {
    const {
      appId: bodyAppId,
      appSecret: bodyAppSecret,
      title,
      author,
      digest,
      htmlContent,
      coverImageUrl,
      contentSourceUrl,
      needOpenComment = 1,
      onlyFansCanComment = 0,
    } = req.body as {
      appId?: string;
      appSecret?: string;
      title?: string;
      author?: string;
      digest?: string;
      htmlContent?: string;
      coverImageUrl?: string;
      contentSourceUrl?: string;
      needOpenComment?: number;
      onlyFansCanComment?: number;
    };

    const appId = (bodyAppId || process.env.WECHAT_APP_ID || '').trim();
    const appSecret = (bodyAppSecret || process.env.WECHAT_APP_SECRET || '').trim();

    if (!appId || !appSecret) {
      return res.status(400).json({
        success: false,
        error: '请先填写微信公众号 AppID 与 AppSecret，或在项目 .env 中配置 WECHAT_APP_ID / WECHAT_APP_SECRET。',
      });
    }

    const cleanTitle = (title || '').trim();
    if (!cleanTitle) {
      return res.status(400).json({ success: false, error: '文章标题不能为空' });
    }
    if (!htmlContent?.trim()) {
      return res.status(400).json({ success: false, error: '文章正文不能为空' });
    }
    if (!coverImageUrl) {
      return res.status(400).json({
        success: false,
        error: '微信草稿箱 API 要求必须提供封面图（请先在模块 03 生成或上传封面图）',
      });
    }

    try {
      const accessToken = await getWeChatAccessToken(appId, appSecret);

      // 1. Upload cover image as permanent material to get thumb_media_id
      const coverBuf = await resolveImageToBuffer(coverImageUrl);
      if (!coverBuf) {
        return res.status(400).json({ success: false, error: '无法读取封面图数据，请重新上传或生成封面图' });
      }
      const thumbMediaId = await uploadWeChatThumb(accessToken, coverBuf);

      // 2. Replace all <img src="..."> inside htmlContent with WeChat mmbiz URLs
      const imgRegex = /<img\b[^>]*\bsrc="([^"]+)"[^>]*>/gi;
      const srcs = new Set<string>();
      let m: RegExpExecArray | null;
      while ((m = imgRegex.exec(htmlContent)) !== null) {
        if (m[1] && !m[1].includes('mmbiz.qpic.cn')) {
          srcs.add(m[1]);
        }
      }

      let processedHtml = htmlContent;
      let uploadedInlineCount = 0;
      for (const src of srcs) {
        const buf = await resolveImageToBuffer(src);
        if (buf) {
          const wechatUrl = await uploadWeChatInlineImage(accessToken, buf);
          processedHtml = processedHtml.split(src).join(wechatUrl);
          uploadedInlineCount++;
        }
      }

      // 3. Call draft/add
      const payload = {
        articles: [
          {
            title: cleanTitle.slice(0, 32),
            author: (author || '').trim().slice(0, 16),
            digest: (digest || '').trim().slice(0, 120),
            content: processedHtml,
            content_source_url: (contentSourceUrl || '').trim(),
            thumb_media_id: thumbMediaId,
            need_open_comment: needOpenComment ? 1 : 0,
            only_fans_can_comment: onlyFansCanComment ? 1 : 0,
          },
        ],
      };

      const draftRes = await fetch(
        `https://api.weixin.qq.com/cgi-bin/draft/add?access_token=${encodeURIComponent(accessToken)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );

      const draftData: any = await draftRes.json();
      if (!draftData?.media_id) {
        throw new Error(
          `写入微信草稿箱失败 (${draftData?.errcode || draftRes.status}): ${draftData?.errmsg || '未知错误'}`
        );
      }

      return res.json({
        success: true,
        mediaId: draftData.media_id,
        uploadedInlineCount,
        message: `已成功推送至微信公众号草稿箱（自动转存 ${uploadedInlineCount} 张正文配图），请前往微信公众平台「草稿箱」查看预览并群发。`,
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err?.message || '推送微信草稿箱失败',
      });
    }
  });
}
