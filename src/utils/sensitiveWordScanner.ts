export interface SensitiveHit {
  word: string;
  category: '广告法极限词' | '金融合规风险' | '医疗夸大风险' | '诱导分享/营销号话术';
  suggestion: string;
  count: number;
}

export const WECHAT_OFFICIAL_LIMITS = {
  titleMax: 64,
  titleRecommended: 32,
  authorMax: 16,
  digestMax: 120,
  contentMax: 20000,
} as const;

export interface WeChatLimitCheck {
  titleLength: number;
  titleOk: boolean;
  digestLength: number;
  digestOk: boolean;
  contentLength: number;
  contentOk: boolean;
  authorLength: number;
  authorOk: boolean;
}

const RULES: {
  category: SensitiveHit['category'];
  suggestion: string;
  words: string[];
}[] = [
  {
    category: '广告法极限词',
    suggestion: '改为客观描述或补充限定条件，避免触犯《广告法》与平台限流',
    words: [
      '国家级',
      '世界级',
      '最高级',
      '绝对第一',
      '全网第一',
      '史上最强',
      '百分百',
      '100%有效',
      '绝无仅有',
      '万能神器',
      '顶级秘籍',
      '独一无二',
    ],
  },
  {
    category: '金融合规风险',
    suggestion: '改为风险提示口吻，严禁承诺收益或暗示无风险回报',
    words: [
      '稳赚不赔',
      '保本保息',
      '无风险高收益',
      '躺赚',
      '暴富秘籍',
      '内部消息',
      '必涨',
      '月入十万',
      '零风险',
      '旱涝保收',
    ],
  },
  {
    category: '医疗夸大风险',
    suggestion: '避免绝对化疗效承诺，建议使用“缓解/辅助改善”等合规表述',
    words: [
      '包治百病',
      '彻底根治',
      '特效神药',
      '药到病除',
      '永不复发',
      '立竿见影治愈',
    ],
  },
  {
    category: '诱导分享/营销号话术',
    suggestion: '微信生态严打诱导转发与震惊体，建议替换为平实克制的引导语',
    words: [
      '不转不是中国人',
      '删前速看',
      '转发领红包',
      '转发到朋友圈领取',
      '扫码领福利',
      '震惊！',
      '再不看就晚了',
      '全网炸裂',
      '赶紧收藏转发',
    ],
  },
];

export function scanWeChatSensitiveWords(text: string): SensitiveHit[] {
  if (!text) return [];
  const hits: SensitiveHit[] = [];

  for (const rule of RULES) {
    for (const word of rule.words) {
      let idx = text.indexOf(word);
      let count = 0;
      while (idx !== -1) {
        count++;
        idx = text.indexOf(word, idx + word.length);
      }
      if (count > 0) {
        hits.push({
          word,
          category: rule.category,
          suggestion: rule.suggestion,
          count,
        });
      }
    }
  }

  return hits;
}

export function checkWeChatHardLimits(params: {
  title: string;
  author: string;
  digest: string;
  content: string;
}): WeChatLimitCheck {
  const titleLength = (params.title || '').trim().length;
  const authorLength = (params.author || '').trim().length;
  const digestLength = (params.digest || '').trim().length;
  const contentLength = (params.content || '').length;

  return {
    titleLength,
    titleOk: titleLength > 0 && titleLength <= WECHAT_OFFICIAL_LIMITS.titleMax,
    authorLength,
    authorOk: authorLength <= WECHAT_OFFICIAL_LIMITS.authorMax,
    digestLength,
    digestOk: digestLength <= WECHAT_OFFICIAL_LIMITS.digestMax,
    contentLength,
    contentOk: contentLength > 0 && contentLength <= WECHAT_OFFICIAL_LIMITS.contentMax,
  };
}
