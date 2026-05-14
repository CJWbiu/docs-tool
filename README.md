# XML 错别字检测平台

一个在**自己电脑上**就能跑的小工具：把 XML 技术文档（比如 DITA 手册、bookmap、ditamap 等）拖进网页，它会自动找出**中文错别字**和**英文拼写错误**，给你一份"建议修改清单"。你勾选哪条就改哪条，**不会动文档的格式和标签**，最后一键下载改好的文件。

> 一句话理解：**错别字 + 拼写检查的"Word 审阅"，但专为 XML 文档设计，并且完全跑在你自己的电脑上，不上传任何文件到云端。**

---

## 它能做什么

- 一次拖入多个 XML 系文档，自动检查（默认同时处理 3 个文件）
  - 支持的扩展名：`.xml`、`.dita`、`.ditamap`、`.bookmap`、`.ditaval`、`.xhtml`
- 只动**正文里的文字**，**不会动**标签、属性、注释里的内容，更不会破坏 XML 结构
- 每条建议都让你**人工确认**才修改，错改的可以直接跳过
- 你"拒绝"过的建议，下次遇到同样的会自动忽略，不会再来烦你
- 改完后：单个文件直接下载，多个文件自动打包成 zip

---

## 准备工作（一次性，约 10 分钟）

需要在电脑上装 3 样东西。如果已经装过，直接跳到[启动平台](#启动平台)。

### 1. 安装 Node.js（运行环境）

去官网下载 **LTS 版本（推荐 22）**：<https://nodejs.org/zh-cn>

下载后双击安装包，一路"下一步"即可。装好后打开**终端**（macOS 叫"终端 / Terminal"，Windows 叫"PowerShell"或"命令提示符"），输入：

```bash
node -v
```

看到类似 `v22.x.x` 就说明装好了。

### 2. 启用 pnpm（包管理器）

在终端里执行下面**两行**命令（复制粘贴即可）：

```bash
corepack enable
corepack prepare pnpm@latest --activate
```

验证一下：

```bash
pnpm -v
```

看到一个版本号（比如 `10.x.x`）就 OK。

### 3. 安装 Ollama（本地 AI 引擎）

Ollama 是一个能在你电脑上跑 AI 模型的小程序，本工具的"找错别字"靠它完成。

- **macOS / Windows**：去 <https://ollama.com> 下载安装包，双击安装，装完它会自己在后台运行
- **Linux**：在终端执行 `curl -fsSL https://ollama.com/install.sh | sh`

装好后，在终端执行下面这条命令，**下载一次模型**（约 2.5GB，只需下载一次，以后启动就不用再下了）：

```bash
ollama pull qwen3.5:4b
```

> 网速一般的话需要几分钟，请耐心等待。下完后这个模型就保存在你电脑上了。

---

## 启动平台

把这个项目下载到本地后，在**项目文件夹**（包含 `package.json` 的那个目录）打开终端，**按顺序**执行：

```bash
# 第 1 步：安装项目依赖（首次启动时执行一次，约 1-3 分钟）
pnpm install

# 第 2 步：启动平台
pnpm dev
```

看到终端里出现 `http://localhost:5173` 字样，就说明启动成功。

打开浏览器，访问 **<http://localhost:5173>** 即可使用。

> 想关闭平台？回到刚才那个终端窗口，按 `Ctrl + C`。

---

## 怎么用

### 第一次进来：先打开"设置"看一眼

点击页面右上角的 **"设置"**（或访问 <http://localhost:5173/settings>）：

- **Ollama 地址**：默认就是 `http://127.0.0.1:11434`，一般不用改
- **模型**：默认 `qwen3.5:4b`，建议先用这个跑通流程
- 点一下 **"测试连接"**，绿色就说明 Ollama 工作正常
- 其他选项（结构块标签、并发、超时）不懂可以先不动

### 检查文档（主流程）

1. 回到首页 <http://localhost:5173>
2. 把 XML / DITA 文件**拖进虚线框**，或点"选择文件"
   - 支持 `.xml` / `.dita` / `.ditamap` / `.bookmap` / `.ditaval` / `.xhtml`
   - 单个文件最大 5 MB
   - 一次最多 20 个文件
3. 点 **"开始检测"**，进度条会实时更新（速度取决于你电脑性能和文件大小）
4. 检测完成后，下面会出现一份"建议清单"，每条长这样：

   > 第 12 行 · "登陆系统" → "登录系统"   ☐ 应用   ☐ 拒绝

   - **勾"应用"**：这条会被改
   - **勾"拒绝"**：跳过这条，并且**记下来**，以后不再提示同样的修改
   - **都不勾**：这次跳过，但下次遇到还会再提示

5. 选好后点 **"应用所选并下载"**：
   - 一个文件 → 直接下载改好的同名文件（保留原扩展名，如 `.dita`）
   - 多个文件 → 自动打包成 `.zip` 下载

### 管理"拒绝过"的修改

设置页最下方有"拒绝列表"：可以查看自己拒绝过哪些建议、单条删除、或一键清空。

---

## 常见问题

**Q：启动后浏览器打不开，或终端报红色 `ECONNREFUSED 127.0.0.1:11434`？**
A：Ollama 没在跑。打开 Ollama 应用让它后台运行；或在终端执行 `ollama serve`。然后回设置页点"测试连接"。

**Q：检测特别慢？**
A：本地 AI 推理速度取决于电脑配置（CPU/内存/显卡）。可以：① 减少并发文件数；② 把文档拆小；③ 升级硬件。

**Q：想用更"聪明"的模型，找出更多错？**
A：执行 `ollama pull qwen3.5:14b` 下载一个更大的模型，然后到设置页把"模型"字段改成 `qwen3.5:14b`。**注意：模型越大越慢，对内存要求越高（14b 建议 16GB 以上内存）。**

**Q：我的文档不是 DITA，标签结构不一样？**
A：设置页里有"结构块标签"，可以自由增删（比如填 `chapter, sect1, paragraph`），平台会按这些标签切分文档去送检。

**Q：会不会把我的文档传到网上？**
A：**不会**。所有文件、所有 AI 推理都在你自己的电脑上完成，不需要联网（除了第一次下载模型）。

**Q：怎么彻底卸载？**
A：删掉项目文件夹即可。如果也不要 Ollama 了，可以从应用程序里卸载，再删掉 `~/.ollama` 文件夹（里面是已下载的模型）。

---

## 进阶：开发者参考

> 以下内容面向需要二次开发或调试的同学，普通使用者可忽略。

### 命令速查

```bash
pnpm dev                          # 并发启动 server (:3001) 与 web (:5173)
pnpm build                        # 全工作区构建
pnpm test                         # 全工作区单元测试
pnpm lint                         # ESLint
pnpm typecheck                    # 类型检查（含 vue-tsc）
pnpm format                       # Prettier
pnpm --filter server test:e2e     # 端到端 smoke（内嵌 mock Ollama）
pnpm --filter server eval:offsets # 在 fixtures 上验证 tokenizer 偏移精度
```

### 目录结构

```
.
├── SPEC.md / PLAN.md / TASKS.md      → 设计文档（与代码同步演进）
├── server/                            → Express + TypeScript 后端
│   ├── src/
│   │   ├── services/xml/              → 自研 tokenizer + 偏移编辑器
│   │   ├── services/chunker.ts        → 按结构块切分
│   │   ├── services/ollama.ts         → undici 客户端 + zod 校验
│   │   ├── services/detector.ts       → chunk → ollama → Suggestion
│   │   ├── services/jobRunner.ts      → Job 编排（并发 + 拒绝过滤）
│   │   ├── routes/                    → config / files / detect / apply / rejections
│   │   └── store/                     → jsonStore / rejectionStore / jobStore
│   └── data/                          → 运行时数据（gitignored）
└── web/                               → Vue 3 + Element Plus 前端
    └── src/
        ├── api/                       → axios 客户端 + 类型
        ├── stores/                    → Pinia: config / job / rejection
        ├── views/                     → DetectView / SettingsView
        └── components/                → FileDropzone / SuggestionList / RejectionList
```

### 关键设计

- **结构守护**：所有应用操作走偏移级字符串 splice，不解析 XML，不重写格式
- **LLM 契约**：候选节点以 `[#0] [#1] ...` 编号送入，LLM 返回 `nodeIndex + original + replacement`，杜绝字符级 locator 错位
- **回填校验**：`node.text.indexOf(original)` 必须唯一命中，否则丢弃并记 error，**不模糊匹配**
- **应用排序**：同文件多条建议按 `absoluteStart` 降序 splice，避免偏移漂移
- **拒绝匹配键**：精确 `(original, replacement)` 对，同 `original` 不同 `replacement` 仍展示

### 运行时依赖矩阵

| 依赖 | 版本 | 备注 |
|---|---|---|
| Node.js | ≥ 20 | LTS 推荐 22 |
| pnpm | ≥ 9 | `corepack enable && corepack prepare pnpm@latest --activate` |
| Ollama | 任意稳定版本 | <https://ollama.com> |
| Ollama 模型 | `qwen3.5:4b`（默认） | `ollama pull qwen3.5:4b` |
