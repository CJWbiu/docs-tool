import path from 'node:path';
import { z } from 'zod';
import { DEFAULT_CONFIG, CONFIG_FILE } from './constants.js';
import { readJson, writeJson } from './store/jsonStore.js';
import type { Config } from './types.js';

const ConfigPatchSchema = z
  .object({
    provider: z.enum(['ollama', 'openai', 'deepseek']),
    ollamaUrl: z.string().url(),
    openaiBaseUrl: z.string().url(),
    openaiApiKey: z.string(),
    model: z.string().min(1),
    structuralTags: z.array(z.string().min(1)).min(1),
    maxChunkChars: z.number().int().positive().max(100_000),
    maxConcurrentFiles: z.number().int().positive().max(20),
    requestTimeoutMs: z.number().int().positive().max(600_000),
    retries: z.number().int().nonnegative().max(10),
  })
  .partial();

export type ConfigPatch = z.infer<typeof ConfigPatchSchema>;

let configPath = path.resolve(CONFIG_FILE);

export function setConfigPath(p: string): void {
  configPath = path.resolve(p);
}

export async function getConfig(): Promise<Config> {
  const stored = await readJson<Partial<Config>>(configPath, {});
  return mergeConfig(stored);
}

export async function updateConfig(patch: unknown): Promise<Config> {
  const parsed = ConfigPatchSchema.parse(patch);
  const current = await getConfig();
  const next: Config = mergeConfig({ ...current, ...parsed });
  await writeJson(configPath, next);
  return next;
}

export function validateConfigPatch(patch: unknown): { ok: true; value: ConfigPatch } | { ok: false; issues: z.ZodIssue[] } {
  const result = ConfigPatchSchema.safeParse(patch);
  if (result.success) return { ok: true, value: result.data };
  return { ok: false, issues: result.error.issues };
}

function mergeConfig(partial: Partial<Config>): Config {
  return {
    provider: partial.provider ?? DEFAULT_CONFIG.provider,
    ollamaUrl: partial.ollamaUrl ?? DEFAULT_CONFIG.ollamaUrl,
    openaiBaseUrl: partial.openaiBaseUrl ?? DEFAULT_CONFIG.openaiBaseUrl,
    openaiApiKey: partial.openaiApiKey ?? DEFAULT_CONFIG.openaiApiKey,
    model: partial.model ?? DEFAULT_CONFIG.model,
    structuralTags:
      partial.structuralTags && partial.structuralTags.length > 0
        ? [...partial.structuralTags]
        : [...DEFAULT_CONFIG.structuralTags],
    maxChunkChars: partial.maxChunkChars ?? DEFAULT_CONFIG.maxChunkChars,
    maxConcurrentFiles: partial.maxConcurrentFiles ?? DEFAULT_CONFIG.maxConcurrentFiles,
    requestTimeoutMs: partial.requestTimeoutMs ?? DEFAULT_CONFIG.requestTimeoutMs,
    retries: partial.retries ?? DEFAULT_CONFIG.retries,
  };
}
