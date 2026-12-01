# 简历优化 Agent 项目 · Day 1 学习总结

> **日期**：2026-11-27  
> **目标**：从“只有文档和向量库两个文件夹”起步，跑通 RAG + 两阶段流式点评的核心闭环，并建立后续全栈开发的知识笔记与 AI 协作规则。

---

## 一、今天完成了什么（0 → 1 核心闭环）

1. **摸清项目家底与文档体系**
   - 梳理了原项目全部 11 份文档（入口：[README.md](file:///f:/MyLearning/HY/code/doc/README.md)、[ARCHITECTURE.md](file:///f:/MyLearning/HY/code/doc/ARCHITECTURE.md)、[API.md](file:///f:/MyLearning/HY/code/doc/API.md)、[STREAMING.md](file:///f:/MyLearning/HY/code/doc/STREAMING.md)、[PITFALLS.md](file:///f:/MyLearning/HY/code/doc/PITFALLS.md) 等），明确了真实研发流程中“设计契约类文档开发前定初稿、踩坑与操作手册开发中/上线后定稿”的节奏。
   - 检查了本地现成向量数据库 [chroma.sqlite3](file:///f:/MyLearning/HY/code/chroma/chroma.sqlite3)，确认内含 **484 份简历的 2,395 段文本**（原集合 `resume-knowledge-base`，OpenAI 1536 维向量）。
2. **打通本机开发环境与 Gemini API**
   - 核验本机已具备 Node 24、Python 3.14、Chroma 1.4.4、Git，补装全局包管理工具 `pnpm`。
   - 接入 Google AI Studio 的 Gemini API，明确了免费额度与 Google AI Pro 附带云额度的使用方式。
3. **从零跑通 3 课最小实战 Demo（`demo-step1/`）**
   - **第 1 课**（[1-basic-review.ts](file:///f:/MyLearning/HY/code/demo-step1/src/1-basic-review.ts)）：无 RAG 的两阶段流式简历点评（流式文字 + 结构化评分 JSON）。
   - **第 2 课**（[2-rebuild-kb.ts](file:///f:/MyLearning/HY/code/demo-step1/src/2-rebuild-kb.ts)）：无损读取原库纯文本，用 `gemini-embedding-001` 重建本地 Chroma 集合 `resume-kb-gemini`。
   - **第 3 课**（[3-rag-review.ts](file:///f:/MyLearning/HY/code/demo-step1/src/3-rag-review.ts)）：在线检索 Top-5 相似简历拼进 Prompt，亲手对比“无 RAG vs 有 RAG”的点评效果。
   - 公共模型配置与 Schema 契约见 [config.ts](file:///f:/MyLearning/HY/code/demo-step1/src/config.ts)，运行指南见 [demo-step1/README.md](file:///f:/MyLearning/HY/code/demo-step1/README.md)。

---

## 二、今天吃透的 5 个 Agent 核心原理（大白话 + 前端类比）

### 1. 两阶段输出策略（流式文字 + 结构化 JSON）
- **解决什么问题**：大模型生成完整点评要等 15~30 秒，直接干等用户体验差；但前端评分卡和建议列表又必须拿到字段严谨的 JSON。
- **怎么做**：
  - **Phase 1（流式输出）**：像接水龙头一样，模型每生成几个字就立刻推出来显示，减少白屏焦虑；
  - **Phase 2（结构化输出）**：把 Phase 1 的评语一并喂给模型，强制它按模板交出一份合法 JSON，既能直接渲染评分卡，又保证分数和文字评语前后一致。

### 2. RAG（检索增强生成）的本质
- **一句话理解**：**先查相关参考资料 → 贴进 Prompt → 让大模型看着资料对比答题**，避免点评“泛泛而谈”。
- **两半流程**：
  - **离线建库**：历史简历切块 → 转成代表语义的“数字坐标”（向量）→ 存入 Chroma；
  - **在线检索**：新简历转成坐标 → 按余弦相似度（`1 - 余弦距离`）找最像的 5 段参考简历 → 注入 Prompt 作为标杆。
- **三条工程铁律**：
  1. **入库与查询必须用同一个 Embedding 模型**（不同厂商的向量空间互不相通，不能混查）；
  2. **写入 Chroma 前必须清洗元数据标签（`metadata`）**：Chroma 底层表只收扁平的 `string | number | boolean`，混进 `null`/`undefined`/嵌套对象会直接报 `422`；
  3. **分批写入 & 打印检索结果**：分批防止请求体过大（`413`）或限流；调试时一定要把查出的参考简历和相似度打出来看，区分是“检索没找准”还是“模型答不好”。

### 3. Zod Schema（自带质检员的“活图纸”）
- **前端类比**：TypeScript `interface` 只是“纸面图纸”（编译成 JS 后就消失了）；**Zod** 类似前端表单校验库（如 `Yup` / `async-validator`）与 TS 的合体，是**“自带运行时质检员的活图纸”**。
- **一份定义干 3 份活**：
  1. 转成 JSON Schema 发给大模型当“标准答题卡”（`.describe(...)` 就是印在答题卡上的填表说明）；
  2. 收到数据时在运行时真正做合法性校验；
  3. 用 `z.infer` 自动推导出 TS 类型给前后端复用，避免手写两份。
- **跨厂商避坑**：OpenAI 可选字段要求 `.nullable().optional()`（见 [doc/PITFALLS.md](file:///f:/MyLearning/HY/code/doc/PITFALLS.md) #13），而 **Gemini 底层协议不支持数组型 `type`，只能写 `.optional()`**，否则报 `400`。

### 4. LLM 调用稳定性三板斧
- **防静默假死**：显式设置 `maxRetries: 1` 并加请求超时（`AbortSignal.timeout`），避免服务端 `503` 时框架在后台默默重试 6 次导致“干等几分钟无输出”。
- **统一入口 + 自动降级**（类比前端封装 `axios.create()` + 请求拦截器失败切备用源）：标准顺序为**主模型 `gemini-3.8-flash`（质量优先）→ 降级模型 `gemini-3.5-flash-lite`（遇 `503/429` 自动切换保可用）**；两者均由 `.env` 控制，调试高峰期可临时切为 `gemini-3.5-flash-lite` 提速；禁用已对新用户下线的 `gemini-2.5-flash`。
- **防流式乱码**：模型流式吐出的片段可能是纯字符串，也可能是内容块数组（如思考块 + 文本块），消费前必须统一提取文本，避免输出 `[object Object]`。

### 5. 排障状态码直觉
- `404`：查模型名或接口地址；
- `401 / 403`：查 API Key 或权限；
- `400`：查请求体或 Schema 规范；
- `429`：查额度或调用频率限流；
- `503`：服务端高负载拥堵（触发自动降级）。

---

## 三、前端工具链与 TypeScript 实战入门

### 1. `pnpm` vs `npm`
- **省硬盘 + 装包快**：像“公共图书总馆”，电脑全局只存一份依赖，各项目通过硬链接引用；
- **原生 Monorepo 强项**：后续拆分 `packages/shared`、`packages/backend`、`packages/frontend` 时，改共享类型前后端立刻生效；
- **防幽灵依赖**：结构严格，避免误用未在 `package.json` 声明的间接依赖。

### 2. 本机新环境 3 个真实避坑（Windows + Node 24 + pnpm v12 + TS 7）
- **pnpm v12 放行构建脚本**：不再读取 `package.json` 中的旧 `pnpm` 字段，需在 `pnpm-workspace.yaml` 中用 `allowBuilds` 放行（如 `esbuild`）。
- **TypeScript 7 类型加载变化**：不再隐式加载全部 `@types/*`，Node 项目的 `tsconfig.json` 必须显式配置 `"types": ["node"]`。
- **Node 24 体面退出 & 类型体检**：脚本异常退出优先设 `process.exitCode = 1`（避免直接 `process.exit(1)` 触发 Windows libuv 句柄断言）；改完 TS 后跑 `tsc --noEmit` 做只体检不打包的全量类型检查。

### 3. 纯 JavaScript 前端快速看懂 TypeScript
> TS = 你本来就会写的 JS + 给变量/参数贴“类型便签”。不用停下来硬啃教程，在真实项目里边写边熟即可。

本项目 90% 的代码只涉及这 5 个高频写法：
1. `query: string` → 给变量/参数贴类型便签；
2. `example?: string` → 问号表示选填字段；
3. `Record<string, unknown>` → 心里翻译成“一个普通 JS 对象 `{}`”；
4. `<T>` / `Promise<string>` → 泛型是“类型的占位符”，`Promise<string>` 表示异步结束后会拿到一个字符串；
5. `type X = z.infer<typeof XSchema>` → 固定“省事咒语”，从 Zod 图纸自动抽出 TS 类型。

---

## 四、前端转 Agent 的方法论与今天建好的资产

### 1. 抓大放小：练好「3 个能」，发挥前端优势
不用死背具体框架或冷门 SDK 的 API 函数名（生态变化快、随时可查或让 AI 写），重点积累：
- **能 Review**：一眼看出 AI 写的代码有没有超时、重试、Schema、元数据清洗等隐患；
- **能 Debug**：出问题能沿链路快速定位在解析层、RAG 检索层、Prompt 层、Schema 层还是 SSE 传输层；
- **能定方案**：面对新需求（JD 匹配、缓存提速、流式交互）能拍板技术路线，并充分发挥前端在流式打字机、卡片交互体验上的天然优势。

### 2. 今天建好的「长期沉淀资产」
- **写给自己看的 3 份活文档**：
  - 踩坑本（练 Debug）：[my-notes/PITFALLS.md](file:///f:/MyLearning/HY/code/my-notes/PITFALLS.md)
  - 架构决策卡（练定方案）：[my-notes/DECISIONS.md](file:///f:/MyLearning/HY/code/my-notes/DECISIONS.md)
  - Code Review 自查清单（练 Review）：[my-notes/CHECKLIST.md](file:///f:/MyLearning/HY/code/my-notes/CHECKLIST.md)
- **写给 AI 看的长期项目规则（通过 `/learn` 沉淀）**：
  - [AGENTS.md](file:///f:/MyLearning/HY/code/AGENTS.md)（后续新开会话框自动加载，涵盖大白话 + 前端类比风格、TS 实战讲解方式以及本项目 5 条技术硬约束）。

---

## 五、后续项目推进规划（阶段 2 ~ 阶段 5）

- **阶段 2（下一阶段）：全栈最小闭环 —— 简历点评网页版（MVP）**
  - 初始化 pnpm Monorepo：`packages/shared`、`packages/backend`、`packages/frontend`；
  - 后端：Express + `pdf-parse@1.1.1` / `mammoth` 文件解析 + SSE 中间件 + LangGraph `reviewAgent`（支持可选 JD）；
  - 前端：React + Vite 代理 + 上传组件 + `useSSE`（`fetch + ReadableStream` 断包拼接与取消）+ 流式渲染 + 评分卡。
- **阶段 3：横向扩展「简历优化」与「简历生成」**
  - 复用底座，补全 `/optimize`（原文 vs 建议 Diff 对比 + ATS 关键词）与 `/generate`（多段表单 + 简历预览 + PDF 导出）。
- **阶段 4：知识库管理与全量离线入库**
  - 实现 `/knowledge` 列表、PDF/HTML 预览、一键跳转点评/优化，以及 `pnpm ingest` 离线分块向量化。
- **阶段 5：工程化进阶（可选加分项）**
  - 参考 [doc/CACHING.md](file:///f:/MyLearning/HY/code/doc/CACHING.md) 接入 Redis 缓存、建立固定简历 Eval 评测集、参考 [doc/DEPLOYMENT.md](file:///f:/MyLearning/HY/code/doc/DEPLOYMENT.md) 容器化部署。

> **下次新开会话框的推荐开场白**：  
> “请先阅读 `doc/ARCHITECTURE.md`、`doc/API.md`、`my-notes/DECISIONS.md` 和 `demo-step1/src/config.ts`，现在开始**阶段 2**：搭建 pnpm Monorepo（`packages/shared`、`backend`、`frontend`），先跑通「简历点评」全栈最小闭环（上传 PDF/DOCX → RAG 检索 → SSE 流式点评 → 评分卡渲染）。”
