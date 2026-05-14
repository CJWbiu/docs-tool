import type { TextNode } from '../../types.js';

/**
 * 自研轻量 XML tokenizer：只识别标签 / 注释 / CDATA / PI / DOCTYPE 的边界，
 * 余下的字符即为 text-node。offset 直接取自源字符串切片，byte-exact。
 *
 * 设计取舍：
 * - 不验证 XML 合法性；非法输入下尽力解析，遇严重畸形抛 ParseError。
 * - 属性永不暴露给上层。
 * - 简化 XPath：/concept/conbody/p[2]（同名兄弟从 1 起编号；首项也写 [1]）。
 * - 纯空白文本节点也会被产出，但带 `isWhitespaceOnly: true`，由 chunker 过滤。
 * - CDATA 内部文本视为单独的 text-node，offset 指向 `<![CDATA[` 与 `]]>` 之间的字符。
 */

export class ParseError extends Error {
  constructor(
    message: string,
    public readonly position: number,
  ) {
    super(`${message} at offset ${position}`);
    this.name = 'ParseError';
  }
}

export interface ExtractedTextNode extends TextNode {
  readonly isWhitespaceOnly: boolean;
  readonly fromCData: boolean;
}

export function extractTextNodes(source: string): ExtractedTextNode[] {
  const out: ExtractedTextNode[] = [];
  const stack: StackFrame[] = [{ name: '#root', childCount: new Map(), path: '' }];

  let i = 0;
  let textStart = 0;
  const len = source.length;

  const flushText = (end: number, fromCData = false): void => {
    if (end <= textStart) return;
    const text = source.slice(textStart, end);
    const parentPath = stack[stack.length - 1]!.path;
    out.push({
      path: parentPath === '' ? '/' : parentPath,
      text,
      start: textStart,
      end,
      isWhitespaceOnly: /^\s*$/.test(text),
      fromCData,
    });
  };

  while (i < len) {
    const ch = source[i];
    if (ch !== '<') {
      i++;
      continue;
    }

    // We are at a `<`. Determine what kind of construct starts here.
    const next = source[i + 1];

    if (next === '!') {
      // Could be comment `<!--`, CDATA `<![CDATA[`, or DOCTYPE `<!DOCTYPE`.
      if (source.startsWith('<!--', i)) {
        flushText(i);
        const end = source.indexOf('-->', i + 4);
        if (end < 0) throw new ParseError('Unterminated comment', i);
        i = end + 3;
        textStart = i;
        continue;
      }
      if (source.startsWith('<![CDATA[', i)) {
        flushText(i);
        const inner = i + 9;
        const end = source.indexOf(']]>', inner);
        if (end < 0) throw new ParseError('Unterminated CDATA', i);
        const parentPath = stack[stack.length - 1]!.path;
        const text = source.slice(inner, end);
        out.push({
          path: parentPath === '' ? '/' : parentPath,
          text,
          start: inner,
          end,
          isWhitespaceOnly: /^\s*$/.test(text),
          fromCData: true,
        });
        i = end + 3;
        textStart = i;
        continue;
      }
      if (source.startsWith('<!DOCTYPE', i)) {
        flushText(i);
        // DOCTYPE may contain an internal subset `[...]`. Scan respecting brackets.
        let j = i + 9;
        let bracketDepth = 0;
        while (j < len) {
          const c = source[j];
          if (c === '[') bracketDepth++;
          else if (c === ']') bracketDepth--;
          else if (c === '>' && bracketDepth <= 0) break;
          j++;
        }
        if (j >= len) throw new ParseError('Unterminated DOCTYPE', i);
        i = j + 1;
        textStart = i;
        continue;
      }
      // Unknown `<!...>` — treat conservatively, scan to `>`.
      flushText(i);
      const end = source.indexOf('>', i + 2);
      if (end < 0) throw new ParseError('Unterminated declaration', i);
      i = end + 1;
      textStart = i;
      continue;
    }

    if (next === '?') {
      // Processing instruction or XML declaration.
      flushText(i);
      const end = source.indexOf('?>', i + 2);
      if (end < 0) throw new ParseError('Unterminated processing instruction', i);
      i = end + 2;
      textStart = i;
      continue;
    }

    if (next === '/') {
      // Closing tag: </name>
      flushText(i);
      const end = findTagEnd(source, i);
      if (end < 0) throw new ParseError('Unterminated closing tag', i);
      const nameEnd = scanNameEnd(source, i + 2);
      const name = source.slice(i + 2, nameEnd);
      if (!name) throw new ParseError('Empty closing tag name', i);
      const top = stack[stack.length - 1];
      if (!top || top.name !== name) {
        throw new ParseError(
          `Mismatched closing tag </${name}> (expected </${top?.name ?? '?'}>)`,
          i,
        );
      }
      stack.pop();
      i = end + 1;
      textStart = i;
      continue;
    }

    if (isNameStart(next)) {
      // Opening tag: <name ...> or <name .../>
      flushText(i);
      const end = findTagEnd(source, i);
      if (end < 0) throw new ParseError('Unterminated opening tag', i);
      const nameEnd = scanNameEnd(source, i + 1);
      const name = source.slice(i + 1, nameEnd);
      if (!name) throw new ParseError('Empty tag name', i);
      const selfClosing = source[end - 1] === '/';
      const parent = stack[stack.length - 1]!;
      const prevCount = parent.childCount.get(name) ?? 0;
      const childIndex = prevCount + 1;
      parent.childCount.set(name, childIndex);
      if (!selfClosing) {
        stack.push({
          name,
          childCount: new Map(),
          path: `${parent.path}/${name}[${childIndex}]`,
        });
      }
      i = end + 1;
      textStart = i;
      continue;
    }

    // Stray `<` that isn't a tag start — treat as literal text and continue.
    i++;
  }

  flushText(len);

  if (stack.length > 1) {
    const unclosed = stack.slice(1).map((f) => f.name).join(', ');
    throw new ParseError(`Unclosed tags: ${unclosed}`, len);
  }

  return out;
}

interface StackFrame {
  readonly name: string;
  readonly childCount: Map<string, number>;
  readonly path: string;
}

/** Find the index of the `>` that terminates a `<tag ...>`-style construct, respecting quoted attributes. */
function findTagEnd(source: string, startLt: number): number {
  let j = startLt + 1;
  const len = source.length;
  let quote: '"' | "'" | null = null;
  while (j < len) {
    const c = source[j];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '>') {
      return j;
    }
    j++;
  }
  return -1;
}

function scanNameEnd(source: string, from: number): number {
  let j = from;
  const len = source.length;
  while (j < len) {
    const c = source[j]!;
    if (!isNameChar(c)) return j;
    j++;
  }
  return j;
}

function isNameStart(c: string | undefined): c is string {
  if (!c) return false;
  return /[A-Za-z_:]/.test(c);
}

function isNameChar(c: string): boolean {
  return /[A-Za-z0-9_:.-]/.test(c);
}
