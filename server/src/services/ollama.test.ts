import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MockAgent, type Dispatcher } from 'undici';
import { callOllama, OllamaError } from './ollama.js';

const HOST = 'http://127.0.0.1:11434';
const ENDPOINT_PATH = '/api/chat';

let mockAgent: MockAgent;

function chatResponse(content: unknown): object {
  return {
    message: { role: 'assistant', content: typeof content === 'string' ? content : JSON.stringify(content) },
    done: true,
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

describe('callOllama', () => {
  it('parses a valid response and returns items with attempts=1', async () => {
    const items = [{ nodeIndex: 0, original: '伏务', replacement: '服务', reason: '形近字' }];
    intercept(() => ({ status: 200, body: chatResponse({ items }) }));

    const out = await callOllama({
      url: HOST,
      model: 'qwen2.5-coder:1.5b',
      candidates: [{ index: 0, text: '按需自助伏务' }],
      timeoutMs: 5000,
      retries: 2,
      dispatcher: mockAgent as unknown as Dispatcher,
    });

    expect(out.attempts).toBe(1);
    expect(out.items).toEqual(items);
  });

  it('retries once and succeeds on the second attempt', async () => {
    let calls = 0;
    intercept(() => {
      calls++;
      if (calls === 1) return { status: 500, body: { error: 'boom' } };
      return { status: 200, body: chatResponse({ items: [] }) };
    });
    // mockAgent intercepts each request anew; we need to add a second interceptor.
    intercept(() => ({ status: 200, body: chatResponse({ items: [] }) }));

    const out = await callOllama({
      url: HOST,
      model: 'm',
      candidates: [{ index: 0, text: 'x' }],
      timeoutMs: 2000,
      retries: 2,
      dispatcher: mockAgent as unknown as Dispatcher,
    });
    expect(out.attempts).toBe(2);
    expect(out.items).toEqual([]);
  });

  it('throws OllamaError after exhausting retries on persistent HTTP errors', async () => {
    intercept(() => ({ status: 503, body: { error: 'unavailable' } }));
    intercept(() => ({ status: 503, body: { error: 'unavailable' } }));
    intercept(() => ({ status: 503, body: { error: 'unavailable' } }));

    await expect(
      callOllama({
        url: HOST,
        model: 'm',
        candidates: [{ index: 0, text: 'x' }],
        timeoutMs: 2000,
        retries: 2,
        dispatcher: mockAgent as unknown as Dispatcher,
      }),
    ).rejects.toBeInstanceOf(OllamaError);
  });

  it('throws OllamaError when message.content is not valid JSON', async () => {
    intercept(() => ({ status: 200, body: chatResponse('not-json-at-all') }));
    intercept(() => ({ status: 200, body: chatResponse('not-json-at-all') }));
    intercept(() => ({ status: 200, body: chatResponse('not-json-at-all') }));

    await expect(
      callOllama({
        url: HOST,
        model: 'm',
        candidates: [{ index: 0, text: 'x' }],
        timeoutMs: 2000,
        retries: 2,
        dispatcher: mockAgent as unknown as Dispatcher,
      }),
    ).rejects.toBeInstanceOf(OllamaError);
  });

  it('throws OllamaError when schema validation fails', async () => {
    intercept(() => ({ status: 200, body: chatResponse({ items: [{ nodeIndex: 'not-a-number' }] }) }));
    intercept(() => ({ status: 200, body: chatResponse({ items: [{ nodeIndex: 'not-a-number' }] }) }));
    intercept(() => ({ status: 200, body: chatResponse({ items: [{ nodeIndex: 'not-a-number' }] }) }));

    await expect(
      callOllama({
        url: HOST,
        model: 'm',
        candidates: [{ index: 0, text: 'x' }],
        timeoutMs: 2000,
        retries: 2,
        dispatcher: mockAgent as unknown as Dispatcher,
      }),
    ).rejects.toBeInstanceOf(OllamaError);
  });
});
