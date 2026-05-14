# Implementation Plan: XML Typo Checker

> 配套 `SPEC.md` 使用。本文件描述**怎么做**与**按什么顺序做**，以及风险与验证点。Tasks（Phase 3）将在本计划被批准后从这里细化出来。

## 1. 架构总览

```
┌──────────────────────────────────────────────────────────────┐
│ Browser (Vue 3 + Element Plus, :5173)                        │
│  ┌────────────┐  ┌────────────┐  ┌─────────────────────────┐ │
│  │ Settings   │  │ DetectView │  │ Suggestion / Diff UI    │ │
│  └────────────┘  └────────────┘  └─────────────────────────┘ │
│                         │  axios                              │
└─────────────────────────┼─────────────────────────────────────┘
                          ▼  /api/*
┌──────────────────────────────────────────────────────────────┐
│ Express (:3001)                                              │
│  routes/                                                     │
│   ├ config.ts  → config.json (file JSON store)              │
│   ├ files.ts   → multer 写入 data/uploads/{jobId}/           │
│   ├ detect.ts  → 创建 Job，触发 detector.run(job)            │
│   └ apply.ts   → 应用选中建议 → 返回修改后 XML stream         │
│                                                              │
│  services/                                                   │
│   ├ xml/parser.ts   sax 流式 → TextNode[] {path, start, end}│
│   ├ xml/editor.ts   按偏移 splice 应用 edits（结构零改动）    │
│   ├ chunker.ts      按 structuralTags 切结构块，超长按 <p> 拆 │
│   ├ ollama.ts       undici POST /api/chat (format: json)     │
│   └ detector.ts     编排 chunk → ollama → Suggestion[]       │
│                                                              │
│  workers/pool.ts    p-limit(maxConcurrentFiles)              │
│  store/jsonStore.ts data/store.json: 最近一次 Job             │
└──────────────────────────────────────────────────────────────┘
                          │
                          ▼  HTTP
                  Ollama (用户配置 URL)
```

## 2. 关键数据契约

放在 `server/src/types.ts`，前端通过 `web/src/api/client.ts` 镜像导入（手抄一份，保持只读契约）。

```ts
export interface Config {
  ollamaUrl: string;               // 例如 http://127.0.0.1:11434
  model: string;                   // 例如 qwen2.5:7b-instruct
  structuralTags: string[];        // 默认 ['section','conbody','body','taskbody','refbody','topic','concept','reference','task']
  maxChunkChars: number;           // 默认 4000
  maxConcurrentFiles: number;      // 默认 3
  requestTimeoutMs: number;        // 默认 60000
  retries: number;                 // 默认 2
}

export interface TextNode {
  path: string;       // 简化 XPath
  text: string;       // 节点原始文本
  start: number;      // 在源串中的字符偏移（含）
  end: number;        // 字符偏移（不含）
}

export interface Suggestion {
  id: string;                 // {fileId}:{nodeIndex}:{localStart}
  fileId: string;
  fileName: string;
  path: string;               // node XPath
  original: string;           // 错别字原片段
  replacement: string;        // LLM 建议替换
  reason: string;             // LLM 说明
  contextBefore: string;      // 节点内片段上下文（最多 30 字）
  contextAfter: string;
  absoluteStart: number;      // 源文件字符偏移（含）
  absoluteEnd: number;        // 字符偏移（不含）
  status: 'pending' | 'applied' | 'rejected';
}

export interface Job {
  id: string;
  createdAt: number;
  files: { id: string; name: string; size: number }[];
  status: 'queued' | 'running' | 'completed' | 'failed';
  progress: {
    totalChunks: number;
    doneChunks: number;
    failedChunks: number;
    autoSkippedCount: number;
  };
  suggestions: Suggestion[];     // pending 列表（用户待确认）
  autoSkipped: Suggestion[];     // 命中拒绝记忆的建议（带 status: 'rejected'）
  errors: { fileId?: string; message: string }[];
}

export interface Rejection {
  original: string;
  replacement: string;
  rejectedAt: number;
}
```

## 3. LLM 调用契约（防止幻觉与回填错位）

**关键决策：不要让 LLM 返回 "free locator"**，否则映射回字符偏移会脆。改为：

- 把一个 chunk 内的所有 text-node 用编号包裹送入：
  ```
  [#0] 云计算的核心特征包括：
  [#1] 按需自助伏务
  [#2] 广泛网络接入
  ...
  ```
- 要求 LLM 输出（`format: "json"`）：
  ```json
  {
    "items": [
      { "nodeIndex": 1, "original": "伏务", "replacement": "服务", "reason": "形近字" }
    ]
  }
  ```
- 后端用 `nodeIndex` 拿到对应 `TextNode`，在 `node.text` 内 `indexOf(original)` 定位本地偏移，叠加 `node.start` 得到 **absoluteStart/End**。
- 校验：`source.slice(absStart, absEnd) === original` 才入库；否则丢弃并记 `errors[]`，**绝不**模糊匹配。

这样：
- 结构守护（用偏移 splice）  
- 定位准确（不靠 LLM 的字符级编号）  
- 失败可见（不静默吞掉）

## 4. 实施阶段（按依赖排序）

> 标记：🅢 串行依赖前置 | 🅟 可与同阶段任务并行

### Phase A — 基础设施（必须先于一切）🅢

A1. 初始化 monorepo：`pnpm-workspace.yaml`、根 `package.json` 脚本、`tsconfig.base.json`、`.eslintrc`、`.prettierrc`、`.gitignore`（含 `data/`、`dist/`、`node_modules/`）。  
A2. `server/` 骨架：Express + tsx 热更新 + `/api/health` 返回 `{ ok: true }`。  
A3. `web/` 骨架：Vite + Vue 3 + Element Plus + Pinia + Router；`vite.config.ts` 配 `/api` 代理到 `:3001`；首页打 `/api/health` 验证联通。  
A4. 共享类型：`server/src/types.ts` 落地全部契约。

✅ 验证：`pnpm dev` 同时启两端；浏览器看到首页 "Server: ok"。

### Phase B — XML / LLM 纯函数层（无 Express，仅 services + 单测）🅟（A 之后可三人并行）

B1. `services/xml/parser.ts`：sax 流式 → `TextNode[]`，跳过属性、注释、CDATA 外壳但保留其内文本节点不可改（CDATA 内容也是 text-node，需正确给 offset）。  
B2. `services/xml/editor.ts`：输入 `(source, edits[{ absoluteStart, absoluteEnd, replacement }])`，按 `start` 降序应用 splice，输出新串；要求**结构 diff 空**。  
B3. `services/chunker.ts`：根据 `structuralTags` 把 text-node 聚合成 chunk；超 `maxChunkChars` 按 `<p>` 边界拆，前后各带 1 段邻接做 context（context 段不进 LLM 的 `[#n]` 候选）。  
B4. `services/ollama.ts`：undici 客户端，`POST /api/chat`，`format: 'json'`，超时 + 指数退避重试；zod 校验响应。  
B5. `services/detector.ts`：把 chunk 喂给 ollama，按本规划第 3 节做回填与校验，产出 `Suggestion[]`。

✅ 验证：vitest 针对 4 个 fixture（含 SPEC 中的 DITA 示例）跑通；`editor` 的 "结构 diff = 空" 用 `xmllint --c14n` 校验；`ollama` 的契约用 mock。

### Phase C — API 层 🅢（依赖 B）

C1. `services/config` + `routes/config.ts`：GET 返回当前配置（带默认值合并），PUT 更新并落 `data/config.json`；zod 校验。  
C2. `store/jsonStore.ts`：原子写（写 tmp + rename），并发安全（async-mutex）。  
C2b. `store/rejectionStore.ts`：基于 jsonStore，提供 `list / add / remove / clear / contains(original, replacement)`，作用于 `data/rejections.json`。  
C3. `routes/files.ts`：`multer` 接收多文件，存 `data/uploads/{jobId}/`，强制 `.xml` 后缀 + 5MB/文件、20 文件上限校验；返回 `{ jobId, files[] }`。  
C4. `workers/pool.ts`：`p-limit(config.maxConcurrentFiles)`。  
C5. `routes/detect.ts`：`POST /api/jobs` 触发 detector；`GET /api/jobs/:id` 返回进度 + 当前 suggestions（前端**1s 轮询**）。detector 在归一化 Suggestion 后通过 `rejectionStore.contains` 过滤 → 命中的进 `autoSkipped[]`，未命中的进 `suggestions[]`。  
C6. `routes/apply.ts`：`POST /api/jobs/:id/apply` body=`{ applyIds: string[], rejectIds: string[] }`，对每个文件应用 applied 建议（按 absoluteStart 倒序 splice 防偏移漂移）；对 rejectIds 中每条调用 `rejectionStore.add`；产物：**单文件 stream，多文件 zip**。  
C7. `routes/rejections.ts`：`GET / DELETE /api/rejections`（清空），`DELETE /api/rejections/:index`（单条删）。  
C8. 任务结束清理：`data/uploads/{jobId}/` 与内存中的源串。

✅ 验证：用 REST client 跑完整链路 upload → detect → apply，下载文件做字节级 diff，只在勾选位置不同。

### Phase D — 前端 🅟（C5 之前可与 C 并行做静态 mock，之后再接真接口）

D1. API client + Pinia stores（config, job, rejection）。  
D2. `SettingsView.vue`：表单（Ollama URL、模型默认 `qwen3.5:4b`、结构块标签 tag-input、最大并发、超时、重试），保存触发 `PUT /api/config`；下半部分"已跳过的建议"列表 + 单条删除 / 全部清空。  
D3. `DetectView.vue`：左侧 `FileDropzone` + `FileList`，右侧 Tabs：`待确认` / `自动跳过`（autoSkipped）。  
D4. `SuggestionItem.vue`：原文 / 修正 / 原因 / `应用 · 拒绝` 按钮；底部"应用所选并下载"。  
D5. `DiffPreview.vue`：点条目展开上下文，错位置高亮。  
D6. `ProgressBar.vue`：基于 `progress.doneChunks / totalChunks`，错误数 + autoSkippedCount badge 提示。  
D7. 轮询逻辑：job store 启动 `setInterval(1000)` 拉 `GET /api/jobs/:id`，job 状态 `completed | failed` 时停止；离开页面或新建任务时清理。

✅ 验证：手动 e2e：上传 SPEC 示例（含手注入"伏务"），看到建议→勾选→下载→文件中已修正、结构未变。

### Phase E — 收尾 🅟

E1. README：安装 / 启动 Ollama / 启动平台 / 截图。  
E2. 错误体验：Ollama 不可达提示 + 重试按钮；上传超限友好报错。  
E3.（可选）Playwright 一条主路径用例。

## 5. 并行 vs 串行总览

```
A1 → A2,A3,A4 (A2/A3 可并行)
                 │
                 ▼
              [Phase B]  B1, B2, B3, B4 可三路并行；B5 依赖前四
                 │
                 ▼
              [Phase C]  C1↔C2 并行；C3 独立；C4 独立；C5 依赖 B5+C2+C4；C6 依赖 C5+B2；C7 收尾
                 │
                 ▼
              [Phase D]  D1 先；D2/D3/D4/D5/D6 并行（接 mock 或真接口）
                 │
                 ▼
              [Phase E]  扫尾
```

## 6. 风险与缓解

| # | 风险 | 影响 | 缓解 |
|---|---|---|---|
| R1 | `sax` 提供的位置精度不足以 byte-exact 回填 | 致命：结构会被破坏 | **已决定：B1 评估后采用自研轻量 tokenizer**。理由：`sax` / `saxes` 的 `position` 是"已消费字符数"，实体（`&amp;`）会让 `text.length` ≠ source 字符数，回填脆弱。手写 tokenizer 直接对源字符串切片取偏移，天然 byte-exact |
| R2 | LLM 不严格遵守 `format: 'json'` | 检测失败 | undici 调用 zod 校验，schema 不过即触发 retry；2 次仍失败该 chunk 标 `failed`，**绝不**模糊解析 |
| R3 | LLM 返回的 `original` 在节点内不存在或多处出现 | 错位 | 校验 `node.text.indexOf(original) >= 0`，多处出现时优先**LLM 返回的局部上下文**辅助定位，若仍不唯一则丢弃 + errors[] 记一笔 |
| R4 | 实体 / CDATA / 注释内的字符偏移歧义 | 修改后 XML 解析失败 | 偏移以 raw source 字符为准；fixture 必须覆盖 `&amp;` / `<![CDATA[]]>` / `<!-- -->` 场景 |
| R5 | 本地 Ollama 并发瓶颈 | 卡顿、超时 | 默认文件并发 3，单文件内 chunk 串行；UI 显示队列与失败重试 |
| R6 | 5MB 以下也可能有上万 text-node 导致 UI 卡 | 建议列表卡顿 | 用 `el-table-v2`（虚拟滚动）；建议列表分页或按文件折叠 |
| R7 | 用户改 `structuralTags` 后边界异常（嵌套结构块） | chunk 嵌套被算两次 | 切块算法采用"最外层匹配优先"，单元测试覆盖嵌套 case |
| R8 | 应用阶段多条建议落在同一节点 | 后应用的偏移漂移 | `editor` 强制按 `absoluteStart` **降序**应用；并对同节点多条做重叠检测，重叠时报错并整体回滚 |
| R9 | 拒绝记忆把合理建议误杀 | 用户错过真错别字 | 匹配键是精确 `(original, replacement)` 对而非 `original`；设置页显式可见 + 一键清空；命中条目以 `autoSkipped` 单独分组而非默默丢弃 |

## 7. 验证检查点（每阶段必须过）

- ✅ Phase A 末：`pnpm dev` 启动两端；首页显示 `Server: ok`；`pnpm lint && pnpm typecheck` 通过。
- ✅ Phase B 末：`pnpm --filter server test` 全绿；parser/editor 在 4 个 fixture 上"结构 diff = 空"。
- ✅ Phase C 末：REST 脚本完成 upload→detect→apply→download，下载产物逐字节 diff 符合预期。
- ✅ Phase D 末：手动 e2e 走通 SPEC §Success Criteria 第 1 条。
- ✅ Phase E 末：fresh clone 按 README 步骤启动成功。

## 8. 不在 MVP 范围（明确划线）

- 导出 CSV / JSON 报告
- 检测历史多任务持久化（只存最近一次）
- 用户自定义错别字白名单（区别于"拒绝记忆"）
- 前端 i18n
- SSE / WebSocket 进度推送（暂用 1s 轮询）
- Auth / 多用户隔离

## 9. 已决策事项

1. 默认模型 = `qwen3.5:4b`
2. 进度推送 = 1s 轮询
3. R1 发生时 = 切 `saxes`
4. 应用产物 = 单文件 stream / 多文件 zip
5. 拒绝记忆 = MVP 内，匹配键为精确 `(original, replacement)` 对，存 `data/rejections.json`
