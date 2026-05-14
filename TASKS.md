# Tasks: XML Typo Checker

> 从 `PLAN.md` 拆分而来。每个 Task 按依赖排序，单次会话可完成，触碰文件 ≤ 5，含 Acceptance / Verify / Files。  
> 状态约定：`[ ]` 未开始 · `[~]` 进行中 · `[x]` 完成 · `[!]` 阻塞

## Legend

- **Acceptance**：完成的客观条件
- **Verify**：用什么命令 / 脚本 / 手动检查确认
- **Files**：本任务预期触碰 / 创建的文件

---

## Phase A — Foundation

### A1. 初始化 monorepo 与工程规范

- [ ] **Task**：建立 pnpm workspace 与公共配置
- **Acceptance**：
  - 根目录有 `package.json` / `pnpm-workspace.yaml` / `tsconfig.base.json` / `.eslintrc.cjs` / `.prettierrc` / `.gitignore`
  - `.gitignore` 包含 `node_modules/`、`dist/`、`server/data/uploads/`、`server/data/store.json`、`server/data/rejections.json`、`server/data/config.json`
  - 根 `package.json` 提供 `dev / build / test / lint / lint:fix / format / typecheck` 脚本（先空跑/占位）
- **Verify**：`pnpm install` 成功；`pnpm lint` 因无源码空跑通过
- **Files**：`package.json`、`pnpm-workspace.yaml`、`tsconfig.base.json`、`.eslintrc.cjs`、`.prettierrc`、`.gitignore`

### A2. 后端骨架 + /api/health

- [ ] **Task**：搭建 server 包，Express + tsx 热更
- **Acceptance**：
  - `server/package.json` 含 `dev`（tsx watch）/`start`/`build`/`test`
  - `src/index.ts` 启动 Express，监听 3001，注册 `GET /api/health → { ok: true }`
  - 加入 JSON body parser、错误中间件（统一 `{ error: { code, message } }`）
- **Verify**：`pnpm --filter server dev` 后 `curl localhost:3001/api/health` 返回 `{"ok":true}`
- **Files**：`server/package.json`、`server/tsconfig.json`、`server/src/index.ts`、`server/src/middleware/error.ts`

### A3. 前端骨架 + 联通后端

- [ ] **Task**：搭建 web 包，Vite + Vue 3 + Element Plus + Pinia + Router
- **Acceptance**：
  - `vite.config.ts` 中 `/api` 代理到 `http://localhost:3001`
  - `App.vue` 启动时 axios `GET /api/health`，页面显示 `Server: ok` 或 `Server: down`
  - Element Plus 与 Pinia 全局注册可用
- **Verify**：`pnpm dev` 两端起来，浏览器 `http://localhost:5173` 看到 `Server: ok`
- **Files**：`web/package.json`、`web/vite.config.ts`、`web/index.html`、`web/src/main.ts`、`web/src/App.vue`

### A4. 共享类型定义

- [ ] **Task**：落地全部数据契约
- **Acceptance**：
  - `server/src/types.ts` 导出 `Config / TextNode / Suggestion / Job / Rejection / Chunk` 等接口，与 PLAN §2 一致
  - 提供 `DEFAULT_CONFIG`（默认值含 `model: 'qwen3.5:4b'`、`structuralTags`、`maxChunkChars: 4000`、`maxConcurrentFiles: 3`、`requestTimeoutMs: 60000`、`retries: 2`）
- **Verify**：`pnpm --filter server typecheck` 通过
- **Files**：`server/src/types.ts`、`server/src/constants.ts`

> ✅ **Checkpoint A**：`pnpm dev` 启动两端、首页显示 `Server: ok`、lint + typecheck 全绿。

---

## Phase B — XML / LLM 纯函数层

### B1. 黄金 fixture 与位置精度评估

- [ ] **Task**：准备 4 个 fixture XML，并写一个评估脚本验证 `sax` 位置精度
- **Acceptance**：
  - `tests/fixtures/` 下 4 个文件：`simple-dita.xml`（SPEC 示例 + 注入"伏务"）、`with-cdata.xml`、`with-entities.xml`（`&amp;` `&lt;` 等）、`with-comments-and-mixed.xml`
  - `server/scripts/eval-sax-offsets.ts` 跑完输出"每个 text-node 偏移→源串切片 == 节点内容"成功/失败列表
- **Verify**：`pnpm tsx server/scripts/eval-sax-offsets.ts` 全部 PASS；若任意 FAIL，记录到 PLAN R1 并切换到 `saxes`（此时本任务 acceptance 需在 `saxes` 上重新通过）
- **Files**：`tests/fixtures/simple-dita.xml`、`tests/fixtures/with-cdata.xml`、`tests/fixtures/with-entities.xml`、`tests/fixtures/with-comments-and-mixed.xml`、`server/scripts/eval-sax-offsets.ts`

### B2. xml/parser.ts 文本节点提取器

- [ ] **Task**：实现 `extractTextNodes(source) → TextNode[]`
- **Acceptance**：
  - 跳过 attribute / DOCTYPE / processing instruction / comment
  - 保留 CDATA 内文本作为 text-node（offset 指向 CDATA 内部的纯文本范围，不含 `<![CDATA[` 与 `]]>`）
  - 实体（`&amp;` 等）保持原样字符出现在 `text` 中、offset 指向源串中的实体起止位置
  - 给出简化 XPath，例如 `/concept/conbody/p[2]`
- **Verify**：`vitest` 对 B1 四个 fixture 跑通；断言：对每个返回节点 `source.slice(n.start, n.end) === n.text`
- **Files**：`server/src/services/xml/parser.ts`、`server/src/services/xml/parser.test.ts`

### B3. xml/editor.ts 偏移级编辑器

- [ ] **Task**：实现 `applyEdits(source, edits[]) → string`
- **Acceptance**：
  - 输入 edits = `[{ absoluteStart, absoluteEnd, replacement }]`，按 `absoluteStart` 降序应用 splice
  - 检测重叠（任两条区间相交即抛 typed Error），抛错时不返回部分结果
  - 不进行任何 XML 解析；纯字符串操作
- **Verify**：vitest 用例：(1) 单条替换；(2) 多条不相交；(3) 重叠抛错；(4) 对 B1 fixture 应用一条替换后用 `xmllint --c14n` 比对结构 diff 为空
- **Files**：`server/src/services/xml/editor.ts`、`server/src/services/xml/editor.test.ts`

### B4. chunker.ts 结构块切分

- [ ] **Task**：实现按 `structuralTags` 切块 + 超长按 `<p>` 拆 + 邻接 context
- **Acceptance**：
  - 入参 `(textNodes, source, opts)`，opts 含 `structuralTags`、`maxChunkChars`
  - 同一结构块内文本拼接长度 > `maxChunkChars` 时，按 `<p>` 边界拆为子 chunk，子 chunk 之间相互作为前后各 1 段 context（context 段标记 `forContext: true`，不参与 LLM 候选）
  - 嵌套结构块取**最外层**（不重复计入内层）
- **Verify**：vitest：(a) SPEC fixture 切出 1 个 chunk；(b) 人造 8000 字超长 conbody 切成 ≥2 子 chunk；(c) 嵌套 section 内 section 不重复
- **Files**：`server/src/services/chunker.ts`、`server/src/services/chunker.test.ts`

### B5. ollama.ts 客户端

- [ ] **Task**：实现 Ollama `/api/chat` 调用，含重试 + zod 校验
- **Acceptance**：
  - `callOllama({ url, model, messages, timeoutMs, retries })` 返回 `OllamaResult`
  - `format: 'json'`，system prompt 强约束输出 schema `{ items: [{ nodeIndex, original, replacement, reason }] }`
  - zod 校验失败 / HTTP 非 2xx / 超时 → 指数退避重试（默认 2 次）
  - 仍失败抛 `OllamaError`，**不返回 partial / 不本地兜底**
- **Verify**：vitest 用 `undici` MockAgent：(a) 正常 → 解析；(b) 一次失败一次成功；(c) 三次失败抛错；(d) JSON schema 不合抛错
- **Files**：`server/src/services/ollama.ts`、`server/src/services/ollama.test.ts`、`server/src/services/ollama.prompts.ts`

### B6. detector.ts 编排

- [ ] **Task**：把 chunk → ollama → Suggestion[]，按 PLAN §3 回填校验
- **Acceptance**：
  - 对每个 chunk，把候选 text-node 编号为 `[#0] [#1] ...`（context 段不编号但出现在拼接文本里）拼提示词
  - 调 ollama 后：取 `items[]`，校验 `nodeIndex` 在范围内、`node.text.indexOf(original) >= 0` 且唯一；否则丢弃并记 `errors[]`
  - 校验通过的产出 `Suggestion`，含 `absoluteStart/End`、`contextBefore/After`（节点内片段，最多 30 字）
- **Verify**：vitest 用 ollama mock 返回固定 JSON，断言 detector 输出的 `Suggestion[]` 字段；包括：(a) `nodeIndex` 越界丢弃；(b) `original` 未命中丢弃；(c) 多处出现且无 contextBefore 辅助 → 丢弃
- **Files**：`server/src/services/detector.ts`、`server/src/services/detector.test.ts`

> ✅ **Checkpoint B**：`pnpm --filter server test` 全绿；B3 中 `xmllint --c14n` 比对通过。

---

## Phase C — API 层

### C1. jsonStore + config 服务

- [ ] **Task**：原子 JSON 读写 + config 加载/保存
- **Acceptance**：
  - `jsonStore.ts` 提供 `readJson<T>(path, default) / writeJson(path, data)`，写操作 tmp + rename + `async-mutex`
  - `config.ts` 暴露 `getConfig() / updateConfig(patch)`，与 `DEFAULT_CONFIG` 合并
- **Verify**：vitest：并发 100 次 `writeJson` 后内容不损坏；patch 字段不影响未传字段
- **Files**：`server/src/store/jsonStore.ts`、`server/src/store/jsonStore.test.ts`、`server/src/config.ts`、`server/src/config.test.ts`

### C2. rejectionStore

- [ ] **Task**：拒绝记忆存储
- **Acceptance**：
  - 提供 `list() / add(r) / removeAt(index) / clear() / contains(original, replacement)`
  - 数据持久化到 `data/rejections.json`，重复 add 同一 `(original, replacement)` 对幂等
- **Verify**：vitest 覆盖以上所有方法 + 重启场景（删 module cache 重新 import 读到上次写入）
- **Files**：`server/src/store/rejectionStore.ts`、`server/src/store/rejectionStore.test.ts`

### C3. config 路由

- [ ] **Task**：`GET / PUT /api/config`
- **Acceptance**：
  - GET 返回合并后的 Config
  - PUT body 用 zod 校验（structuralTags 必须 `string[]`，model 非空，url 合法 http(s) URL，数字范围）
  - 写入后再返回最新 Config
- **Verify**：supertest：合法 PUT → 200 + 期望值；非法 → 400 + 错误信息
- **Files**：`server/src/routes/config.ts`、`server/src/routes/config.test.ts`

### C4. files 上传路由

- [ ] **Task**：`POST /api/files` 多文件上传
- **Acceptance**：
  - 使用 `multer` 写到 `data/uploads/{jobId}/`，`jobId` 用 `crypto.randomUUID()`
  - 校验：每文件 ≤ 5MB、最多 20 文件、`.xml` 后缀，命中任一立即 400 并清理本次已写文件
  - 返回 `{ jobId, files: [{ id, name, size }] }`
- **Verify**：supertest：合法多文件 → 200；超大 / 超数 / 非 xml → 400 且目录不残留
- **Files**：`server/src/routes/files.ts`、`server/src/routes/files.test.ts`

### C5. workers/pool

- [ ] **Task**：`p-limit` 封装
- **Acceptance**：导出 `createFilePool(concurrency)`，传入异步任务受限并发执行
- **Verify**：vitest 用 fake timer 验证最大并发数
- **Files**：`server/src/workers/pool.ts`、`server/src/workers/pool.test.ts`

### C6. detect 路由 + Job 编排

- [ ] **Task**：`POST /api/jobs` 启动 / `GET /api/jobs/:id` 查询
- **Acceptance**：
  - POST body `{ jobId }`（指向 C4 创建的 uploads 目录），同步创建 Job 入内存 + 落 `jobStore`，**异步**启动检测，立即 202 返回 `{ id }`
  - 检测流程：每个文件 → parser → chunker → 文件级 p-limit 受限的 detector.run → 按 `rejectionStore.contains` 过滤分到 `suggestions[]` 或 `autoSkipped[]`
  - `progress` 字段实时更新（totalChunks / doneChunks / failedChunks / autoSkippedCount）
  - GET 返回完整 Job 快照；status `running / completed / failed`
- **Verify**：supertest 集成测试：mock ollama 返回固定 JSON，启动 job → 轮询 GET 直到 completed → 校验 `suggestions` 与 `autoSkipped` 分布；errors 字段在 ollama 全部失败场景为预期内容
- **Files**：`server/src/routes/detect.ts`、`server/src/services/jobRunner.ts`、`server/src/store/jobStore.ts`、`server/src/routes/detect.test.ts`

### C7. apply 路由

- [ ] **Task**：`POST /api/jobs/:id/apply`
- **Acceptance**：
  - body：`{ applyIds: string[], rejectIds: string[] }`，用 zod 校验
  - 对每个文件：取 applyIds 命中的 Suggestion，调 `editor.applyEdits` → 得到修改后字符串
  - 对 rejectIds 中每条调 `rejectionStore.add({ original, replacement })`
  - 响应：单文件 → `Content-Type: application/xml` 直接 stream；多文件 → `Content-Type: application/zip`，文件名保留
  - 应用完成后清理 `data/uploads/{jobId}/`
- **Verify**：supertest：单文件返回 stream 字节比对 == 期望；多文件返回 zip，解压后内容比对；之后 GET `/api/rejections` 包含新增条目；uploads 目录已删
- **Files**：`server/src/routes/apply.ts`、`server/src/routes/apply.test.ts`

### C8. rejections 路由

- [ ] **Task**：`GET /api/rejections`、`DELETE /api/rejections`、`DELETE /api/rejections/:index`
- **Acceptance**：
  - GET 返回完整列表
  - DELETE 全列表清空，DELETE :index 删除单条
- **Verify**：supertest 覆盖三种操作并断言 rejectionStore 状态
- **Files**：`server/src/routes/rejections.ts`、`server/src/routes/rejections.test.ts`

> ✅ **Checkpoint C**：REST 脚本 / Bruno 集合跑完 upload → detect → apply → download 链路；下载产物字节级 diff 仅在勾选位置不同。

---

## Phase D — Frontend

### D1. API client + Pinia stores

- [ ] **Task**：axios 客户端 + 三个 store
- **Acceptance**：
  - `api/client.ts` 集中类型化封装：`getConfig / putConfig / uploadFiles / startJob / getJob / applyJob / listRejections / deleteRejection / clearRejections`
  - `stores/config.ts`、`stores/job.ts`（带轮询控制）、`stores/rejection.ts`
  - 类型字段与 server `types.ts` 一致（手动同步即可，加 lint 友好的 TODO 注释指向 SPEC §Data Contract）
- **Verify**：Vitest 简单单测对 store action 调用 client mock 后状态变化
- **Files**：`web/src/api/client.ts`、`web/src/api/types.ts`、`web/src/stores/config.ts`、`web/src/stores/job.ts`、`web/src/stores/rejection.ts`

### D2. SettingsView

- [ ] **Task**：设置页（Ollama + 拒绝记忆）
- **Acceptance**：
  - 表单：Ollama URL、模型（默认 `qwen3.5:4b`）、结构块标签（tag-input）、maxConcurrentFiles、maxChunkChars、requestTimeoutMs、retries
  - 表单校验提示对齐 zod 错误
  - 下方"已跳过的建议"：列表 + 每条删除 + 全部清空
- **Verify**：手动 e2e：改字段保存 → 刷新页面字段保留；新增/删除 rejection 后列表实时更新
- **Files**：`web/src/views/SettingsView.vue`、`web/src/components/RejectionList.vue`

### D3. DetectView 主结构 + FileDropzone + FileList

- [ ] **Task**：上传与文件列表
- **Acceptance**：
  - 拖拽 / 点击多选上传，前端校验 `.xml` + 5MB + 20 文件上限（与后端一致），命中提示
  - FileList 显示文件名、大小、移除按钮；右上角"开始检测"按钮
  - 点击后调 `/api/files` 再调 `/api/jobs`，进入"检测中"态
- **Verify**：手动 e2e：选 3 个 xml + 1 个 png → png 被拒；3 个全 xml → 开始检测
- **Files**：`web/src/views/DetectView.vue`、`web/src/components/FileDropzone.vue`、`web/src/components/FileList.vue`

### D4. SuggestionList + 轮询

- [ ] **Task**：建议列表 + 进度
- **Acceptance**：
  - job store 启动后 1s 轮询 GET，job `completed | failed` 停止；离开 view 或开新任务先停轮询
  - Tabs：`待确认 (n)` / `自动跳过 (m)`
  - 待确认列表使用 `el-table-v2`（虚拟滚动）展示 Suggestion；列：文件名、节点路径、原文 / 修正、原因、操作（应用 · 拒绝 · 详情）
  - 顶部 `ProgressBar`：百分比 = doneChunks/totalChunks；失败 chunks badge；autoSkipped badge
- **Verify**：手动 e2e：示例 XML 检测完成 → 看到注入的"伏务→服务"建议
- **Files**：`web/src/components/SuggestionList.vue`、`web/src/components/SuggestionItem.vue`、`web/src/components/ProgressBar.vue`

### D5. DiffPreview

- [ ] **Task**：上下文高亮
- **Acceptance**：点条目展开抽屉或 Popover，渲染 `contextBefore + 红色删除线(original) + 绿色(replacement) + contextAfter`
- **Verify**：手动检查抽屉显示
- **Files**：`web/src/components/DiffPreview.vue`

### D6. 应用 / 下载流程

- [ ] **Task**：批量应用 + 触发下载
- **Acceptance**：
  - 选择 Suggestion 行多选 → 底部条按钮：`应用所选并下载` / `拒绝所选`
  - 应用：POST `/api/jobs/:id/apply` body 含 applyIds（选中应用）+ rejectIds（选中拒绝）；响应是文件流，前端用 blob + `<a download>` 触发下载（单文件 .xml / 多文件 .zip）
  - 下载完成后页面回到初始上传态
- **Verify**：手动 e2e：勾选"伏务→服务"应用 → 下载文件中已修正 + 结构未变（用 `xmllint --c14n` 比对）；勾选"拒绝"后下次检测同样建议进入 autoSkipped
- **Files**：`web/src/views/DetectView.vue`（更新）、`web/src/components/ActionBar.vue`

> ✅ **Checkpoint D**：完整链路手动 e2e 通过 SPEC §Success Criteria 第 1、6 条。

---

## Phase E — Polish

### E1. README

- [ ] **Task**：写 README
- **Acceptance**：
  - 包含：项目简介、前置（Node 20、Ollama + `ollama pull qwen3.5:4b`）、`pnpm install && pnpm dev`、截图 / GIF（可后补）、常见问题
  - 提供 example XML 路径与"试一下"步骤
- **Verify**：fresh clone 按 README 操作可启动至看到首页
- **Files**：`README.md`

### E2. 错误体验

- [ ] **Task**：错误友好化
- **Acceptance**：
  - Ollama 不可达：前端横幅提示 + 设置页"测试连接"按钮
  - 上传校验失败：Element Plus message 友好文案
  - Job 失败：详情面板列 `errors[]`
- **Verify**：手动断网 Ollama 后能看到提示并可重试
- **Files**：`web/src/components/AppBanner.vue`、`web/src/views/SettingsView.vue`（更新）、`server/src/routes/config.ts`（增加 `POST /api/config/test`）

### E3.（可选）Playwright 一条主路径用例

- [ ] **Task**：上传 → 检测 → 应用 → 下载 自动化用例
- **Acceptance**：playwright test 通过；CI 在本地 ollama mock（或 stubbed）下可跑
- **Verify**：`pnpm test:e2e`
- **Files**：`tests/e2e/main-flow.spec.ts`、`tests/e2e/fixtures/`

> ✅ **Checkpoint E**：fresh clone → README 步骤 → 跑通示例。

---

## 任务地图（依赖关系）

```
A1 → A2,A3,A4
              ↓
            B1 → B2,B3,B4
                       ↓
                      B5 → B6
                              ↓
                            C1,C2 → C3,C4,C5,C8
                                          ↓
                                         C6 → C7
                                                ↓
                                              D1 → D2,D3
                                                        ↓
                                                       D4 → D5,D6
                                                                ↓
                                                              E1,E2,(E3)
```

## 在开始 Implement 前还需你确认的假设

我对"拒绝记忆"补了几个实现细节（SPEC 与 PLAN 已写入），请确认或纠正：

1. 匹配键：**精确 `(original, replacement)` 对** —— 如果 LLM 给出同一 `original` 但不同 `replacement`，仍展示
2. 作用范围：**全局**（不区分文件 / 任务 / 项目），存 `data/rejections.json`
3. 命中表现：进入 `autoSkipped[]` 分组并在 UI Tabs 单独可见，**不**直接静默丢弃
4. 没有过期时间，仅由用户在设置页清理
5. 拒绝 ≠ 应用：当一条建议同时出现在 `rejectIds` 和 `applyIds` 时返回 400

---

请告诉我：

- **(A)** 任务清单与上述 5 条假设全部 OK，开始按 A1 → A2 ... 顺序进入 **Phase 4: Implement**
- **(B)** 有调整（指出具体 Task 或假设编号）
