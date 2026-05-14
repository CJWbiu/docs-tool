import { Agent, request, type Dispatcher } from 'undici';
import { SYSTEM_PROMPT, buildUserPrompt } from './ollama.prompts.js';
import type { PromptCandidate, PromptContext } from './ollama.prompts.js';
import {
  LlmError,
  joinUrl,
  parseItemsFromJsonString,
  runWithRetry,
  type LlmItem,
  type LlmResult,
} from './llm.js';

/** @deprecated 保留 OllamaError 仅为向后兼容，新代码请使用 LlmError。 */
export const OllamaError = LlmError;
export type OllamaError = LlmError;

export type OllamaItem = LlmItem;

export interface OllamaRequest {
  url: string;
  model: string;
  candidates: readonly PromptCandidate[];
  contextBefore?: readonly PromptContext[];
  contextAfter?: readonly PromptContext[];
  timeoutMs: number;
  retries: number;
  /** 可选注入 dispatcher，主要用于测试。 */
  dispatcher?: Dispatcher;
}

export type OllamaResult = LlmResult;

export async function callOllama(req: OllamaRequest): Promise<OllamaResult> {
  const userPrompt = buildUserPrompt(
    req.candidates,
    req.contextBefore ?? [],
    req.contextAfter ?? [],
  );
  const body = JSON.stringify({
    model: req.model,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userPrompt },
    ],
    format: 'json',
    stream: false,
    options: { temperature: 0 },
  });

  const endpoint = joinUrl(req.url, '/api/chat');

  return runWithRetry('Ollama', req.retries + 1, () =>
    once(endpoint, body, req.timeoutMs, req.dispatcher),
  );
}

async function once(
  endpoint: string,
  body: string,
  timeoutMs: number,
  injected?: Dispatcher,
): Promise<OllamaItem[]> {
  const dispatcher =
    injected ?? new Agent({ bodyTimeout: timeoutMs, headersTimeout: timeoutMs });
  const ownDispatcher = injected === undefined;
  try {
    const { statusCode, body: respBody } = await request(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      dispatcher,
    });
    const raw = await respBody.text();
    if (statusCode < 200 || statusCode >= 300) {
      throw new LlmError(`HTTP ${statusCode}: ${raw.slice(0, 200)}`);
    }

    let outer: unknown;
    try {
      outer = JSON.parse(raw);
    } catch (err) {
      throw new LlmError(`Response is not JSON: ${raw.slice(0, 200)}`, err);
    }

    const messageContent = extractMessageContent(outer);
    if (typeof messageContent !== 'string') {
      throw new LlmError(
        `Ollama response missing message.content: ${JSON.stringify(outer).slice(0, 200)}`,
      );
    }

    return parseItemsFromJsonString(messageContent);
  } finally {
    if (ownDispatcher) {
      await (dispatcher as Agent).close().catch(() => {});
    }
  }
}

function extractMessageContent(outer: unknown): unknown {
  if (typeof outer !== 'object' || outer === null) return undefined;
  const o = outer as Record<string, unknown>;
  const msg = o.message;
  if (typeof msg !== 'object' || msg === null) return undefined;
  return (msg as Record<string, unknown>).content;
}
