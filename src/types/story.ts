export type StoryStyleMode =
  | 'urban_realism'
  | 'xianxia'
  | 'micro_fantasy'
  | 'finance'
  | 'ai_tutorial';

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

export interface UniversalApiConfig {
  provider: 'gemini' | 'universal';
  baseUrl: string;
  textModel: string;
  imageEndpoint: string;
  imageModel: string;
  searchEndpoint: string;
  enableGoogleSearch: boolean;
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
}

export type WeChatTheme = 'warm-paper' | 'magazine-mono' | 'literary-clean';

export interface WeChatLayoutSettings {
  theme: WeChatTheme;
  fontSize: '15px' | '16px' | '17px';
  lineHeight: '1.75' | '1.9' | '2.1';
  indent: boolean;
  dividerStyle: 'hairline' | 'asterisk' | 'diamond' | 'none';
  showCoverInBody: boolean;
  authorName: string;
  accountName: string;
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
  updatedAtMs?: number;
}

export interface CreatorProfile {
  uid: string;
  username: string;
  displayName: string;
  defaultWeChatAccount?: string;
  defaultAuthorName?: string;
  preferredMode: StoryStyleMode;
  githubRepoFullName?: string;
  createdAtMs?: number;
}

export interface LocalAccountSummary {
  uid: string;
  username: string;
  displayName: string;
  storyCount: number;
  createdAtMs: number;
}

export type LocalSaveStatus = 'browser-only' | 'saving' | 'saved' | 'error';

export interface GitHubUserSummary {
  login: string;
  name: string;
  avatarUrl: string;
  htmlUrl: string;
}

export interface GitHubRepoItem {
  id: number;
  name: string;
  fullName: string;
  private: boolean;
  htmlUrl: string;
  defaultBranch: string;
  updatedAt: string;
}

