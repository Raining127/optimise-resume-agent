# 简历优化 Agent 项目开发与协作规则

## 1. 讲解与笔记风格
- 开发者具有纯 JavaScript 前端背景、正在学习 Agent 应用开发与 TypeScript 实战；所有回复、文档、笔记和代码注释均使用中文。
- 项目中**正常且规范地使用 TypeScript**（不要刻意回避 TS 特性）；遇到较复杂的类型写法（如泛型、工具类型、`z.infer` 等）时，主动用 JavaScript 对比和通俗语言顺手讲解，帮助边做边学。
- 写笔记、架构文档和讲解原理时，**优先使用大白话和前端类比**（例如把模型工厂类比为 `axios.create()`，把自动降级类比为请求拦截器重试），**不要直接堆砌未经解释的自定义函数名**。
- 涉及新概念或新模块时，先讲清楚“这一步解决什么问题、为什么这样选”，再展示精简代码。
- **三步陪练协作节奏**：开启新功能或需求变更时，优先采用「① 先给极简地图/方法（如全栈 5 抽屉：shared 数据图纸 / backend prompts / backend agents&routes / frontend store / frontend pages&components&utils）→ ② 先由开发者自己看代码判断要动哪些模块、可能踩哪些坑 → ③ 助手点评补漏后再落地实现与 Review」，避免直接跳过思考替用户改完所有代码。

## 2. 大模型与向量库选型（覆盖 `doc/` 中的旧 OpenAI 配置）
- 本项目使用 **Google Gemini API**（`@langchain/google-genai`），不使用原文档中的 OpenAI / linkapi 配置。
- **对话模型主备降级**：标准主模型为 `gemini-3.8-flash`（质量优先），备选降级模型为 `gemini-3.5-flash-lite`（遇 `503`/`429` 自动降级保可用）；两者均由 `.env`（`GEMINI_MODEL`、`GEMINI_FALLBACK_MODEL`）控制，调试高峰期可临时在 `.env` 中切换。
- **禁用下线模型**：禁止使用已对新用户下线的 `gemini-2.5-flash`。
- **Embedding 与知识库集合**：固定使用 `gemini-embedding-001`，对应本地 Chroma 集合为 `resume-kb-gemini`；禁止修改或混用原有的 OpenAI 向量集合 `resume-knowledge-base`。

## 3. Gemini 结构化输出（Zod Schema）规范
- 凡是传给 Gemini `withStructuredOutput()` 的 Zod Schema，可选字段**只写 `.optional()`，禁止叠加 `.nullable()`**（覆盖 `doc/PITFALLS.md` #13 的 OpenAI 写法，避免触发 Gemini Protobuf `400` 报错）。
- Schema 中每个关键字段都必须编写清晰的中文 `.describe(...)`。

## 4. LLM 调用稳定性与流式解析
- 创建对话模型实例时显式设置 `maxRetries: 1`，所有外部模型调用都必须配置超时（如 `AbortSignal.timeout`），防止 `503`/`429` 后台静默重试导致假死。
- 流式消费 `chunk.content` 时必须同时兼容 `string` 和内容块数组（提取 `type === 'text'` 的片段），兼容思考模型与工具调用块，避免输出 `[object Object]`。
- 必须通过客户端断开信号（`userSignal.aborted`）与 `TimeoutError` 精准区分「用户主动取消（绝不重试）」与「上游模型超时（走降级重试）」；Phase 1 流式消费统一走公共容错封装（起步断流自动切换备选模型，已输出足够正文后断流则保留内容并无缝进入非流式 Phase 2），避免把 Google 流式中途 503 伪装的 `Failed to parse stream` 直接变成整页报错。

## 5. Chroma 向量数据库规范
- 直接使用原生 `chromadb` v3 JS 客户端，不通过 LangChain Chroma 包装器。
- 创建集合时显式传入 `embeddingFunction: null` 与 `metadata: { 'hnsw:space': 'cosine' }`，由应用层手动计算向量后写入。
- 写入前必须清洗 `metadata`（仅保留 `string | number | boolean`），并分批写入（每批 20~50 条）。

## 6. 本机工具链约定（Windows + pnpm v12 + TypeScript 7）
- 包管理统一使用 `pnpm`；需要放行依赖构建脚本（如 `esbuild`）时，在 `pnpm-workspace.yaml` 中配置 `allowBuilds`，不使用已废弃的 `package.json` `pnpm` 字段。
- Node 端项目的 `tsconfig.json` 必须显式配置 `"types": ["node"]`。
- CLI / 脚本异常退出优先设置 `process.exitCode = 1`，避免在 Windows Node 24 下直接调用 `process.exit(1)` 触发 libuv 句柄退出断言。
- 修改 TypeScript 代码后，运行 `tsc --noEmit` 验证类型编译通过。
