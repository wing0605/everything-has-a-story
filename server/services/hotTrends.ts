import { appFetch } from './httpFetch.js';

export interface HotTrendItem {
  id: string;
  title: string;
  summary: string;
  source: string;
  url: string;
  hotScore?: string;
}

interface CacheEntry {
  fetchedAt: number;
  items: HotTrendItem[];
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const hotCache = new Map<string, CacheEntry>();

function sanitizeExternalHotUrl(raw: unknown, fallback: string): string {
  const str = String(raw || '').trim();
  if (!str) return fallback;
  try {
    const parsed = new URL(str);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // invalid URL
  }
  return fallback;
}

const FALLBACK_HOT_TRENDS: HotTrendItem[] = [
  {
    id: 'fallback-1',
    title: '年轻人开始流行“低欲望存钱”与极简生活',
    summary: '越来越多职场年轻人不再盲目追求消费升级，转而记录每日固定支出、带饭上班、减少无效社交订阅，把安全感建立在真实的存款数字上。',
    source: '全网热议',
    url: 'https://top.baidu.com/board?tab=realtime',
  },
  {
    id: 'fallback-2',
    title: '普通人如何利用下班后两小时做自己的第二曲线',
    summary: '围绕副业焦虑与真实可执行路径的讨论持续升温，很多创作者分享自己从写第一篇图文、整理行业笔记开始的真实成长记录。',
    source: '职场成长',
    url: 'https://www.zhihu.com/hot',
  },
  {
    id: 'fallback-3',
    title: 'AI 工具普及后，普通打工人最先被改变的 3 件事',
    summary: '从写周报、整理会议纪要到做 PPT 和写公众号，AI 正在把重复性文字工作压缩到几分钟，但真正拉开差距的依然是个人真实经历与表达。',
    source: '科技生活',
    url: 'https://36kr.com/hot-list/catalog',
  },
  {
    id: 'fallback-4',
    title: '为什么越来越多人喜欢在周末去菜市场和公园“充电”',
    summary: '“公园20分钟效应”与逛早市成为都市人缓解精神内耗的新方式，具体而真实的烟火气比刷短视频更能让人恢复能量。',
    source: '生活观察',
    url: 'https://top.baidu.com/board?tab=realtime',
  },
];

async function fetchBaiduHot(): Promise<HotTrendItem[]> {
  const res = await appFetch('https://top.baidu.com/api/board?platform=wise&tab=realtime', {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Baidu status ${res.status}`);
  const data: any = await res.json();
  const contentList = data?.data?.cards?.[0]?.content || [];
  return contentList
    .filter((item: any) => item?.word || item?.query)
    .slice(0, 12)
    .map((item: any, idx: number) => ({
      id: `baidu-${idx}-${Date.now()}`,
      title: String(item.word || item.query).trim(),
      summary: String(item.desc || `百度实时热搜话题「${item.word || item.query}」，适合结合普通人日常视角切入创作。`).trim(),
      source: '百度热搜',
      url: sanitizeExternalHotUrl(
        item.url,
        `https://www.baidu.com/s?wd=${encodeURIComponent(item.word || item.query)}`
      ),
      hotScore: item.hotScore ? `${Math.round(Number(item.hotScore) / 10000)}万热度` : undefined,
    }));
}

async function fetchToutiaoHot(): Promise<HotTrendItem[]> {
  const res = await appFetch('https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc', {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Toutiao status ${res.status}`);
  const data: any = await res.json();
  const list = data?.data || [];
  return list
    .filter((item: any) => item?.Title)
    .slice(0, 12)
    .map((item: any, idx: number) => ({
      id: `toutiao-${idx}-${Date.now()}`,
      title: String(item.Title).trim(),
      summary: `今日头条实时热榜话题「${item.Title}」${
        item.LabelDesc ? `（${item.LabelDesc}）` : ''
      }，可提炼大众共鸣点或个人观察进行公众号改编。`,
      source: '头条热榜',
      url: sanitizeExternalHotUrl(item.Url, 'https://www.toutiao.com/'),
      hotScore: item.HotValue ? `${Math.round(Number(item.HotValue) / 10000)}万热度` : undefined,
    }));
}

export async function getRealTimeHotTrends(source: string = 'baidu'): Promise<{
  source: string;
  isFallback: boolean;
  items: HotTrendItem[];
}> {
  const key = source === 'toutiao' ? 'toutiao' : 'baidu';
  const cached = hotCache.get(key);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return { source: key, isFallback: false, items: cached.items };
  }

  try {
    const items = key === 'toutiao' ? await fetchToutiaoHot() : await fetchBaiduHot();
    if (items.length > 0) {
      hotCache.set(key, { fetchedAt: Date.now(), items });
      return { source: key, isFallback: false, items };
    }
  } catch (err) {
    console.warn(`Hot trend fetch (${key}) failed, trying secondary source:`, err);
    try {
      const secondary = key === 'toutiao' ? await fetchBaiduHot() : await fetchToutiaoHot();
      if (secondary.length > 0) {
        hotCache.set(key, { fetchedAt: Date.now(), items: secondary });
        return { source: key === 'toutiao' ? 'baidu' : 'toutiao', isFallback: false, items: secondary };
      }
    } catch {
      // Fall back to curated timeless topics
    }
  }

  return {
    source: 'curated',
    isFallback: true,
    items: FALLBACK_HOT_TRENDS,
  };
}
