import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MockAgent, type Dispatcher } from 'undici';
import { detectChunk } from './detector.js';
import type { Chunk } from '../types.js';

const HOST = 'http://127.0.0.1:11434';
const ENDPOINT_PATH = '/api/chat';

let mockAgent: MockAgent;

function intercept(body: unknown, status = 200): void {
  mockAgent
    .get(HOST)
    .intercept({ path: ENDPOINT_PATH, method: 'POST' })
    .reply(status, {
      message: {
        role: 'assistant',
        content: typeof body === 'string' ? body : JSON.stringify(body),
      },
      done: true,
    });
}

function makeChunk(overrides?: Partial<Chunk>): Chunk {
  return {
    id: 'fileA-c0',
    fileId: 'fileA',
    nodes: [
      { path: '/concept[1]/title[1]', text: '云计算概述', start: 100, end: 105 },
      { path: '/concept[1]/conbody[1]/ul[1]/li[1]', text: '按需自助伏务', start: 200, end: 206 },
      { path: '/concept[1]/conbody[1]/ul[1]/li[2]', text: '可计量服务', start: 300, end: 305 },
    ],
    contextBefore: [],
    contextAfter: [],
    ...overrides,
  };
}

const baseOpts = {
  fileName: 'a.xml',
  provider: 'ollama' as const,
  ollamaUrl: HOST,
  openaiBaseUrl: 'https://api.openai.com/v1',
  openaiApiKey: '',
  model: 'm',
  timeoutMs: 2000,
  retries: 0,
};

beforeEach(() => {
  mockAgent = new MockAgent();
  mockAgent.disableNetConnect();
});

afterEach(async () => {
  await mockAgent.close();
});

describe('detectChunk', () => {
  it('produces a Suggestion with correct absolute offsets', async () => {
    intercept({
      items: [{ nodeIndex: 1, original: '伏务', replacement: '服务', reason: '形近字' }],
    });

    const chunk = makeChunk();
    const result = await detectChunk(chunk, {
      ...baseOpts,
      dispatcher: mockAgent as unknown as Dispatcher,
    });

    expect(result.errors).toEqual([]);
    expect(result.suggestions).toHaveLength(1);
    const s = result.suggestions[0]!;
    expect(s.fileId).toBe('fileA');
    expect(s.fileName).toBe('a.xml');
    expect(s.original).toBe('伏务');
    expect(s.replacement).toBe('服务');
    expect(s.absoluteStart).toBe(200 + '按需自助'.length);
    expect(s.absoluteEnd).toBe(s.absoluteStart + '伏务'.length);
    expect(s.path).toBe('/concept[1]/conbody[1]/ul[1]/li[1]');
    expect(s.status).toBe('pending');
  });

  it('drops items whose nodeIndex is out of range and records an error', async () => {
    intercept({
      items: [{ nodeIndex: 99, original: 'x', replacement: 'y', reason: '' }],
    });

    const result = await detectChunk(makeChunk(), {
      ...baseOpts,
      dispatcher: mockAgent as unknown as Dispatcher,
    });
    expect(result.suggestions).toHaveLength(0);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]!.message).toContain('out of range');
  });

  it("drops items whose original isn't found in the target node", async () => {
    intercept({
      items: [{ nodeIndex: 0, original: '不存在的串', replacement: 'X', reason: '' }],
    });

    const result = await detectChunk(makeChunk(), {
      ...baseOpts,
      dispatcher: mockAgent as unknown as Dispatcher,
    });
    expect(result.suggestions).toHaveLength(0);
    expect(result.errors[0]!.message).toContain('not found');
  });

  it('drops items whose original is ambiguous (>1 match) in the target node', async () => {
    intercept({
      items: [{ nodeIndex: 0, original: '云', replacement: '汪', reason: '' }],
    });
    const chunk = makeChunk({
      nodes: [{ path: '/p[1]', text: '云云云', start: 10, end: 13 }],
    });
    const result = await detectChunk(chunk, {
      ...baseOpts,
      dispatcher: mockAgent as unknown as Dispatcher,
    });
    expect(result.suggestions).toHaveLength(0);
    expect(result.errors[0]!.message).toContain('ambiguous');
  });

  it('returns errors (no throw) when Ollama call fails permanently', async () => {
    // Pass a literal non-JSON string as message.content so JSON.parse on inner content throws.
    mockAgent
      .get(HOST)
      .intercept({ path: ENDPOINT_PATH, method: 'POST' })
      .reply(200, {
        message: { role: 'assistant', content: 'not-json-at-all' },
        done: true,
      });

    const result = await detectChunk(makeChunk(), {
      ...baseOpts,
      retries: 0,
      dispatcher: mockAgent as unknown as Dispatcher,
    });
    expect(result.suggestions).toHaveLength(0);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]!.message).toMatch(/not JSON|JSON|Schema/);
  });

  it('skips items where original === replacement (no-op)', async () => {
    intercept({
      items: [{ nodeIndex: 0, original: '云计算概述', replacement: '云计算概述', reason: '' }],
    });

    const result = await detectChunk(makeChunk(), {
      ...baseOpts,
      dispatcher: mockAgent as unknown as Dispatcher,
    });
    expect(result.suggestions).toHaveLength(0);
    expect(result.errors).toHaveLength(0);
  });
});
