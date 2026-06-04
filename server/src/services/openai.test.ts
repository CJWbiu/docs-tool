import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MockAgent, type Dispatcher } from 'undici';
import { callOpenAI } from './openai.js';
import { LlmError } from './llm.js';

const HOST = 'https://api.openai.com';
const BASE_URL = `${HOST}/v1`;
const ENDPOINT_PATH = '/v1/chat/completions';

let mockAgent: MockAgent;

function chatResponse(content: unknown): object {
  return {
    id: 'chatcmpl-test',
    object: 'chat.completion',
    choices: [
      {
        index: 0,
        message: {
          role: 'assistant',
          content: typeof content === 'string' ? content : JSON.stringify(content),
        },
        finish_reason: 'stop',
      },
    ],
  };
}

function intercept(reply: (req: { path: string }) => { status: number; body: object | string }): void {
  const pool = mockAgent.get(HOST);
  pool
    .intercept({ path: ENDPOINT_PATH, method: 'POST' })
    .reply((req) => {
      const r = reply(req);
      return { statusCode: r.status, data: r.body };
    });
}

beforeEach(() => {
  mockAgent = new MockAgent();
  mockAgent.disableNetConnect();
});

afterEach(async () => {
  await mockAgent.close();
});

describe('callOpenAI', () => {
  it('parses a valid response and returns items with attempts=1', async () => {
    const items = [{ nodeIndex: 0, original: '伏务', replacement: '服务', reason: '形近字' }];
    intercept(() => ({ status: 200, body: chatResponse({ items }) }));

    const out = await callOpenAI({
      baseUrl: BASE_URL,
      apiKey: 'sk-test',
      model: 'gpt-4o-mini',
      candidates: [{ index: 0, text: '按需自助伏务' }],
      timeoutMs: 5000,
      retries: 2,
      dispatcher: mockAgent as unknown as Dispatcher,
    });

    expect(out.attempts).toBe(1);
    expect(out.items).toEqual(items);
  });

  it('retries once and succeeds on the second attempt', async () => {
    intercept(() => ({ status: 500, body: { error: 'boom' } }));
    intercept(() => ({ status: 200, body: chatResponse({ items: [] }) }));

    const out = await callOpenAI({
      baseUrl: BASE_URL,
      apiKey: 'sk-test',
      model: 'gpt-4o-mini',
      candidates: [{ index: 0, text: 'x' }],
      timeoutMs: 2000,
      retries: 2,
      dispatcher: mockAgent as unknown as Dispatcher,
    });
    expect(out.attempts).toBe(2);
    expect(out.items).toEqual([]);
  });

  it('throws LlmError after exhausting retries on persistent HTTP errors', async () => {
    intercept(() => ({ status: 503, body: { error: 'unavailable' } }));
    intercept(() => ({ status: 503, body: { error: 'unavailable' } }));
    intercept(() => ({ status: 503, body: { error: 'unavailable' } }));

    await expect(
      callOpenAI({
        baseUrl: BASE_URL,
        apiKey: 'sk-test',
        model: 'gpt-4o-mini',
        candidates: [{ index: 0, text: 'x' }],
        timeoutMs: 2000,
        retries: 2,
        dispatcher: mockAgent as unknown as Dispatcher,
      }),
    ).rejects.toBeInstanceOf(LlmError);
  });

  it('sends thinking disabled for DeepSeek V4', async () => {
    let capturedBody = '';
    const pool = mockAgent.get(HOST);
    pool
      .intercept({ path: ENDPOINT_PATH, method: 'POST' })
      .reply((req) => {
        capturedBody = req.body as string;
        return { statusCode: 200, data: chatResponse({ items: [] }) };
      });

    await callOpenAI({
      baseUrl: BASE_URL,
      apiKey: 'sk-test',
      model: 'deepseek-v4-flash',
      candidates: [{ index: 0, text: 'x' }],
      timeoutMs: 2000,
      retries: 0,
      dispatcher: mockAgent as unknown as Dispatcher,
      disableThinking: true,
    });

    const parsed = JSON.parse(capturedBody) as { thinking?: { type?: string } };
    expect(parsed.thinking).toEqual({ type: 'disabled' });
  });

  it('throws LlmError when message.content is not valid JSON', async () => {
    intercept(() => ({ status: 200, body: chatResponse('not-json-at-all') }));
    intercept(() => ({ status: 200, body: chatResponse('not-json-at-all') }));
    intercept(() => ({ status: 200, body: chatResponse('not-json-at-all') }));

    await expect(
      callOpenAI({
        baseUrl: BASE_URL,
        apiKey: 'sk-test',
        model: 'gpt-4o-mini',
        candidates: [{ index: 0, text: 'x' }],
        timeoutMs: 2000,
        retries: 2,
        dispatcher: mockAgent as unknown as Dispatcher,
      }),
    ).rejects.toBeInstanceOf(LlmError);
  });
});
