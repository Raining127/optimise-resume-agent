# 阶段 2 学习总结：全栈 Monorepo 与简历点评最小闭环

> **定位**：把阶段 2 搭起来的代码、吃透的原理、踩过的坑和亲手完成的实战，浓缩成一份 5 分钟可复盘的知识卡片（面试/转岗复盘可直接翻看）。

---

## 一、全栈数据流全景图

```text
浏览器 (React + Vite :5173)
  │  1. POST /api/upload/resume (FormData，经 Vite proxy 转发至 :3001)
  ▼
Express 后端 (:3001)
  ├── multer 存盘（限 10MB + 修复中文名乱码）
  ├── pdf-worker.cjs（纯净 Node 子进程）/ mammoth 提取纯文本
  └── 写入内存 Map 缓存并返回 { fileId, extractedText }
  │
  │  2. POST /api/review/stream { fileId, model, jobDescription }
  ▼
Review Agent（review.agent.ts）
  ├── Step 1 [RAG]：gemini-embedding-001 向量化 → Chroma (resume-kb-gemini) Top-5 检索
  │     └── 推送 SSE event: retrieved（展示命中的参考标杆与余弦相似度）
  ├── Step 2 [Phase 1]：llm.stream() 逐字推送自然语言点评（503/429 自动降级）
  │     └── 推送 SSE event: token（前端 useSSE 累积 text 实时渲染 Markdown）
  └── Step 3 [Phase 2]：把 Phase 1 点评要点也喂给模型 → withStructuredOutput(ReviewResultSchema)
        └── 推送 SSE event: structured → event: done（前端 ScoreCard 渲染多维评分卡）
```

---

## 二、阶段 2 四大核心收获（用前端视角记住）

### 1. 工程架构：pnpm Monorepo + 分层复用
- **`packages/shared`（唯一事实来源）**：通过 `"@resume-agent/shared": "workspace:*"` 像本地软链接一样被前后端直接引用，改一份 Zod Schema，后端入参校验、Gemini 输出约束、前端 TS 提示**三处同步生效**。
- **后端分层思路（类比前端 Vue/React 分层）**：
  - `routes/`（路由入口）只管接线，不写业务逻辑；
  - `agents/`（业务大脑）只管编排 RAG 和 LLM，不碰 Express 的 `req`/`res`，靠回调解耦；
  - `prompts/`（话术模板）独立存放，方便反复调优；
  - `config/`、`middleware/`、`parsers/`、`rag/` 是公共基础设施，后续做「优化 / 生成」100% 直接复用。

### 2. AI Agent 与 RAG 核心模式
- **两阶段输出（Phase 1 流式 + Phase 2 结构化）**：兼顾“1~2 秒见字”的交互体验与“严格 JSON 渲染评分卡”的数据可靠性，并把 Phase 1 正文传给 Phase 2 防止“文分打架”。
- **模型工厂 + 自动降级**：把模型创建收口到一处（类似 `axios.create()`），限制 `maxRetries: 1` + `AbortSignal.timeout`，遇到 `503/429` 自动从主模型 `gemini-3.8-flash` 切换至备选模型 `gemini-3.5-flash-lite`。
- **RAG 可观测性与降级**：打印命中的文件名和相似度（`1 - distance`）方便定位问题；给 Chroma 加超时保护，未启动时优雅降级为纯模型点评而不崩溃。

### 3. 前后端 SSE 流式通信
- **后端推**：设响应头（`Content-Type: text/event-stream`、`X-Accel-Buffering: no`）+ `res.flushHeaders()`，按 `event:\ndata:\n\n` 格式 `res.write()`；用 **`res.on('close')` + `!res.writableEnded`** 联动 `AbortController` 实现客户端点击「停止生成」立即省 token。
- **前端接**：不用只支持 GET 的 `EventSource`，改用 `fetch` + `response.body.getReader()` + `TextDecoder`；用 **`buffer` 保留最后一条可能不完整的半行**，彻底防 JSON 截断报错。

### 4. TypeScript 实战语法（从纯 JS 过渡的关键 3 招）
1. **`z.infer<typeof Schema>`**：把运行时 Zod 校验规则自动翻译成 TS 类型，告别手写重复 `interface`。
2. **泛型 `<T>`（类型占位符）**：
   - `runWithFallback<T>`：传入返回 `string` 的任务，结果自动是 `string`；传入返回 `ReviewResult` 的任务，结果自动是 `ReviewResult`。
   - `useSSE<TStructured>`：点评页用 `useSSE<ReviewResult>`，优化页可直接复用写成 `useSSE<OptimizeResult>`。
3. **数组契约小技巧**：在亲手新增 `missingKeywords` 实战中，将其定义为必填 `z.array(z.string())`（无缺失返回 `[]`）并在前端用 `Set` 去重清洗，比 `.optional()` 更省判空代码且天然避开 Gemini `.nullable()` 报错。

---

## 三、定边界与契约的「4 问万能模板」（阶段 3 直接套用）

以后每做一个新功能前，先花 2 分钟回答这 4 问再动手：
1. **功能边界**：这一版只做什么、坚决不做什么？
2. **数据契约（从 UI 反推）**：页面要画哪些区块 → 翻译成 `packages/shared` 里的 Zod Schema 字段。
3. **接口边界**：哪些已有接口/组件直接复用，最少需要新建哪几个文件？
4. **容错边界**：大模型最容易在哪幻觉或报错（如编造原文、空值、超时、Gemini 禁 `.nullable()`）？提前写进 Prompt 和护栏。

---

## 四、5 道面试 / 复盘快问快答（合上代码试着用大白话讲一遍）

1. **为什么前后端流式输出选 SSE + `fetch` 而不是 `EventSource` 或 WebSocket？**
   - 答：LLM 生成是服务端单向推送，用不到 WebSocket 的双向复杂度；浏览器自带的 `EventSource` 只支持 GET，无法在 POST body 里传几千字简历和长 JD，所以用 `fetch + ReadableStream`。
2. **前端读 SSE 流时为什么必须维护一个 `buffer` 变量？**
   - 答：网络按字节块分片到达，一次 `reader.read()` 可能只收到半行 JSON；把按 `\n` 切分后的最后一行留在 `buffer` 里等下个 chunk 拼完整再 `JSON.parse`，才不会解析崩溃。
3. **为什么点评要做两阶段（先流式文字再结构化 JSON），而且要把 Phase 1 结果喂给 Phase 2？**
   - 答：单做流式拿不到稳定 JSON 渲染评分卡，单做结构化要干等 20 秒白屏；把 Phase 1 点评摘要传给 Phase 2，可避免“文字评价高、评分卡打低分”的自相矛盾。
4. **共享一份 Zod Schema 在 Monorepo 里到底带来了什么好处？**
   - 答：一份定义同时完成三件事——后端请求校验（`safeParse`）、LLM 结构化输出约束（`withStructuredOutput` + `.describe()`）、前端类型自动推导（`z.infer`），新增字段零重复定义。
5. **你们在阶段 2 遇到过哪些印象深刻的真实工程坑？**
   - 答：① Express POST SSE 监听 `req.on('close')` 会提前断开，应改为 `res.on('close')` + `!res.writableEnded`；② `tsx` 转译钩子破坏 `pdf-parse@1.1.1` 内置 `pdf.js`，改用纯净 Node 子进程隔离并加超时；③ Gemini Structured Output 不支持 `.nullable()` 叠加，可选字段只能写 `.optional()`。
