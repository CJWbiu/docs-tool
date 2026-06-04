import path from 'node:path';
import { z } from 'zod';
import { DEFAULT_CONFIG, DEEPSEEK_BASE_URL, CONFIG_FILE } from './constants.js';
import { readJson, writeJson } from './store/jsonStore.js';
import type { Config, ResolvedConfig } from './types.js';

// ---- schema ----

const LlmProviderConfigSchema = z.object({
  model: z.string().min(1),
  url: z.string().optional(),
  baseUrl: z.string().optional(),
  apiKey: z.string().optional(),
});

const ConfigSchema = z.object({
  currentProvider: z.enum(['ollama', 'openai', 'deepseek']),
  providers: z.object({
    ollama: LlmProviderConfigSchema.partial(),
    deepseek: LlmProviderConfigSchema.partial(),
    openai: LlmProviderConfigSchema.partial(),
  }).partial(),
  structuralTags: z.array(z.string().min(1)).min(1),
  maxChunkChars: z.number().int().positive().max(100_000),
  maxConcurrentFiles: z.number().int().positive().max(20),
  requestTimeoutMs: z.number().int().positive().max(600_000),
  retries: z.number().int().nonnegative().max(10),
});

export type ConfigPatch = Partial<z.input<typeof ConfigSchema>>;

// ---- paths ----

let configPath = path.resolve(CONFIG_FILE);

export function setConfigPath(p: string): void {
  configPath = path.resolve(p);
}

// ---- get / update ----

export async function getConfig(): Promise<Config> {
  const stored = await readJson<Partial<Config>>(configPath, {});
  return mergeConfig(stored);
}

export async function updateConfig(patch: unknown): Promise<Config> {
  const parsed = ConfigSchema.partial().parse(patch) as Partial<Config>;
  const current = await getConfig();
  const next = deepMerge(current, parsed);
  await writeJson(configPath, next);
  return next;
}

export function validateConfigPatch(patch: unknown): { ok: true; value: ConfigPatch } | { ok: false; issues: z.ZodIssue[] } {
  const result = ConfigSchema.partial().safeParse(patch);
  if (result.success) return { ok: true, value: result.data as ConfigPatch };
  return { ok: false, issues: result.error.issues };
}

// ---- resolve ----

/** 将多提供方 Config 解析为运行时扁平配置。 */
export function resolveConfig(config: Config): ResolvedConfig {
  const p = config.currentProvider;
  const pc = config.providers[p];
  return {
    provider: p,
    ollamaUrl: config.providers.ollama.url ?? DEFAULT_CONFIG.providers.ollama.url ?? '',
    openaiBaseUrl:
      (p === 'ollama' ? '' : pc.baseUrl) ||
      (p === 'deepseek' ? DEEPSEEK_BASE_URL : DEFAULT_CONFIG.providers.openai.baseUrl ?? ''),
    openaiApiKey: pc.apiKey ?? '',
    model: pc.model,
    structuralTags: [...config.structuralTags],
    maxChunkChars: config.maxChunkChars,
    maxConcurrentFiles: config.maxConcurrentFiles,
    requestTimeoutMs: config.requestTimeoutMs,
    retries: config.retries,
  };
}

// ---- helpers ----

function mergeConfig(partial: Partial<Config>): Config {
  const defaults = DEFAULT_CONFIG;
  return {
    currentProvider: partial.currentProvider ?? defaults.currentProvider,
    providers: {
      ollama: { ...defaults.providers.ollama, ...partial.providers?.ollama },
      deepseek: { ...defaults.providers.deepseek, ...partial.providers?.deepseek },
      openai: { ...defaults.providers.openai, ...partial.providers?.openai },
    },
    structuralTags:
      partial.structuralTags && partial.structuralTags.length > 0
        ? [...partial.structuralTags]
        : [...defaults.structuralTags],
    maxChunkChars: partial.maxChunkChars ?? defaults.maxChunkChars,
    maxConcurrentFiles: partial.maxConcurrentFiles ?? defaults.maxConcurrentFiles,
    requestTimeoutMs: partial.requestTimeoutMs ?? defaults.requestTimeoutMs,
    retries: partial.retries ?? defaults.retries,
  };
}

function deepMerge<T extends object>(target: T, patch: Partial<T>): T {
  const result = { ...target };
  for (const key of Object.keys(patch as object) as (keyof T)[]) {
    const pv = patch[key];
    if (pv === undefined || pv === null) continue;
    const tv = result[key];
    if (typeof pv === 'object' && !Array.isArray(pv) && tv !== null && typeof tv === 'object' && !Array.isArray(tv)) {
      (result as Record<string, unknown>)[key as string] = deepMerge(tv, pv as Partial<typeof tv>);
    } else {
      result[key] = pv as T[keyof T];
    }
  }
  return result;
}
