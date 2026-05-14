# Spec: 技术文档错别字检测平台 (XML Typo Checker)

## Objective

为技术文档作者提供一个**本地**运行的 Web 工具，对 XML 格式（DITA/类 DITA）技术文档进行**中文错别字 + 英文拼写**检测，调用本地 / 远端 **Ollama** 完成语言判断，**严格保留 XML 结构**，由用户**逐条确认**后才执行修改。

### 用户故事

- 作为文档作者，我可以一次上传多个 XML 文件，发起检测，系统列出每条建议（原文 → 修正、所在文件、所在节点、原因）。
- 作为文档作者，我可以对每条建议独立选择"应用"或"拒绝"。只有"应用"的条目才会被写入下载的文件。
- 作为文档作者，我可以在设置中配置 Ollama 的 base URL、模型名、并发文件数、结构块标签列表，配置持久化保存。
- 作为文档作者，下载的 XML 文件**除了被应用的字符替换外，与原文件逐字节一致**（包括缩进、注释、CDATA、属性顺序）。
- 作为文档作者，对某条建议点"拒绝"后，**未来任意任务**中若 LLM 再次产出**完全相同的 `(original, replacement)` 对**，平台自动标记为已跳过，不再打扰我。

### 成功标准（可验证）

1. 给一个手工注入了错别字的 DITA XML（示例：`按需自助服务` → `按需自助伏务`），检测后能在结果列表中看到该建议；用户勾选应用并下载后，输出文件中该字符已修正，**且结构 diff 为空**（用 `xmllint --c14n` 比对，仅文本节点内容有差异）。
2. 单文件 ≤ 5 MB、最多 5 个文件并发上传，全部完成检测不出现超时或内存溢出。
3. Ollama URL / 模型修改后，下次启动仍生效（来源于 `data/config.json`）。
4. 属性值**永远不会**被修改；属性内文本即使疑似错别字，结果列表也不出现。
5. 未勾选应用的建议不会对源文件产生任何写入操作。
6. **拒绝记忆**：对某个 `(original, replacement)` 对点"拒绝"后，重启平台再次检测仍能复现该建议时，系统将其放入"已自动跳过"分组而非 pending 列表；用户可在设置页查看并清除记忆。

## Tech Stack

| 层 | 选型 | 版本 |
|---|---|---|
| 运行时 | Node.js | 20 LTS |
| 包管理 / Monorepo | pnpm workspaces | 9.x |
| 语言 | TypeScript | 5.4+ |
| 后端框架 | Express | 4.19 |
| XML 解析 | 自研轻量 tokenizer（保留 byte 偏移）+ text-node 编辑器 | — |
| LLM 客户端 | `undici` 直连 Ollama HTTP API | latest |
| 并发控制 | `p-limit` | latest |
| 前端框架 | Vue 3 (`<script setup>`) + Vite | Vue 3.4 / Vite 5 |
| 状态管理 | Pinia | 2.x |
| 路由 | Vue Router | 4.x |
| UI 库 | Element Plus | 2.7+ |
| HTTP | axios | 1.x |
| 测试 | Vitest（单测）+ Supertest（API）+ Playwright（E2E，可选） | latest |
| Lint / Format | ESLint + Prettier + `@vue/eslint-config-typescript` | latest |

## Commands

```bash
# 安装
pnpm install

# 开发（并发启动 server 与 web）
pnpm dev                   # 等价 pnpm -r --parallel run dev

# 单独
pnpm --filter server dev   # tsx watch src/index.ts，端口 3001
pnpm --filter web dev      # vite，端口 5173，代理 /api → 3001

# 构建
pnpm build                 # server: tsc；web: vite build
pnpm --filter server start # node dist/index.js

# 测试
pnpm test                  # vitest run，全工作区
pnpm test:watch            # vitest
pnpm test:e2e              # playwright test（可选，需先 pnpm build）

# 代码质量
pnpm lint                  # eslint --max-warnings 0
pnpm lint:fix
pnpm format                # prettier --write .
pnpm typecheck             # tsc --noEmit -p server && vue-tsc --noEmit -p web
```

## Project Structure

```
typo-checker/
├── SPEC.md                      → 本文件（活文档）
├── README.md
├── package.json                 → workspace root，定义 scripts 与 devDeps
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── .eslintrc.cjs / .prettierrc / .gitignore
│
├── server/                      → 后端：API + XML 处理 + Ollama 调度
│   ├── package.json
│   ├── tsconfig.json
│   ├── src/
│   │   ├── index.ts             → Express bootstrap
│   │   ├── config.ts            → 加载/保存 data/config.json
│   │   ├── routes/
│   │   │   ├── config.ts        → GET/PUT /api/config
│   │   │   ├── files.ts         → POST /api/files (multipart upload)
│   │   │   ├── detect.ts        → POST /api/jobs, GET /api/jobs/:id (轮询/SSE)
│   │   │   └── apply.ts         → POST /api/jobs/:id/apply → 返回修改后文件
│   │   ├── services/
│   │   │   ├── xml/
│   │   │   │   ├── parser.ts    → sax 提取 text-node + 源偏移 (start,end)
│   │   │   │   └── editor.ts    → 基于偏移做字符串级 replace，结构不动
│   │   │   ├── chunker.ts       → 按可配置的"结构块标签"切块
│   │   │   ├── ollama.ts        → 单次 POST /api/chat + JSON-mode prompt
│   │   │   └── detector.ts      → 编排：chunk → llm → 归一化建议
│   │   ├── store/
│   │   │   ├── jsonStore.ts     → 原子读写 JSON（带 mutex）
│   │   │   ├── jobStore.ts      → 读写 data/store.json (最近一次任务)
│   │   │   └── rejectionStore.ts→ 读写 data/rejections.json (拒绝记忆)
│   │   ├── workers/
│   │   │   └── pool.ts          → p-limit 控制文件并发
│   │   └── types.ts             → Suggestion / Job / Chunk / Rejection 类型
│   └── data/                    → 运行时数据，.gitignore
│       ├── config.json          → { ollamaUrl, model, structuralTags[], maxConcurrentFiles, ... }
│       ├── store.json           → 最近一次任务结果（仅最新）
│       ├── rejections.json      → [{ original, replacement, rejectedAt }]
│       └── uploads/             → 临时上传文件，任务结束清理
│
├── web/                         → 前端
│   ├── package.json
│   ├── vite.config.ts           → 代理 /api → http://localhost:3001
│   ├── index.html
│   └── src/
│       ├── main.ts
│       ├── App.vue
│       ├── router/index.ts
│       ├── stores/
│       │   ├── config.ts
│       │   └── job.ts
│       ├── api/
│       │   └── client.ts        → axios 封装 + 类型
│       ├── views/
│       │   ├── DetectView.vue   → 主界面：上传 → 检测 → 结果列表
│       │   └── SettingsView.vue → Ollama 设置 + 结构块标签
│       └── components/
│           ├── FileDropzone.vue
│           ├── FileList.vue
│           ├── SuggestionItem.vue   → 单条建议：原文 / 修正 / 原因 / 应用 · 拒绝
│           ├── DiffPreview.vue      → 上下文高亮预览
│           └── ProgressBar.vue
│
└── tests/
    ├── fixtures/                → 示例 XML（含 DITA）
    └── e2e/                     → playwright 用例（可选）
```

## Code Style

### TypeScript（严格、显式）

```ts
// server/src/services/xml/parser.ts
import sax from 'sax';

export interface TextNode {
  readonly path: string;       // 简化 XPath，例如 /concept/conbody/p[2]
  readonly text: string;       // 节点内的原始文本（不含子元素）
  readonly start: number;      // 在源文件字符流中的起始偏移
  readonly end: number;        // 结束偏移（不含）
}

/** 流式解析 XML，仅返回元素的文本子节点，跳过所有属性。 */
export function extractTextNodes(source: string): TextNode[] {
  const parser = sax.parser(true, { position: true });
  const nodes: TextNode[] = [];
  // ...
  return nodes;
}
```

### Vue 3（`<script setup lang="ts">`，命名 PascalCase 组件 / camelCase 变量）

```vue
<script setup lang="ts">
import { computed } from 'vue';
import type { Suggestion } from '@/api/client';

const props = defineProps<{ suggestion: Suggestion }>();
const emit = defineEmits<{
  (e: 'apply', id: string): void;
  (e: 'reject', id: string): void;
}>();

const label = computed(() => `${props.suggestion.original} → ${props.suggestion.replacement}`);
</script>

<template>
  <el-card class="suggestion-item">
    <div class="diff">{{ label }}</div>
    <div class="reason">{{ suggestion.reason }}</div>
    <el-button type="primary" @click="emit('apply', suggestion.id)">应用</el-button>
    <el-button @click="emit('reject', suggestion.id)">拒绝</el-button>
  </el-card>
</template>
```

### 通用约定

- 文件名：`kebab-case.ts` / `PascalCase.vue`
- 缩进 2 空格，单引号，行宽 100，无分号末尾（Prettier 默认带分号也接受，但项目统一**带分号**）
- 后端纯函数优先；副作用集中在 `routes/*` 与 `store/*`
- 不写"代码做了什么"的注释，只写"为什么"或非显然约束
- 错误以 `Result<T, E>` 或抛 typed Error，**不静默吞错**

## Testing Strategy

| 层级 | 工具 | 位置 | 覆盖目标 |
|---|---|---|---|
| 单元 | Vitest | `server/src/**/*.test.ts`、`web/src/**/*.test.ts` | services / utils / 组件输入输出 |
| API | Vitest + Supertest | `server/src/routes/*.test.ts` | 路由契约、错误码 |
| E2E（可选） | Playwright | `tests/e2e/` | 上传 → 检测 → 应用 → 下载完整链路 |

### 强制测试

- `services/xml/parser.ts`：给定固定 fixture，断言抽出的 text-node 数量、偏移、`path`。
- `services/xml/editor.ts`：给定文本节点替换集合，断言"结构 diff = 空、文本 diff = 仅替换部分"。
- `services/chunker.ts`：用户改 `structuralTags` 后切块结果变化。
- `services/ollama.ts`：mock HTTP，断言 prompt 格式、超时、重试。
- 覆盖率目标：`services/**` ≥ 80%，整体 ≥ 70%。

## Boundaries

### Always do（必须）

- 上传文件大小硬上限 **5 MB / 文件**，单次任务总文件数硬上限 **20**。
- 应用修改前对原内容**保留一份内存快照**；下载产物来自快照 + 已应用建议，源上传文件本身不就地改写。
- 调用 Ollama 失败：默认重试 2 次（指数退避），仍失败则该 chunk 标记 `failed`，**绝不**用本地猜测替代 LLM 输出。
- 所有写入 `data/` 的操作走 `jsonStore`，禁止 routes 直接 `fs.writeFile`。
- API 输入用 zod / valibot 校验，未通过返回 4xx。
- 提交前必须通过 `pnpm lint && pnpm typecheck && pnpm test`。

### Ask first（要先确认）

- 新增运行时依赖（dependencies），尤其是 LLM、XML、解析类。
- 修改 `Suggestion` / `Job` 等公共类型与 API 契约。
- 引入 SQLite 或其他真数据库（当前明确仅文件 JSON）。
- 修改 Ollama prompt 的输出 schema。
- 提升文件大小 / 并发上限。

### Never do（禁止）

- **自动应用** Ollama 建议、或在用户未确认时落盘。
- 修改 XML 属性值、命名空间、注释、`<!DOCTYPE>`、CDATA 包裹。
- 把 `data/uploads/` 写到沙箱目录之外、或上传至任何远端。
- 把 `data/config.json` 中的 URL / 模型 / 任何密钥提交进 git。
- 跳过失败用例（无论是 `it.skip` 还是注释掉断言）来让 CI 绿。
- 检测英文以外的属性值，或对属性发起建议。

## 关键设计要点

### XML 结构守护

不使用 DOM 序列化（会重写格式）。流程：
1. **自研轻量 tokenizer** 扫描源字符串，识别 `<...>`、`<!-- -->`、`<![CDATA[]]>`、`<?...?>`、`<!DOCTYPE ...>` 的边界，**夹在标签之间的所有字符**即为 text-node，offset 直接来源于 source 切片，byte-exact（之所以不用 sax/saxes：它们的 `position` 是"已消费字符数"，遇 `&amp;` 等实体时 `text.length` ≠ source 字符数，回填易错位）。
2. 永不解析属性 → 属性永不进入候选集。
3. 将 text-node 按"结构块标签"（默认 `section,conbody,body,taskbody,refbody,topic,concept,reference,task`，用户可在设置页修改）聚合为 chunk。
4. 调用 Ollama 后，得到的建议带回原 text-node 偏移，应用时做**字符串切片拼接**，结构区域字节不动。

### Ollama 上下文管理

- 一次请求 = 一个结构块（整块送入），整块内文本拼成一段供 LLM 看上下文。
- 若整块超过 `maxChunkChars`（默认 4000，可配置），按段落（`<p>` 边界）拆分为子 chunk，前后各保留 1 段邻接做 context（不在该子 chunk 内出建议）。
- LLM 用 `format: "json"` 强约束输出 `{ suggestions: [{ original, replacement, reason, locator }] }`，由 `detector.ts` 把 `locator` 映射回 text-node 偏移。

### 多文件并发

`p-limit(config.maxConcurrentFiles)`，默认 3。每个文件内部 chunk 串行，避免单机 Ollama 过载。

### 拒绝记忆（Reject Memory）

- **匹配键**：精确的 `(original, replacement)` 对。同样的 `original` 但不同的 `replacement` 仍会展示。
- **作用范围**：全局，跨任务 / 跨文件 / 跨重启生效。
- **存储**：`data/rejections.json`，结构 `[{ original, replacement, rejectedAt }]`。
- **生效时机**：`detector.ts` 输出 `Suggestion[]` 时即过滤；命中的建议进入 `job.autoSkipped[]` 分组，而不是 `pending[]`。
- **UI**：设置页有"已跳过的建议"区域，列出全部记忆条目并支持"逐条删除 / 全部清空"。
- **进度统计**：自动跳过不计入 `errors`、不计入 `applied`，单独有 `autoSkippedCount`。

## Resolved Decisions

1. 默认 Ollama 模型：**`qwen3.5:4b`**（README 与 `data/config.json` 默认值统一）。
2. 进度推送方式：**前端 1s 轮询** `GET /api/jobs/:id`。
3. `sax` 位置精度风险：B1 阶段以黄金 fixture 验证；不达标时**切换到 `saxes` 库**（已预批准）。
4. 应用产物：单文件 → 直接 stream 原始 XML；多文件 → zip。
5. 拒绝记忆：包含在 MVP，见"拒绝记忆"章节。

## Out of Scope (MVP)

- 导出检测报告 CSV / JSON
- i18n（仅中文 UI）
- 多任务历史持久化（仅存最近一次）
- SSE / WebSocket
- 多用户 / Auth
- 用户自定义错别字白名单（区别于"拒绝记忆"——白名单是预设忽略，而我们只记"曾被拒绝"）
