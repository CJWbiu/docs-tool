/**
 * Ollama 提示词构造：把 chunk 中的候选文本节点编号成 [#0] [#1] ... 形式，
 * 让 LLM 回填 nodeIndex / original / replacement，避免字符级 locator 错位。
 */

export interface PromptCandidate {
  /** 候选编号；与 chunk.nodes 一一对应。 */
  index: number;
  text: string;
}

export interface PromptContext {
  /** 不参与候选、仅作为前后文。 */
  text: string;
}

export const SYSTEM_PROMPT = `你是一位严谨的中文/英文技术文档错别字与拼写校对助手。

任务：检查给定文本中的中文错别字与英文拼写错误，仅给出**确信无疑**的修正。

规则：
1. 只针对**编号文本节点（以 [#N] 开头的行）**输出修正；上下文段（以 [CTX] 开头的行）只用于理解语义，不要为它们建议修正。
2. 不修改技术术语、专有名词、人名、地名、产品名、代码标识符、保留实体如 &amp; &lt; 等。
3. 不进行风格改写、标点优化、改写句式或大小写规范化。
4. 仅在**形近字 / 同音误用 / 明显拼写错误**时给出修正，含糊不清时**不要**输出。
5. 输出严格遵循 JSON Schema，不要任何额外文字、不要 Markdown 代码块包裹。

输出 JSON Schema：
{
  "items": [
    {
      "nodeIndex": <候选编号 N，整数>,
      "original": <错别字在该节点中的原片段（精确子串）>,
      "replacement": <修正后的字符串>,
      "reason": <一句话说明，最多 30 字>
    }
  ]
}

若没有任何错别字，返回 {"items": []}。`;

export function buildUserPrompt(
  candidates: readonly PromptCandidate[],
  contextBefore: readonly PromptContext[],
  contextAfter: readonly PromptContext[],
): string {
  const lines: string[] = [];
  if (contextBefore.length > 0) {
    lines.push('=== 前文上下文（仅供参考，不要修改） ===');
    for (const c of contextBefore) lines.push(`[CTX] ${oneLine(c.text)}`);
  }
  lines.push('=== 待检测文本节点 ===');
  for (const c of candidates) lines.push(`[#${c.index}] ${oneLine(c.text)}`);
  if (contextAfter.length > 0) {
    lines.push('=== 后文上下文（仅供参考，不要修改） ===');
    for (const c of contextAfter) lines.push(`[CTX] ${oneLine(c.text)}`);
  }
  return lines.join('\n');
}

function oneLine(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}
