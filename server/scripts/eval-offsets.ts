/**
 * B1 评估脚本：在 tests/fixtures 上跑 extractTextNodes，验证
 * (1) 每个返回节点 `source.slice(start, end) === text`
 * (2) 关键文本节点能被识别（手注入的错别字所在节点存在）
 *
 * 用法：pnpm --filter server tsx scripts/eval-offsets.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractTextNodes } from '../src/services/xml/parser.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixturesDir = path.resolve(__dirname, '../../tests/fixtures');

interface Expectation {
  file: string;
  mustContainText: string[];
}

const expectations: Expectation[] = [
  { file: 'simple-dita.xml', mustContainText: ['按需自助伏务', '云计算概述'] },
  { file: 'with-cdata.xml', mustContainText: ['错别自', 'function hello(): void {'] },
  { file: 'with-entities.xml', mustContainText: ['特舒字符'] },
  { file: 'with-comments-and-mixed.xml', mustContainText: ['错别子', '按需自助伏务'] },
];

let totalNodes = 0;
let totalFailures = 0;
const expectationFailures: string[] = [];

for (const exp of expectations) {
  const filePath = path.join(fixturesDir, exp.file);
  const source = fs.readFileSync(filePath, 'utf8');
  const nodes = extractTextNodes(source);

  let fileMismatches = 0;
  for (const n of nodes) {
    const slice = source.slice(n.start, n.end);
    if (slice !== n.text) {
      console.error(
        `[FAIL] ${exp.file} node ${n.path} [${n.start},${n.end})\n  text   = ${JSON.stringify(n.text)}\n  source = ${JSON.stringify(slice)}`,
      );
      fileMismatches++;
    }
  }
  totalNodes += nodes.length;
  totalFailures += fileMismatches;

  const allText = nodes.map((n) => n.text).join('\n');
  for (const needle of exp.mustContainText) {
    if (!allText.includes(needle)) {
      expectationFailures.push(`[${exp.file}] missing expected text: ${JSON.stringify(needle)}`);
    }
  }

  console.log(
    `${exp.file}: ${nodes.length} text-nodes, slice-roundtrip ${fileMismatches === 0 ? 'PASS' : `FAIL (${fileMismatches})`}`,
  );
}

if (expectationFailures.length > 0) {
  console.error('\nExpectation failures:');
  for (const m of expectationFailures) console.error('  ' + m);
}

console.log(`\nTotal nodes: ${totalNodes}, byte-exact failures: ${totalFailures}`);

if (totalFailures > 0 || expectationFailures.length > 0) {
  process.exit(1);
}
