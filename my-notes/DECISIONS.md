# 我的 Agent 架构决策卡（DECISIONS / ADR）

> **使用规则**：每完成一个核心模块，记录「为什么选 A 不选 B」。面试复盘、技术方案评审前翻看这里。

---

## ADR-01：简历点评为什么采用「两阶段输出（流式文本 + 结构化 JSON）」？
- **背景**：前端既希望用户 1~2 秒内就能看到内容（减少 15~30 秒白屏焦虑），又需要严格的评分 JSON 来渲染评分卡和优先级建议列表。
- **决策**：
  - **Phase 1**：`llm.stream()` 逐字输出自然语言点评，让用户先读起来；
  - **Phase 2**：`llm.withStructuredOutput(Schema)` 生成严格校验的 JSON 评分卡；
  - **关键联动**：把 Phase 1 生成的文字摘要喂给 Phase 2，避免“文字夸得很好、评分卡却只给 55 分”的自相矛盾。
- **为什么不单阶段？**：只流式拿不到稳定 JSON；只输出结构化 JSON 在未闭合前无法解析，用户只能干等。

---

## ADR-02：为什么用 RAG 检索同类简历，而不是直接把简历丢给大模型评？
- **背景**：纯大模型点评容易“泛泛而谈”，缺乏行业/同岗位真实标杆。
- **决策**：先用 Embedding 把用户简历转成向量，在 Chroma 知识库中用**余弦相似度**检索 Top-5 相似简历片段，拼接到 Prompt 的 `=== 参考简历标杆 ===` 区域，再让模型做对比点评。
- **工程铁律**：
  - 建库和检索必须使用**同一个 Embedding 模型**；
  - 检索阶段必须打印命中的参考来源与相似度（`1 - cosine_distance`），区分效果问题是出在“检索没找准”还是“模型生成差”。

---

## ADR-03：为什么模型调用层要拆出「统一创建入口 + 自动降级（Fallback）」？
- **背景**：大模型 API 偶发 `503` 高负载或 `429` 限流是常态；而且同一个功能的不同阶段，对模型的要求不同（比如 Phase 1 要流式输出，Phase 2 要非流式完整 JSON）。
- **决策**：
  - **统一创建模型入口**（类似前端封装的 `axios.create()`）：把 API Key、温度参数、重试次数等公共配置收口到一处，业务代码只需要传入“要不要流式”和“用哪个模型”，避免到处复制粘贴配置；
  - **自动降级包装层**（类似前端接口拦截器做失败重试）：标准主备顺序为**主模型 `gemini-3.8-flash`（质量优先）→ 降级模型 `gemini-3.5-flash-lite`（遇 `503/429` 自动切换保可用）**，并统一限制重试次数和超时；
  - **通过 `.env` 灵活切换**：主/备模型均由环境变量控制，本地高频调试或主模型持续拥堵时，可临时在 `.env` 里把主模型切为 `gemini-3.5-flash-lite` 提速，无需改代码。

---

## ADR-04：为什么前后端共享 Zod Schema 而不是手写 TypeScript interface？
- **背景**：TS `interface` 在编译后会擦除，无法在运行时校验用户请求或约束大模型输出。
- **决策**：用一份 Zod Schema 同时完成 3 件事：
  1. 转成 JSON Schema 发给 LLM 强制约束输出结构（`.describe()` 直接指导模型填写）；
  2. 运行时校验输入输出数据合法性；
  3. 通过 `z.infer<typeof Schema>` 自动推导 TS 类型给前后端复用。

---

## ADR-05：为什么前后端流式通信选 SSE，而不是 WebSocket？
- **背景**：大模型输出属于典型的**服务端单向推送**，浏览器只需展示流式文本与最终结构化结果。
- **决策**：使用基于普通 HTTP 的 **SSE（Server-Sent Events）**，搭配前端 `fetch + ReadableStream` 支持 `POST` 传参；无需 WebSocket 的握手、心跳和断线重连复杂度。
- **部署注意**：反向代理（Nginx / Caddy）必须关闭缓冲（`X-Accel-Buffering: no` / `flush_interval -1`）并调大读写超时。

---

## ADR-06：为什么全栈项目采用 pnpm Monorepo + `packages/shared`？
- **背景**：AI 全栈项目里有三个地方高度耦合同一份数据结构——后端入参校验、大模型结构化输出约束、前端页面渲染类型。分仓库维护时，改一个字段名（如新增 `missingKeywords`）需要在多处同步改写，极易漏改。
- **决策**：使用 pnpm Workspaces 管理 `packages/shared`、`packages/backend`、`packages/frontend`，通过 `"@resume-agent/shared": "workspace:*"` 像本地软链接一样共享同一份 Zod Schema。
- **收益**：改一处 Schema，后端入参校验、Gemini 输出字段说明和前端 TS 自动补全**同时生效**，实现“改字段零侵入贯穿全栈”。

---

## ADR-07：为什么用独立纯净 Node 子进程隔离 `pdf-parse` 解析？
- **背景**：本地开发用 `tsx` 直接运行 TypeScript，而 `tsx` 的 CJS 模块转译钩子会误改 `pdf-parse@1.1.1` 内置老旧 `pdf.js`，导致原生 Node 可正常解析的合法 PDF 在 `tsx` 下报 `bad XRef entry`。
- **决策**：参考前端把重任务放进 Web Worker 的思路，将 PDF 解析抽到独立文件 `pdf-worker.cjs`，由后端清理 `NODE_OPTIONS` 后用纯净原生 Node 子进程执行，并设置 15 秒超时上限。
- **收益**：彻底隔离 `tsx` 加载器冲突，同时防止异常/畸形 PDF 卡死或拖垮 Express 主进程。

---

## ADR-08：为什么 Chroma 探活与 RAG 检索必须加超时和降级？
- **背景**：本地 Chroma 是独立外部进程；如果未启动或端口无响应，无超时保护的查询会直接拖死 `/api/health` 和主点评接口。
- **决策**：
  - `/api/health` 探活限时 2.5 秒，快速回报右上角“后端在线 / Chroma 未连接”状态；
  - 在线 RAG 检索每步套用超时保护，连接失败时自动附带 `warning` 降级为“纯模型点评”，不阻断核心主流程。

---

## ADR-09：为什么阶段 3-A 简历优化暂不引入 LangGraph `StateGraph`？
- **背景**：原架构文档中提及用 LangGraph 编排各 Agent，但目前「简历点评」与「简历优化」的执行链路都是固定的笔直线型流水线（`RAG → Phase 1 流式 → Phase 2 结构化`）。
- **决策**：继续沿用轻量原生 TypeScript 异步函数编排，不为了套框架强行引入 `StateGraph`。
- **理由**：原生函数接 SSE 流式回调最直白、零额外抽象层、排错极快；LangGraph 真正发挥价值的场景是**条件分支路由、质检打回重写循环（Reflection）或人工审批暂停**，等业务出现这类非线性需求时再按需引入（避免过度设计）。

---

## ADR-10：多页应用如何共享简历上下文并防止切页浪费 Token？
- **背景**：扩展出 `/review` 与 `/optimize` 多个页面后，存在两个典型体验与成本问题：① 用户点评完想去优化还要重新上传文件；② 用户在 AI 流式输出到一半时点击顶栏切页，后端若不知情会继续跑完整个推理白烧 Token。
- **决策**：
  - 引入 `react-router-dom` 抽离顶层 `AppLayout`（统一导航与单次 `/api/health` 探活）；
  - 引入 `zustand` 编写轻量 `useWorkspaceStore` 共享 `uploadResult` / `pastedText` / `jobDescription` / `model`，并使用选择器写法避免无关重渲染；
  - 在通用 `useSSE` Hook 的 `useEffect` 卸载清理函数中主动调用 `abortRef.current?.abort()`，联动 Express `res.on('close')` 立即中止后端推理。

---

## ADR-11：简历优化如何用「契约 + Prompt + UI」三层联防大模型幻觉？
- **背景**：不同于“只打分”的点评场景，简历优化要产出可直接复用的改写文案，大模型极易“好心办坏事”——凭空编造业绩数字（如“提速 60%”）或把 RAG 参考简历的经历张冠李戴。
- **决策**：三层协同兜底：
  1. **Schema 契约层**（`optimize.schema.ts`）：在 `.describe()` 明确缺失模块统一填 `"[当前简历缺失此项]"`、缺失量化数据用 `"[待补充: 例如 XX%]"`，并新增必填枚举 `changeType` 标注改写意图；
  2. **Prompt 层**（`optimize.prompt.ts`）：严禁捏造原文与虚假数字，明确参考简历只能借鉴结构不能照搬经历；
  3. **前端 UI 层**（`OptimizeResultView.tsx`）：正则识别 `[待补充:...]` 渲染成醒目的黄色提醒块，并对新增字段做防御式渲染（`changeTypeStyle && (...)`）防旧数据白屏。

---

## ADR-12：简历生成为什么采用「预览/微调双态 + 原生 `@media print` 导出」，而非 `contentEditable` + `html2canvas`？
- **背景**：生成出的 A4 简历往往包含 `[待补充: ...]` 占位符，需要允许用户微调数字后再导出可投递的 PDF / Markdown。
- **决策**：
  1. **微调交互**：使用「A4 预览态 ↔ 受控表单快捷微调态」切换（标准 `<input>/<textarea>` + `SkillCommaInput` 防逗号被吞），不做原地 `contentEditable`；
  2. **PDF 导出**：使用浏览器原生 `@media print` + `@page { size: A4 }` + `break-inside: avoid`（打印前若检测到未填占位符则弹窗提醒），不引入 `html2canvas + jsPDF`。
- **理由**：
  - React 受控渲染与 `contentEditable` 混用极易产生光标跳动和 DOM 脏节点；
  - `html2canvas` 生成的是位图截图，字体易模糊且无法被企业 ATS 简历解析系统读取文字；原生打印导出的是高清矢量可选中文字 PDF，零额外打包体积。

---

## ADR-13：两阶段流式推理如何用「断流分级恢复 + 区分取消与超时」应对上游波动？
- **背景**：生产/高峰期调用 Gemini API 时，除了直接返回 `503/429`，还会出现流式吐字到一半被上游截断（`Failed to parse stream`）以及单次结构化推理超时挂起。
- **决策**：在公共层 `llm.config.ts` 收口两项容错机制，点评/优化/生成三个 Agent 共享：
  1. **流式中途断流分级恢复（`consumePhase1Stream`）**：刚起步断流（`< 200` 字）抛给 `runWithFallback` 切备选模型重跑；已吐出大半正文（`≥ 200` 字）则保留已有内容并追加提示，直接接力进入非流式 Phase 2 保住结构化产出；
  2. **严格区分用户主动取消与模型超时**：通过 `userSignal?.aborted` 与 `isTimeoutError()` 分流——用户取消绝不重试，服务端 `TimeoutError` 走降级重试，并统一由 `formatLLMErrorMessage()` 转成清晰中文诊断提示。
