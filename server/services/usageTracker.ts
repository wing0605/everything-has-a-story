import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { getLocalDataDir } from './runtimePaths.js';

export interface UsageRecord {
  id: string;
  timestampMs: number;
  action: string;
  actionLabel: string;
  kind: 'text' | 'image';
  provider: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  imageCount: number;
  usageSource: 'api' | 'estimated';
  reportedCostUsd?: number;
  estimatedCostCny: number;
}

export interface ModelPriceRule {
  pattern: string;
  label: string;
  inputPer1MCny: number;
  outputPer1MCny: number;
  perImageCny: number;
}

export interface UsagePricingConfig {
  usdToCnyRate: number;
  defaultInputPer1MCny: number;
  defaultOutputPer1MCny: number;
  defaultPerImageCny: number;
  modelRules: ModelPriceRule[];
}

export interface UsageStoreData {
  version: number;
  pricing: UsagePricingConfig;
  records: UsageRecord[];
}

export interface UsageAggregateBucket {
  calls: number;
  textCalls: number;
  imageCalls: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  imageCount: number;
  estimatedCostCny: number;
  apiVerifiedCalls: number;
}

export interface ModelUsageBreakdown {
  model: string;
  provider: string;
  kind: 'text' | 'image';
  calls: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  imageCount: number;
  estimatedCostCny: number;
}

export const DEFAULT_PRICING_CONFIG: UsagePricingConfig = {
  usdToCnyRate: 7.25,
  defaultInputPer1MCny: 2.0,
  defaultOutputPer1MCny: 8.0,
  defaultPerImageCny: 0.15,
  modelRules: [
    { pattern: 'deepseek-reasoner', label: 'DeepSeek R1', inputPer1MCny: 4.0, outputPer1MCny: 16.0, perImageCny: 0 },
    { pattern: 'deepseek-r1', label: 'DeepSeek R1', inputPer1MCny: 4.0, outputPer1MCny: 16.0, perImageCny: 0 },
    { pattern: 'deepseek', label: 'DeepSeek V3 / Chat', inputPer1MCny: 2.0, outputPer1MCny: 8.0, perImageCny: 0 },
    { pattern: 'qwen-turbo', label: '通义千问 Turbo', inputPer1MCny: 0.3, outputPer1MCny: 0.6, perImageCny: 0 },
    { pattern: 'qwen-plus', label: '通义千问 Plus', inputPer1MCny: 0.8, outputPer1MCny: 2.0, perImageCny: 0 },
    { pattern: 'qwen-max', label: '通义千问 Max', inputPer1MCny: 2.4, outputPer1MCny: 9.6, perImageCny: 0 },
    { pattern: 'glm-4-flash', label: '智谱 GLM-4-Flash (免费)', inputPer1MCny: 0, outputPer1MCny: 0, perImageCny: 0 },
    { pattern: 'glm-4', label: '智谱 GLM-4', inputPer1MCny: 5.0, outputPer1MCny: 5.0, perImageCny: 0 },
    { pattern: 'moonshot', label: 'Kimi Moonshot', inputPer1MCny: 12.0, outputPer1MCny: 12.0, perImageCny: 0 },
    { pattern: 'gemini-2.5-flash-image', label: 'Gemini 2.5 Flash 生图', inputPer1MCny: 1.1, outputPer1MCny: 4.4, perImageCny: 0.28 },
    { pattern: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', inputPer1MCny: 1.1, outputPer1MCny: 4.4, perImageCny: 0 },
    { pattern: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', inputPer1MCny: 9.0, outputPer1MCny: 72.0, perImageCny: 0 },
    { pattern: 'gpt-4o-mini', label: 'OpenAI GPT-4o mini', inputPer1MCny: 1.1, outputPer1MCny: 4.4, perImageCny: 0 },
    { pattern: 'gpt-4o', label: 'OpenAI GPT-4o', inputPer1MCny: 18.0, outputPer1MCny: 72.0, perImageCny: 0 },
    { pattern: 'dall-e-3', label: 'OpenAI DALL-E 3', inputPer1MCny: 0, outputPer1MCny: 0, perImageCny: 0.29 },
    { pattern: 'kolors', label: '硅基流动 Kolors 生图', inputPer1MCny: 0, outputPer1MCny: 0, perImageCny: 0.05 },
    { pattern: 'flux', label: 'FLUX 生图模型', inputPer1MCny: 0, outputPer1MCny: 0, perImageCny: 0.08 },
    { pattern: 'ollama', label: '本地 Ollama (免费)', inputPer1MCny: 0, outputPer1MCny: 0, perImageCny: 0 },
  ],
};

const MAX_USAGE_RECORDS = 500;

function getUsageFilePath(overridePath?: string): string {
  if (overridePath) return overridePath;
  return path.resolve(getLocalDataDir(), 'ai-usage-log.json');
}

function clampNonNegative(val: unknown, fallback = 0): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return num;
}

export function estimateRoughTokensFromText(text: string): number {
  const str = String(text || '');
  if (!str) return 0;
  let cjkCount = 0;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0x4e00 && code <= 0x9fff) cjkCount++;
  }
  const otherCount = str.length - cjkCount;
  // Approximate tokenization: ~0.65 token per Chinese char + ~0.28 token per ASCII/Latin char
  return Math.max(1, Math.round(cjkCount * 0.65 + otherCount * 0.28));
}

export function matchModelPricing(
  model: string,
  provider: string,
  pricing: UsagePricingConfig
): { inputPer1MCny: number; outputPer1MCny: number; perImageCny: number } {
  const lowerModel = (model || '').toLowerCase();
  const lowerProvider = (provider || '').toLowerCase();

  if (lowerProvider.includes('ollama') || lowerProvider.includes('lm studio')) {
    return { inputPer1MCny: 0, outputPer1MCny: 0, perImageCny: 0 };
  }

  for (const rule of pricing.modelRules || []) {
    const pat = (rule.pattern || '').trim().toLowerCase();
    if (pat && lowerModel.includes(pat)) {
      return {
        inputPer1MCny: clampNonNegative(rule.inputPer1MCny),
        outputPer1MCny: clampNonNegative(rule.outputPer1MCny),
        perImageCny: clampNonNegative(rule.perImageCny),
      };
    }
  }

  return {
    inputPer1MCny: clampNonNegative(pricing.defaultInputPer1MCny, 2.0),
    outputPer1MCny: clampNonNegative(pricing.defaultOutputPer1MCny, 8.0),
    perImageCny: clampNonNegative(pricing.defaultPerImageCny, 0.15),
  };
}

export function calculateRecordCostCny(
  input: {
    kind: 'text' | 'image';
    provider: string;
    model: string;
    promptTokens: number;
    completionTokens: number;
    imageCount: number;
    reportedCostUsd?: number;
  },
  pricing: UsagePricingConfig
): number {
  const rate = clampNonNegative(pricing.usdToCnyRate, 7.25) || 7.25;
  if (typeof input.reportedCostUsd === 'number' && Number.isFinite(input.reportedCostUsd) && input.reportedCostUsd >= 0) {
    return Number((input.reportedCostUsd * rate).toFixed(6));
  }

  const matched = matchModelPricing(input.model, input.provider, pricing);
  if (input.kind === 'image') {
    const imgPrice = matched.perImageCny > 0 ? matched.perImageCny : clampNonNegative(pricing.defaultPerImageCny, 0.15);
    const count = Math.max(1, Math.round(input.imageCount || 1));
    return Number((imgPrice * count).toFixed(6));
  }

  const inCost = (clampNonNegative(input.promptTokens) / 1_000_000) * matched.inputPer1MCny;
  const outCost = (clampNonNegative(input.completionTokens) / 1_000_000) * matched.outputPer1MCny;
  return Number((inCost + outCost).toFixed(6));
}

function normalizePricingConfig(raw?: Partial<UsagePricingConfig>): UsagePricingConfig {
  const rules = Array.isArray(raw?.modelRules) && raw.modelRules.length > 0
    ? raw.modelRules
        .filter((r) => r && typeof r.pattern === 'string' && r.pattern.trim())
        .slice(0, 60)
        .map((r) => ({
          pattern: r.pattern.trim().slice(0, 80),
          label: String(r.label || r.pattern).trim().slice(0, 60),
          inputPer1MCny: clampNonNegative(r.inputPer1MCny),
          outputPer1MCny: clampNonNegative(r.outputPer1MCny),
          perImageCny: clampNonNegative(r.perImageCny),
        }))
    : DEFAULT_PRICING_CONFIG.modelRules;

  return {
    usdToCnyRate: clampNonNegative(raw?.usdToCnyRate, DEFAULT_PRICING_CONFIG.usdToCnyRate) || 7.25,
    defaultInputPer1MCny: clampNonNegative(raw?.defaultInputPer1MCny, DEFAULT_PRICING_CONFIG.defaultInputPer1MCny),
    defaultOutputPer1MCny: clampNonNegative(raw?.defaultOutputPer1MCny, DEFAULT_PRICING_CONFIG.defaultOutputPer1MCny),
    defaultPerImageCny: clampNonNegative(raw?.defaultPerImageCny, DEFAULT_PRICING_CONFIG.defaultPerImageCny),
    modelRules: rules,
  };
}

let writeQueue: Promise<unknown> = Promise.resolve();

export async function readUsageStore(overridePath?: string): Promise<UsageStoreData> {
  const filePath = getUsageFilePath(overridePath);
  try {
    if (!fs.existsSync(filePath)) {
      return {
        version: 1,
        pricing: normalizePricingConfig(DEFAULT_PRICING_CONFIG),
        records: [],
      };
    }
    const raw = await fs.promises.readFile(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    return {
      version: 1,
      pricing: normalizePricingConfig(parsed?.pricing),
      records: Array.isArray(parsed?.records) ? parsed.records : [],
    };
  } catch {
    return {
      version: 1,
      pricing: normalizePricingConfig(DEFAULT_PRICING_CONFIG),
      records: [],
    };
  }
}

async function mutateUsageStore<T>(
  mutator: (store: UsageStoreData) => T | Promise<T>,
  overridePath?: string
): Promise<T> {
  const filePath = getUsageFilePath(overridePath);
  const run = async (): Promise<T> => {
    const store = await readUsageStore(overridePath);
    const result = await mutator(store);
    await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
    await fs.promises.writeFile(filePath, JSON.stringify(store, null, 2), 'utf-8');
    return result;
  };
  const next = writeQueue.then(run, run);
  writeQueue = next.catch(() => {});
  return next;
}

export async function recordAiUsage(
  entry: {
    action: string;
    actionLabel: string;
    kind: 'text' | 'image';
    provider: string;
    model: string;
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
    imageCount?: number;
    usageSource?: 'api' | 'estimated';
    reportedCostUsd?: number;
  },
  overridePath?: string
): Promise<UsageRecord | null> {
  try {
    return await mutateUsageStore((store) => {
      const promptTokens = Math.round(clampNonNegative(entry.promptTokens));
      const completionTokens = Math.round(clampNonNegative(entry.completionTokens));
      const totalTokens = Math.round(
        clampNonNegative(entry.totalTokens) || promptTokens + completionTokens
      );
      const imageCount = entry.kind === 'image' ? Math.max(1, Math.round(clampNonNegative(entry.imageCount, 1))) : 0;

      const estimatedCostCny = calculateRecordCostCny(
        {
          kind: entry.kind,
          provider: entry.provider,
          model: entry.model,
          promptTokens,
          completionTokens,
          imageCount,
          reportedCostUsd: entry.reportedCostUsd,
        },
        store.pricing
      );

      const record: UsageRecord = {
        id: `u-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        timestampMs: Date.now(),
        action: entry.action || 'unknown',
        actionLabel: entry.actionLabel || entry.action || 'AI 调用',
        kind: entry.kind,
        provider: entry.provider || '通用接口',
        model: entry.model || 'unknown',
        promptTokens,
        completionTokens,
        totalTokens,
        imageCount,
        usageSource: entry.usageSource || 'api',
        ...(typeof entry.reportedCostUsd === 'number' && Number.isFinite(entry.reportedCostUsd)
          ? { reportedCostUsd: entry.reportedCostUsd }
          : {}),
        estimatedCostCny,
      };

      store.records.unshift(record);
      if (store.records.length > MAX_USAGE_RECORDS) {
        store.records = store.records.slice(0, MAX_USAGE_RECORDS);
      }
      return record;
    }, overridePath);
  } catch (err) {
    console.warn('[usageTracker] Failed to persist AI usage record:', err);
    return null;
  }
}

export async function updateUsagePricing(
  nextPricing: Partial<UsagePricingConfig>,
  overridePath?: string
): Promise<UsagePricingConfig> {
  return mutateUsageStore((store) => {
    store.pricing = normalizePricingConfig({
      ...store.pricing,
      ...nextPricing,
      modelRules: nextPricing.modelRules ?? store.pricing.modelRules,
    });
    // Recalculate estimated cost on existing records with the updated pricing
    store.records = store.records.map((rec) => ({
      ...rec,
      estimatedCostCny: calculateRecordCostCny(
        {
          kind: rec.kind,
          provider: rec.provider,
          model: rec.model,
          promptTokens: rec.promptTokens,
          completionTokens: rec.completionTokens,
          imageCount: rec.imageCount,
          reportedCostUsd: rec.reportedCostUsd,
        },
        store.pricing
      ),
    }));
    return store.pricing;
  }, overridePath);
}

export async function clearUsageRecords(overridePath?: string): Promise<void> {
  await mutateUsageStore((store) => {
    store.records = [];
  }, overridePath);
}

function emptyBucket(): UsageAggregateBucket {
  return {
    calls: 0,
    textCalls: 0,
    imageCalls: 0,
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    imageCount: 0,
    estimatedCostCny: 0,
    apiVerifiedCalls: 0,
  };
}

function addToBucket(bucket: UsageAggregateBucket, rec: UsageRecord) {
  bucket.calls += 1;
  if (rec.kind === 'image') bucket.imageCalls += 1;
  else bucket.textCalls += 1;
  bucket.promptTokens += clampNonNegative(rec.promptTokens);
  bucket.completionTokens += clampNonNegative(rec.completionTokens);
  bucket.totalTokens += clampNonNegative(rec.totalTokens);
  bucket.imageCount += clampNonNegative(rec.imageCount);
  bucket.estimatedCostCny = Number((bucket.estimatedCostCny + clampNonNegative(rec.estimatedCostCny)).toFixed(6));
  if (rec.usageSource === 'api') bucket.apiVerifiedCalls += 1;
}

export async function getUsageSummary(overridePath?: string): Promise<{
  today: UsageAggregateBucket;
  month: UsageAggregateBucket;
  allTime: UsageAggregateBucket;
  byModel: ModelUsageBreakdown[];
  recent: UsageRecord[];
  pricing: UsagePricingConfig;
}> {
  const store = await readUsageStore(overridePath);
  const now = new Date();
  const startOfTodayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfMonthMs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

  const today = emptyBucket();
  const month = emptyBucket();
  const allTime = emptyBucket();
  const modelMap = new Map<string, ModelUsageBreakdown>();

  for (const rec of store.records) {
    addToBucket(allTime, rec);
    if (rec.timestampMs >= startOfMonthMs) addToBucket(month, rec);
    if (rec.timestampMs >= startOfTodayMs) addToBucket(today, rec);

    const key = `${rec.kind}::${rec.provider}::${rec.model}`;
    const existing = modelMap.get(key);
    if (existing) {
      existing.calls += 1;
      existing.promptTokens += clampNonNegative(rec.promptTokens);
      existing.completionTokens += clampNonNegative(rec.completionTokens);
      existing.totalTokens += clampNonNegative(rec.totalTokens);
      existing.imageCount += clampNonNegative(rec.imageCount);
      existing.estimatedCostCny = Number(
        (existing.estimatedCostCny + clampNonNegative(rec.estimatedCostCny)).toFixed(6)
      );
    } else {
      modelMap.set(key, {
        model: rec.model,
        provider: rec.provider,
        kind: rec.kind,
        calls: 1,
        promptTokens: clampNonNegative(rec.promptTokens),
        completionTokens: clampNonNegative(rec.completionTokens),
        totalTokens: clampNonNegative(rec.totalTokens),
        imageCount: clampNonNegative(rec.imageCount),
        estimatedCostCny: Number(clampNonNegative(rec.estimatedCostCny).toFixed(6)),
      });
    }
  }

  const byModel = Array.from(modelMap.values()).sort(
    (a, b) => b.estimatedCostCny - a.estimatedCostCny || b.totalTokens - a.totalTokens
  );

  return {
    today,
    month,
    allTime,
    byModel,
    recent: store.records.slice(0, 60),
    pricing: store.pricing,
  };
}
