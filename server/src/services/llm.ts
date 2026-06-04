import { z } from 'zod';
import type { Dispatcher } from 'undici';
import type { PromptCandidate, PromptContext } from './ollama.prompts.js';

/**
 * Provider-agnostic 校对项 schema。
 * 不同 LLM provider（Ollama / OpenAI 兼容接口等）最终都要返回这个结构。
 */
export const LlmItemSchema = z.object({
  nodeIndex: z.number().int().nonnegative(),
  original: z.string().min(1),
  replacement: z.string(),
  reason: z.string().default(''),
});

export const LlmResponseSchema = z.object({
  items: z.array(LlmItemSchema).default([]),
});

export type LlmItem = z.infer<typeof LlmItemSchema>;

export class LlmError extends Error {
  public readonly innerCause?: unknown;

  constructor(message: string, innerCause?: unknown) {
    super(message);
    this.name = 'LlmError';
    this.innerCause = innerCause;
  }
}

export type LlmProvider = 'ollama' | 'openai' | 'deepseek';

/**
 * 上层调用 callLlm 时传入的统一参数。具体走哪个 provider 由 `provider` 决定，
 * 但所有 provider 的连接信息都包含在这里——不在调用点再做分支判断。
 */
export interface LlmCallOptions {
  provider: LlmProvider;
  /** Ollama 基础地址，如 http://127.0.0.1:11434。 */
  ollamaUrl: string;
  /** OpenAI / DeepSeek 等兼容服务的基础地址。 */
  openaiBaseUrl: string;
  /** OpenAI / DeepSeek API key（自托管兼容服务可为空字符串）。 */
  openaiApiKey: string;
  /** 模型名；Ollama 用本地模型名，OpenAI 用 gpt-4o-mini，DeepSeek 用 deepseek-v4-flash 等。 */
  model: string;
  candidates: readonly PromptCandidate[];
  contextBefore?: readonly PromptContext[];
  contextAfter?: readonly PromptContext[];
  timeoutMs: number;
  retries: number;
  /** 可选注入 dispatcher，主要用于测试。 */
  dispatcher?: Dispatcher;
}

export interface LlmResult {
  items: LlmItem[];
  /** 实际请求次数（含重试），用于日志/统计。 */
  attempts: number;
}

/**
 * 统一的重试 + 错误包装外壳。具体 provider 只负责一次性的 HTTP 调用与解析。
 */
export async function runWithRetry(
  providerName: string,
  attempts: number,
  fn: () => Promise<LlmItem[]>,
): Promise<LlmResult> {
  const maxAttempts = Math.max(1, attempts);
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const items = await fn();
      return { items, attempts: attempt };
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        await sleep(backoffMs(attempt));
      }
    }
  }
  throw new LlmError(
    `${providerName} call failed after ${maxAttempts} attempts: ${formatErr(lastError)}`,
    lastError,
  );
}

export function parseItemsFromJsonString(raw: string): LlmItem[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new LlmError(`LLM content is not JSON: ${raw.slice(0, 200)}`, err);
  }
  const validated = LlmResponseSchema.safeParse(parsed);
  if (!validated.success) {
    throw new LlmError(`Schema validation failed: ${validated.error.message}`);
  }
  return validated.data.items;
}

export function joinUrl(base: string, path: string): string {
  const b = base.endsWith('/') ? base.slice(0, -1) : base;
  const p = path.startsWith('/') ? path : `/${path}`;
  return b + p;
}

function backoffMs(attempt: number): number {
  return Math.min(500 * 2 ** (attempt - 1), 4000);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatErr(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

/**
 * Provider 路由：根据 opts.provider 选择具体调用。
 * 真正的 HTTP 调用在 ollama.ts / openai.ts 里。
 */
export async function callLlm(opts: LlmCallOptions): Promise<LlmResult> {
  // 动态 import 避免循环引用：ollama.ts/openai.ts 也会用 llm.ts 里的工具函数
  if (opts.provider === 'openai' || opts.provider === 'deepseek') {
    const { callOpenAI } = await import('./openai.js');
    return callOpenAI({
      baseUrl: opts.openaiBaseUrl,
      apiKey: opts.openaiApiKey,
      model: opts.model,
      candidates: opts.candidates,
      contextBefore: opts.contextBefore,
      contextAfter: opts.contextAfter,
      timeoutMs: opts.timeoutMs,
      retries: opts.retries,
      dispatcher: opts.dispatcher,
      /** V4 默认开启 thinking，校对任务需要稳定 JSON，故关闭。 */
      disableThinking: opts.provider === 'deepseek',
      providerLabel: opts.provider === 'deepseek' ? 'DeepSeek' : 'OpenAI',
    });
  }
  const { callOllama } = await import('./ollama.js');
  return callOllama({
    url: opts.ollamaUrl,
    model: opts.model,
    candidates: opts.candidates,
    contextBefore: opts.contextBefore,
    contextAfter: opts.contextAfter,
    timeoutMs: opts.timeoutMs,
    retries: opts.retries,
    dispatcher: opts.dispatcher,
  });
}
