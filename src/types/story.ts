export type StoryStyleMode =
  | 'life_essay'
  | 'practical_guide'
  | 'urban_realism'
  | 'xianxia'
  | 'micro_fantasy'
  | 'finance'
  | 'ai_tutorial';

export interface WritingPersona {
  identity: string;
  audience: string;
  tone: string;
  enabled: boolean;
}

export interface StyleModeMeta {
  id: StoryStyleMode;
  name: string;
  shortLabel: string;
  tagline: string;
  description: string;
  defaultStylePreset: string;
  categories: { id: string; label: string }[];
  polishActions: {
    id: string;
    label: string;
    primary?: boolean;
  }[];
}

export type WebSearchProvider =
  | 'builtin'
  | 'bocha'
  | 'tavily'
  | 'serper'
  | 'searxng'
  | 'custom'
  | 'none';

export interface UniversalApiConfig {
  provider: 'universal' | 'gemini';
  apiKey: string;
  baseUrl: string;
  textModel: string;
  imageEndpoint: string;
  imageApiKey: string;
  imageModel: string;
  searchProvider: WebSearchProvider;
  searchApiKey: string;
  searchEndpoint: string;
  timeoutMs: number;
  universalTemperature: number;
}

export interface TrendSource {
  title: string;
  url: string;
}

export interface TrendItem {
  id: string;
  title: string;
  category: string;
  summary: string;
  humanInterestAngle: string;
  sourceSummary?: string;
  sources?: TrendSource[];
}

export interface ThreeActBeats {
  setup: string;
  confrontation: string;
  resolution: string;
}

export interface AdaptationAngle {
  angleId: string;
  angleType: string;
  title: string;
  protagonist: string;
  prototypeConnection: string;
  threeActBeats: ThreeActBeats;
  coreAtmosphere: string;
}

export interface StoryOutlineBeat {
  act: number;
  title: string;
  action: string;
  sensoryDetails: string;
  targetWordCount: string;
}

export interface IllustrationItem {
  id: string;
  type: 'cover' | 'article';
  placement: string;
  sceneDescription: string;
  promptZh: string;
  promptEn: string;
  stylePreset: string;
  aspectRatio: string;
  generatedImageUrl?: string;
  isGenerating?: boolean;
  insertAfterBlock?: number;
}

export type WeChatTheme =
  | 'warm-paper'
  | 'magazine-mono'
  | 'literary-clean'
  | 'wechat-forest'
  | 'tech-slate'
  | 'finance-navy'
  | 'cinnabar-ink'
  | 'rose-editorial'
  | 'doocs-classic-blue'
  | 'doocs-emerald'
  | 'doocs-vibrant-orange'
  | 'doocs-royal-purple';

export type WeChatLayoutFormat =
  | 'classic-book'
  | 'numbered-magazine'
  | 'card-digest'
  | 'newspaper-column'
  | 'minimal-journal'
  | 'tech-doc'
  | 'doocs-classic'
  | 'doocs-grace'
  | 'doocs-simple';

export type WeChatImageFrame = 'clean' | 'magazine-border' | 'polaroid' | 'soft-shadow';

export type WeChatFontFamilyOverride = 'theme' | 'sans' | 'serif' | 'mono';

export interface WeChatLayoutSettings {
  theme: WeChatTheme;
  layoutFormat?: WeChatLayoutFormat;
  imageFrame?: WeChatImageFrame;
  autoNumberHeadings?: boolean;
  showHeaderMeta?: boolean;
  fontSize: '14px' | '15px' | '16px' | '17px';
  lineHeight: '1.75' | '1.9' | '2.1';
  indent: boolean;
  dividerStyle: 'hairline' | 'asterisk' | 'diamond' | 'dots' | 'wave' | 'none';
  showCoverInBody: boolean;
  authorName: string;
  accountName: string;
  /** Optional custom hex accent color (e.g. #0F4C81) overriding theme primaryAccent */
  customPrimaryColor?: string;
  /** Toggle macOS three-dot code window header + language badge */
  macCodeBlock?: boolean;
  /** Override theme font family independently */
  fontFamilyOverride?: WeChatFontFamilyOverride;
  /** Toggle text-align justify vs left (default true) */
  justify?: boolean;
  /** Toggle external Markdown links converted to bottom footnote list (default true) */
  citeLinks?: boolean;
  /** Toggle showing centered muted alt caption beneath images (default true) */
  showImageCaption?: boolean;
}

export interface PublishAudit {
  titles: {
    narrative: string;
    emotional: string;
    suspense: string;
  };
  digest: string;
  interactiveQuestion: string;
  complianceTips: string[];
  seoKeywords?: string[];
  topicTags?: string[];
}

export type CoverFocusY = 'top' | 'center' | 'bottom';

export interface WeChatDraftMeta {
  mediaId?: string;
  thumbMediaId?: string;
  lastPushedAt?: string;
  lastAction?: 'created' | 'updated';
  contentSourceUrl?: string;
  needOpenComment?: boolean;
  onlyFansCanComment?: boolean;
  coverFocusY?: CoverFocusY;
}

export interface PostPublishReview {
  publishWindow?: string;
  coldStartChecks?: Record<string, boolean>;
  openRate?: string;
  completionRate?: string;
  shareRate?: string;
  newFollowers?: string;
  notes?: string;
}

export interface TopicValidationChecklist {
  socialCurrency: boolean;
  infoGap: boolean;
  depthSupport: boolean;
}

export interface StoryProject {
  id: string;
  title: string;
  updatedAt: string;
  currentStep: number;
  styleMode: StoryStyleMode;
  trendSource: {
    mode: 'search' | 'manual';
    selectedTrend?: TrendItem;
    manualText?: string;
    category: string;
    topicChecklist?: TopicValidationChecklist;
  };
  adaptation: {
    selectedAngle?: AdaptationAngle;
    allAngles: AdaptationAngle[];
  };
  storyDraft: {
    title: string;
    protagonist: string;
    outline: StoryOutlineBeat[];
    content: string;
    wordCount: number;
    readingTimeMinutes: number;
  };
  illustrations: IllustrationItem[];
  layoutSettings: WeChatLayoutSettings;
  publishAudit?: PublishAudit;
  wechatDraft?: WeChatDraftMeta;
  postPublishReview?: PostPublishReview;
  updatedAtMs?: number;
}

export type LocalSaveStatus = 'browser-only' | 'saving' | 'saved' | 'error';

export interface GitSyncStatus {
  gitAvailable: boolean;
  gitVersion: string;
  initialized: boolean;
  remoteUrl: string;
  branch: string;
  repoPath: string;
  lastCommit: string;
  dirtyCount: number;
  userName: string;
  userEmail: string;
  hasSavedToken?: boolean;
  maskedToken?: string;
  tokenUsername?: string;
  envFilePath?: string;
}


