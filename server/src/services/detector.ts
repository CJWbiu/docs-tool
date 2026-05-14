import type { Chunk, Suggestion, JobError, LlmProvider } from '../types.js';
import { callLlm, LlmError, type LlmItem } from './llm.js';
import type { Dispatcher } from 'undici';

/**
 * 把 LLM 返回的 items 校验并回填到 Suggestion[]：
 * - nodeIndex 必须在 chunk.nodes 范围内；
 * - node.text.indexOf(original) 必须 >= 0；
 * - 若 original 在 node.text 中**唯一**，直接定位；
 * - 否则丢弃（per PLAN R3：宁可漏，不可错位）。
 *
 * 返回值不抛错；通信失败 / 解析失败的错误以 JobError 的形式返回给调用方记录。
 */

export interface DetectOptions {
  fileName: string;
  provider: LlmProvider;
  ollamaUrl: string;
  openaiBaseUrl: string;
  openaiApiKey: string;
  model: string;
  timeoutMs: number;
  retries: number;
  dispatcher?: Dispatcher;
}

export interface DetectResult {
  suggestions: Suggestion[];
  errors: JobError[];
}

const CONTEXT_RADIUS = 30;

export async function detectChunk(chunk: Chunk, opts: DetectOptions): Promise<DetectResult> {
  const candidates = chunk.nodes.map((n, i) => ({ index: i, text: n.text }));
  const ctxBefore = chunk.contextBefore.map((n) => ({ text: n.text }));
  const ctxAfter = chunk.contextAfter.map((n) => ({ text: n.text }));

  let raw: LlmItem[];
  try {
    const res = await callLlm({
      provider: opts.provider,
      ollamaUrl: opts.ollamaUrl,
      openaiBaseUrl: opts.openaiBaseUrl,
      openaiApiKey: opts.openaiApiKey,
      model: opts.model,
      candidates,
      contextBefore: ctxBefore,
      contextAfter: ctxAfter,
      timeoutMs: opts.timeoutMs,
      retries: opts.retries,
      dispatcher: opts.dispatcher,
    });
    raw = res.items;
  } catch (err) {
    const message = err instanceof LlmError ? err.message : String(err);
    return {
      suggestions: [],
      errors: [{ fileId: chunk.fileId, message: `chunk ${chunk.id}: ${message}` }],
    };
  }

  const suggestions: Suggestion[] = [];
  const errors: JobError[] = [];

  for (const item of raw) {
    const node = chunk.nodes[item.nodeIndex];
    if (!node) {
      errors.push({
        fileId: chunk.fileId,
        message: `chunk ${chunk.id}: nodeIndex ${item.nodeIndex} out of range (${chunk.nodes.length})`,
      });
      continue;
    }

    if (item.original.length === 0) {
      errors.push({
        fileId: chunk.fileId,
        message: `chunk ${chunk.id}: empty original at nodeIndex ${item.nodeIndex}`,
      });
      continue;
    }

    const first = node.text.indexOf(item.original);
    if (first < 0) {
      errors.push({
        fileId: chunk.fileId,
        message: `chunk ${chunk.id}: original ${JSON.stringify(item.original)} not found in node ${node.path}`,
      });
      continue;
    }
    const second = node.text.indexOf(item.original, first + 1);
    if (second >= 0) {
      errors.push({
        fileId: chunk.fileId,
        message: `chunk ${chunk.id}: original ${JSON.stringify(item.original)} ambiguous (appears >1 times) in node ${node.path}`,
      });
      continue;
    }

    if (item.original === item.replacement) continue;

    const localStart = first;
    const localEnd = first + item.original.length;
    const absStart = node.start + localStart;
    const absEnd = node.start + localEnd;

    const contextBefore = node.text.slice(Math.max(0, localStart - CONTEXT_RADIUS), localStart);
    const contextAfter = node.text.slice(localEnd, Math.min(node.text.length, localEnd + CONTEXT_RADIUS));

    suggestions.push({
      id: `${chunk.fileId}:${item.nodeIndex}:${localStart}`,
      fileId: chunk.fileId,
      fileName: opts.fileName,
      path: node.path,
      original: item.original,
      replacement: item.replacement,
      reason: item.reason ?? '',
      contextBefore,
      contextAfter,
      absoluteStart: absStart,
      absoluteEnd: absEnd,
      status: 'pending',
    });
  }

  return { suggestions, errors };
}
