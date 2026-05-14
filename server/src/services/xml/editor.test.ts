import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyEdits, EditError } from './editor.js';
import { extractTextNodes } from './parser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.resolve(__dirname, '../../../../tests/fixtures');

describe('applyEdits', () => {
  it('no-op when edits are empty', () => {
    expect(applyEdits('hello', [])).toBe('hello');
  });

  it('single replacement preserves surrounding bytes', () => {
    const src = '云计算的核心特征：按需自助伏务';
    const idx = src.indexOf('伏务');
    const out = applyEdits(src, [
      { absoluteStart: idx, absoluteEnd: idx + 2, replacement: '服务' },
    ]);
    expect(out).toBe('云计算的核心特征：按需自助服务');
  });

  it('applies multiple non-overlapping edits with stable result regardless of input order', () => {
    const src = '一二三四五六七八九十';
    const e1 = { absoluteStart: 1, absoluteEnd: 2, replacement: 'X' };
    const e2 = { absoluteStart: 5, absoluteEnd: 6, replacement: 'YY' };
    const e3 = { absoluteStart: 8, absoluteEnd: 9, replacement: '' };
    const out1 = applyEdits(src, [e1, e2, e3]);
    const out2 = applyEdits(src, [e3, e1, e2]);
    expect(out1).toBe(out2);
    expect(out1).toBe('一X三四五YY七八十');
  });

  it('throws EditError on overlapping edits and does not return partial result', () => {
    const src = 'abcdefg';
    expect(() =>
      applyEdits(src, [
        { absoluteStart: 1, absoluteEnd: 4, replacement: 'X' },
        { absoluteStart: 3, absoluteEnd: 5, replacement: 'Y' },
      ]),
    ).toThrow(EditError);
  });

  it('throws EditError when range is out of bounds', () => {
    expect(() =>
      applyEdits('abc', [{ absoluteStart: 0, absoluteEnd: 10, replacement: 'X' }]),
    ).toThrow(EditError);
  });

  it('throws EditError when end < start', () => {
    expect(() =>
      applyEdits('abc', [{ absoluteStart: 2, absoluteEnd: 1, replacement: 'X' }]),
    ).toThrow(EditError);
  });

  it('round-trips on fixture: structure (non-text bytes) is preserved after replacement', () => {
    const src = fs.readFileSync(path.join(FIXTURES, 'simple-dita.xml'), 'utf8');
    const nodes = extractTextNodes(src);
    const target = nodes.find((n) => n.text.includes('伏务'));
    expect(target).toBeDefined();
    const local = target!.text.indexOf('伏务');
    const absStart = target!.start + local;
    const absEnd = absStart + '伏务'.length;
    const out = applyEdits(src, [
      { absoluteStart: absStart, absoluteEnd: absEnd, replacement: '服务' },
    ]);

    expect(out).not.toBe(src);
    expect(out.includes('服务</li>')).toBe(true);

    // Outside of the replaced region, bytes must be identical.
    expect(out.slice(0, absStart)).toBe(src.slice(0, absStart));
    expect(out.slice(absStart + '服务'.length)).toBe(src.slice(absEnd));

    // Re-parsing the new XML must succeed and yield same number of text-nodes.
    const afterNodes = extractTextNodes(out);
    expect(afterNodes).toHaveLength(nodes.length);
  });
});
