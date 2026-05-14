import type { Chunk, TextNode } from '../types.js';
import type { ExtractedTextNode } from './xml/parser.js';

/**
 * 按结构块标签将 text-nodes 聚合为 Chunk。
 *
 * 算法：
 * 1. 过滤纯空白节点。
 * 2. 每个节点确定其"最外层结构块路径"（path 上从根开始第一个命中 structuralTags 的祖先路径）。
 *    （PLAN §6 R7：嵌套结构块取最外层。）
 * 3. 连续相同路径的节点聚为一组。
 * 4. 组内总字符 ≤ maxChunkChars → 单 Chunk；否则按 paragraphTag（默认 `p`）切子 chunk，
 *    相邻子 chunk 之间互为上下文。
 *
 * 未匹配任何结构块的节点会被丢弃（用户通过 structuralTags 控制检测范围）。
 */

export interface ChunkOpts {
  readonly structuralTags: readonly string[];
  readonly maxChunkChars: number;
  /** 段落级分割标签，默认 `'p'`。 */
  readonly paragraphTag?: string;
}

interface Enriched {
  readonly node: TextNode;
  readonly structuralPath: string | null;
  readonly paragraphPath: string | null;
}

export function chunkize(
  fileId: string,
  nodes: readonly ExtractedTextNode[],
  opts: ChunkOpts,
): Chunk[] {
  const paragraphTag = opts.paragraphTag ?? 'p';
  const structuralSet = new Set(opts.structuralTags);

  const enriched: Enriched[] = [];
  for (const n of nodes) {
    if (n.isWhitespaceOnly) continue;
    const structuralPath = outermostStructuralPath(n.path, structuralSet);
    if (structuralPath === null) continue;
    enriched.push({
      node: toTextNode(n),
      structuralPath,
      paragraphPath: deepestAncestorPath(n.path, paragraphTag),
    });
  }

  const groups = groupConsecutive(enriched, (e) => e.structuralPath);

  const chunks: Chunk[] = [];
  let idx = 0;
  for (const group of groups) {
    const totalChars = sumChars(group);
    if (totalChars <= opts.maxChunkChars) {
      chunks.push({
        id: `${fileId}-c${idx++}`,
        fileId,
        nodes: group.map((e) => e.node),
        contextBefore: [],
        contextAfter: [],
      });
      continue;
    }

    const subgroups = groupConsecutive(group, (e) => e.paragraphPath);
    for (let s = 0; s < subgroups.length; s++) {
      const sub = subgroups[s]!;
      const before = subgroups[s - 1] ?? [];
      const after = subgroups[s + 1] ?? [];
      chunks.push({
        id: `${fileId}-c${idx++}`,
        fileId,
        nodes: sub.map((e) => e.node),
        contextBefore: before.map((e) => e.node),
        contextAfter: after.map((e) => e.node),
      });
    }
  }

  return chunks;
}

function toTextNode(n: ExtractedTextNode): TextNode {
  return { path: n.path, text: n.text, start: n.start, end: n.end };
}

function outermostStructuralPath(path: string, structuralTags: ReadonlySet<string>): string | null {
  const segs = splitPath(path);
  let acc = '';
  for (const s of segs) {
    acc += `/${s}`;
    if (structuralTags.has(stripIndex(s))) return acc;
  }
  return null;
}

function deepestAncestorPath(path: string, tag: string): string | null {
  const segs = splitPath(path);
  let acc = '';
  let last: string | null = null;
  for (const s of segs) {
    acc += `/${s}`;
    if (stripIndex(s) === tag) last = acc;
  }
  return last;
}

function splitPath(path: string): string[] {
  return path.split('/').filter((s) => s.length > 0);
}

function stripIndex(seg: string): string {
  const bracket = seg.indexOf('[');
  return bracket < 0 ? seg : seg.slice(0, bracket);
}

function sumChars(group: readonly Enriched[]): number {
  let total = 0;
  for (const e of group) total += e.node.text.length;
  return total;
}

function groupConsecutive<T, K>(items: readonly T[], keyOf: (item: T) => K): T[][] {
  const out: T[][] = [];
  let bucket: T[] = [];
  let lastKey: K | undefined;
  let hasLast = false;
  for (const it of items) {
    const k = keyOf(it);
    if (hasLast && Object.is(k, lastKey)) {
      bucket.push(it);
    } else {
      if (bucket.length > 0) out.push(bucket);
      bucket = [it];
      lastKey = k;
      hasLast = true;
    }
  }
  if (bucket.length > 0) out.push(bucket);
  return out;
}
