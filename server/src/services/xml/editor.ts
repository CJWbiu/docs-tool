/**
 * 偏移级 XML 编辑器：对 source 字符串按 [absoluteStart, absoluteEnd) 区间做字符替换，
 * 不解析 XML，因此结构、缩进、注释、属性顺序、CDATA 包裹均完全保留。
 *
 * 规则：
 * - edits 必须不重叠（任两个区间相交即抛错），整体回滚（不返回部分结果）。
 * - 应用顺序：按 absoluteStart 降序，避免后续 splice 漂移前面的偏移。
 * - end 必须 ≥ start；end 可等于 start（插入）。
 * - start/end 必须在 [0, source.length] 范围内。
 */

export class EditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EditError';
  }
}

export interface Edit {
  readonly absoluteStart: number;
  readonly absoluteEnd: number;
  readonly replacement: string;
}

export function applyEdits(source: string, edits: readonly Edit[]): string {
  if (edits.length === 0) return source;

  const sorted = [...edits].sort((a, b) => a.absoluteStart - b.absoluteStart);

  for (const e of sorted) {
    if (e.absoluteStart < 0 || e.absoluteEnd > source.length) {
      throw new EditError(
        `Edit out of range: [${e.absoluteStart}, ${e.absoluteEnd}) for source of length ${source.length}`,
      );
    }
    if (e.absoluteEnd < e.absoluteStart) {
      throw new EditError(`Edit has end < start: [${e.absoluteStart}, ${e.absoluteEnd})`);
    }
  }

  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!;
    const cur = sorted[i]!;
    if (cur.absoluteStart < prev.absoluteEnd) {
      throw new EditError(
        `Overlapping edits: [${prev.absoluteStart}, ${prev.absoluteEnd}) and [${cur.absoluteStart}, ${cur.absoluteEnd})`,
      );
    }
  }

  // Apply in descending order so each splice doesn't shift earlier offsets.
  let result = source;
  for (let i = sorted.length - 1; i >= 0; i--) {
    const e = sorted[i]!;
    result = result.slice(0, e.absoluteStart) + e.replacement + result.slice(e.absoluteEnd);
  }
  return result;
}
