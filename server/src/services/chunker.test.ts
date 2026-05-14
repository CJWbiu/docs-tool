import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chunkize } from './chunker.js';
import { extractTextNodes } from './xml/parser.js';
import { DEFAULT_CONFIG } from '../constants.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.resolve(__dirname, '../../../tests/fixtures');

function loadFixture(name: string): string {
  return fs.readFileSync(path.join(FIXTURES, name), 'utf8');
}

describe('chunkize', () => {
  it('simple DITA fixture: one chunk under default tags (outer concept wins)', () => {
    const src = loadFixture('simple-dita.xml');
    const nodes = extractTextNodes(src);
    const chunks = chunkize('f1', nodes, {
      structuralTags: DEFAULT_CONFIG.structuralTags,
      maxChunkChars: DEFAULT_CONFIG.maxChunkChars,
    });
    expect(chunks).toHaveLength(1);
    const chunk = chunks[0]!;
    expect(chunk.fileId).toBe('f1');
    const allText = chunk.nodes.map((n) => n.text).join('|');
    expect(allText).toContain('按需自助伏务');
    expect(allText).toContain('云计算概述');
    expect(chunk.contextBefore).toHaveLength(0);
    expect(chunk.contextAfter).toHaveLength(0);
  });

  it('skips nodes that fall outside any structural-block ancestor', () => {
    const src = `<doc><title>Outside</title></doc>`;
    const nodes = extractTextNodes(src);
    const chunks = chunkize('f', nodes, {
      structuralTags: ['section'],
      maxChunkChars: 1000,
    });
    expect(chunks).toHaveLength(0);
  });

  it('outermost structural ancestor wins when nested (R7)', () => {
    const src = `<concept><conbody>
      <section><p>inner section text</p></section>
      <section><p>another section</p></section>
    </conbody></concept>`;
    const nodes = extractTextNodes(src);
    const chunks = chunkize('f', nodes, {
      structuralTags: ['section', 'concept', 'conbody'],
      maxChunkChars: 1000,
    });
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.nodes.map((n) => n.text)).toEqual([
      'inner section text',
      'another section',
    ]);
  });

  it('subdivides oversize chunks by <p> boundary with neighboring context', () => {
    const para = (i: number, body: string) => `<p>${body} para${i}</p>`;
    const longBody = 'x'.repeat(800);
    const src = `<concept><conbody>${[1, 2, 3, 4, 5]
      .map((i) => para(i, longBody))
      .join('')}</conbody></concept>`;
    const nodes = extractTextNodes(src);
    const chunks = chunkize('f', nodes, {
      structuralTags: ['concept'],
      maxChunkChars: 1000,
    });
    expect(chunks.length).toBeGreaterThanOrEqual(2);

    const middle = chunks.find((c, idx) => idx > 0 && idx < chunks.length - 1);
    expect(middle).toBeDefined();
    expect(middle!.contextBefore.length).toBeGreaterThan(0);
    expect(middle!.contextAfter.length).toBeGreaterThan(0);

    const allCandidateText = chunks.flatMap((c) => c.nodes).map((n) => n.text);
    for (const i of [1, 2, 3, 4, 5]) {
      expect(allCandidateText.some((t) => t.includes(`para${i}`))).toBe(true);
    }
  });

  it('respects custom structuralTags configuration', () => {
    const src = `<book><chapter><para>A</para></chapter><chapter><para>B</para></chapter></book>`;
    const nodes = extractTextNodes(src);
    const chunks = chunkize('f', nodes, {
      structuralTags: ['chapter'],
      maxChunkChars: 1000,
      paragraphTag: 'para',
    });
    expect(chunks).toHaveLength(2);
    expect(chunks[0]!.nodes[0]!.text).toBe('A');
    expect(chunks[1]!.nodes[0]!.text).toBe('B');
  });

  it('filters whitespace-only text nodes from chunk candidates', () => {
    const src = loadFixture('simple-dita.xml');
    const nodes = extractTextNodes(src);
    const chunks = chunkize('f', nodes, {
      structuralTags: DEFAULT_CONFIG.structuralTags,
      maxChunkChars: DEFAULT_CONFIG.maxChunkChars,
    });
    for (const c of chunks) {
      for (const n of c.nodes) {
        expect(n.text.trim()).not.toBe('');
      }
    }
  });
});
