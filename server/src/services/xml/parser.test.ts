import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractTextNodes, ParseError } from './parser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.resolve(__dirname, '../../../../tests/fixtures');

function loadFixture(name: string): string {
  return fs.readFileSync(path.join(FIXTURES, name), 'utf8');
}

describe('extractTextNodes', () => {
  it('byte-exact slice round-trip on all fixtures', () => {
    const files = [
      'simple-dita.xml',
      'with-cdata.xml',
      'with-entities.xml',
      'with-comments-and-mixed.xml',
    ];
    for (const name of files) {
      const src = loadFixture(name);
      const nodes = extractTextNodes(src);
      expect(nodes.length).toBeGreaterThan(0);
      for (const n of nodes) {
        expect({ file: name, slice: src.slice(n.start, n.end) }).toEqual({
          file: name,
          slice: n.text,
        });
      }
    }
  });

  it('skips attribute values and DOCTYPE / comments / PI', () => {
    const src = `<?xml version="1.0"?>
<!DOCTYPE doc SYSTEM "foo.dtd">
<!-- a comment with 错别字 -->
<doc id="attr 不应被检测" lang="zh">
  <p>真正的内容</p>
  <?proc instruction with 注式 ?>
</doc>`;
    const nodes = extractTextNodes(src);
    const text = nodes.map((n) => n.text).join('|');
    expect(text).not.toContain('attr 不应被检测');
    expect(text).not.toContain('a comment');
    expect(text).not.toContain('proc instruction');
    expect(text).toContain('真正的内容');
  });

  it('preserves entity literals verbatim (no decoding)', () => {
    const src = `<p>a &amp; b &lt; c</p>`;
    const nodes = extractTextNodes(src).filter((n) => !n.isWhitespaceOnly);
    expect(nodes).toHaveLength(1);
    expect(nodes[0]!.text).toBe('a &amp; b &lt; c');
    expect(src.slice(nodes[0]!.start, nodes[0]!.end)).toBe('a &amp; b &lt; c');
  });

  it('emits CDATA inner content as text-node with offsets inside markers', () => {
    const src = `<note><![CDATA[hello <world> & friends]]></note>`;
    const nodes = extractTextNodes(src).filter((n) => !n.isWhitespaceOnly);
    expect(nodes).toHaveLength(1);
    const n = nodes[0]!;
    expect(n.fromCData).toBe(true);
    expect(n.text).toBe('hello <world> & friends');
    expect(src.slice(n.start, n.end)).toBe('hello <world> & friends');
    expect(src.slice(n.start - 9, n.start)).toBe('<![CDATA[');
    expect(src.slice(n.end, n.end + 3)).toBe(']]>');
  });

  it('handles mixed content with multiple text nodes per parent', () => {
    const src = `<p>foo<b>bar</b>baz</p>`;
    const nodes = extractTextNodes(src);
    const nonWs = nodes.filter((n) => !n.isWhitespaceOnly);
    const texts = nonWs.map((n) => n.text);
    expect(texts).toEqual(['foo', 'bar', 'baz']);
  });

  it('builds simplified XPath with same-name sibling indices', () => {
    const src = `<root><a><p>x</p><p>y</p></a><a><p>z</p></a></root>`;
    const nodes = extractTextNodes(src).filter((n) => !n.isWhitespaceOnly);
    const map = nodes.map((n) => ({ path: n.path, text: n.text }));
    expect(map).toEqual([
      { path: '/root[1]/a[1]/p[1]', text: 'x' },
      { path: '/root[1]/a[1]/p[2]', text: 'y' },
      { path: '/root[1]/a[2]/p[1]', text: 'z' },
    ]);
  });

  it('treats self-closing tags correctly (does not push stack)', () => {
    const src = `<root><img/><p>after</p></root>`;
    const nodes = extractTextNodes(src).filter((n) => !n.isWhitespaceOnly);
    expect(nodes).toHaveLength(1);
    expect(nodes[0]!.path).toBe('/root[1]/p[1]');
  });

  it('throws ParseError on mismatched closing tag', () => {
    expect(() => extractTextNodes('<a><b></c></a>')).toThrow(ParseError);
  });

  it('throws ParseError on unclosed tag at EOF', () => {
    expect(() => extractTextNodes('<a><b>text</a>')).toThrow(ParseError);
  });

  it('marks pure-whitespace text nodes with isWhitespaceOnly', () => {
    const src = `<root>\n  <p>x</p>\n</root>`;
    const nodes = extractTextNodes(src);
    const ws = nodes.filter((n) => n.isWhitespaceOnly);
    expect(ws.length).toBeGreaterThanOrEqual(2);
    for (const n of ws) {
      expect(/^\s*$/.test(n.text)).toBe(true);
    }
  });

  it('respects quoted attributes containing `>`', () => {
    const src = `<root attr="a > b" other="x"><p>ok</p></root>`;
    const nodes = extractTextNodes(src).filter((n) => !n.isWhitespaceOnly);
    expect(nodes).toHaveLength(1);
    expect(nodes[0]!.text).toBe('ok');
    expect(nodes[0]!.path).toBe('/root[1]/p[1]');
  });
});
