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

export interface OpenAIRequest {
  /** OpenAI 或兼容服务的基础地址，例如 https://api.openai.com/v1。 */
  baseUrl: string;
  /** API key；自托管 OpenAI 兼容服务允许为空字符串。 */
  apiKey: string;
  model: string;
  candidates: readonly PromptCandidate[];
  contextBefore?: readonly PromptContext[];
  contextAfter?: readonly PromptContext[];
  timeoutMs: number;
  retries: number;
  dispatcher?: Dispatcher;
  /** DeepSeek V4 等：关闭默认 thinking，保证 JSON 输出稳定。 */
  disableThinking?: boolean;
  /** runWithRetry 日志中的 provider 名称。 */
  providerLabel?: string;
}

export async function callOpenAI(req: OpenAIRequest): Promise<LlmResult> {
  const userPrompt = buildUserPrompt(
    req.candidates,
    req.contextBefore ?? [],
    req.contextAfter ?? [],
  );
  const payload: Record<string, unknown> = {
    model: req.model,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userPrompt },
    ],
    temperature: 0,
    response_format: { type: 'json_object' },
    stream: false,
  };
  if (req.disableThinking) {
    payload.thinking = { type: 'disabled' };
  }
  const body = JSON.stringify(payload);

  const endpoint = joinUrl(req.baseUrl, '/chat/completions');

  return runWithRetry(req.providerLabel ?? 'OpenAI', req.retries + 1, () =>
    once(endpoint, body, req.apiKey, req.timeoutMs, req.dispatcher),
  );
}

async function once(
  endpoint: string,
  body: string,
  apiKey: string,
  timeoutMs: number,
  injected?: Dispatcher,
): Promise<LlmItem[]> {
  const dispatcher =
    injected ?? new Agent({ bodyTimeout: timeoutMs, headersTimeout: timeoutMs });
  const ownDispatcher = injected === undefined;
  try {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (apiKey) headers['authorization'] = `Bearer ${apiKey}`;

    const { statusCode, body: respBody } = await request(endpoint, {
      method: 'POST',
      headers,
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
        `OpenAI response missing choices[0].message.content: ${JSON.stringify(outer).slice(0, 200)}`,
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
  const choices = o.choices;
  if (!Array.isArray(choices) || choices.length === 0) return undefined;
  const first = choices[0];
  if (typeof first !== 'object' || first === null) return undefined;
  const msg = (first as Record<string, unknown>).message;
  if (typeof msg !== 'object' || msg === null) return undefined;
  return (msg as Record<string, unknown>).content;
}
