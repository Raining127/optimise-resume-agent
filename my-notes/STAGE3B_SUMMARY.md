# 阶段 3-B 学习总结：简历生成闭环、流式容错实战与「5 抽屉」预判法

> **定位**：把阶段 3-B 落地的「简历生成全栈闭环 + 双语 A4 预览/微调/PDF 导出 + 上游流中断真实抓包排障 + 需求变更 5 抽屉推演法」浓缩成一份 5 分钟可复盘的知识卡片。

---

## 一、本阶段架构跃迁：打通「点评 ↔ 优化 ↔ 生成」完整闭环

阶段 3-B 同样 **零重写阶段 2 底座**，只插入了「简历生成」业务插槽，并顺手把公共流式容错层统一加固（点评/优化/生成三端同时受益）：

```text
【100% 复用并顺手加固公共底座】
  ├── RAG 检索：vectorstore.ts（Chroma 余弦检索 + 复合查询拼接 + 超时降级）
  ├── 模型与容错：llm.config.ts（新增 consumePhase1Stream 分级断流恢复 + 区分 TimeoutError 与用户取消）
  ├── SSE 流式通道：sse.middleware.ts + 前端 useSSE<Resume>
  └── 全局状态：useWorkspaceStore（扩展生成表单草稿持久化 + 一键送去点评/优化）

【阶段 3-B 新增业务插槽】
  ├── shared：resume.schema.ts（纯净成品契约）+ generate.schema.ts（.refine() 兼容应届生）
  ├── backend：generate.prompt.ts（zh/en 双语防幻觉）+ generate.agent.ts + generate.routes.ts
  └── frontend：GeneratePage + ResumePreview（A4 预览 ↔ 快捷微调 + 原生打印 PDF）+ resumeFormat.ts
```

---

## 二、阶段 3-B 四大核心收获（记住大白话思维模型即可）

### 1. AI 应用的「半路容错思维」：不止防 503，还要防“吐到一半死掉”
传统 REST 接口非黑即白（200 或 500），但 AI 流式长连接最常见的是 **HTTP 200 吐了半截突然断流**：
- **真实抓包发现**：Google 晚高峰流式中途 503 熔断时，往 SSE 末尾塞了一段无 `data:` 前缀的裸 503 JSON，被 `@google/generative-ai@0.24.1` 误报成 `Failed to parse stream`；
- **两层分级恢复**（`consumePhase1Stream`）：
  - 刚起步断流（`< 200` 字）→ 抛给 `runWithFallback` 切备选模型重试；
  - 吐出大半后断流（`≥ 200` 字）→ 留住已生成正文 + 温馨提示，无缝接力进非流式 Phase 2，保住核心结构化成果（评分卡 / A4 简历）；
- **精准区分“取消”与“超时”**：就像 `axios` 拦截器要分开 `ERR_CANCELED`（用户取消，绝不重试）和 `ECONNABORTED`（超时，走降级重试），绝不能因为 `The operation was aborted due to timeout` 里带 `aborted` 就一刀切。

### 2. 不猜玄学的「剥洋葱排障法」
面对 AI 应用诡异报错，按这 3 步最快逼近真相：
1. **旧接口通、新接口 404 / 改代码不生效** → 查端口进程 PID、启动时间与父进程命令（确认是否旧进程占端口或误用无 `watch` 的 `start`）；
2. **分不清是框架慢还是模型慢** → 写 20 行最小对照脚本，对比“短 Prompt vs 长 Prompt”；
3. **SDK 报错含糊不清** → 绕开 LangChain/SDK，直接用原生 `fetch` 打印原始 SSE 字节块 + 翻 `node_modules` 源码。

### 3. 前端交互的「反过度设计」判断力
- **轻量编辑**：选「A4 预览 ↔ 受控表单快捷微调」双态切换，放弃极易出现光标乱跳的 `contentEditable`；
- **导出 PDF**：选浏览器原生 `@media print`（配合 `@page` 和 `break-inside: avoid`），零第三方库、矢量文字可选中、能过企业 ATS，完胜 `html2canvas` 截图；打印前检测 `[待补充: ...]` 弹窗防误打；
- **受控逗号输入**：封装 `SkillCommaInput`，聚焦期间保留原始输入串、失焦再规范化回显，解决实时 `split/join` 吞逗号/空格的经典痛点。

### 4. 「5 抽屉 + 4 问法」：不再靠背文件名预判改动清单
遇到任何全栈需求变更，把整个项目折叠成 5 个抽屉按顺序过 4 问：
- **① 数据图纸**（`packages/shared/schemas/`）：数据字段变了吗？
- **② AI 规则**（`packages/backend/prompts/`）：需要告诉大模型或改变输出内容吗？
- **③ 后端管道**（`packages/backend/agents/` & `routes/`）：新开接口或改执行步骤了吗？（仅加字段时**不动**！）
- **④ 全局记忆**（`packages/frontend/store/`）：切页不想丢、需要跨页共享吗？
- **⑤ 页面与工具**（`packages/frontend/pages/` & `components/` & `utils/`）：需要填表单、展示、编辑或导出吗？

---

## 三、全栈改动链路实战复盘：`certifications`（证书 / 荣誉）

- **改动范围**：① `resume.schema.ts` & `generate.schema.ts` → ② `generate.prompt.ts`（中英文双语防造假）→ ④ `useWorkspaceStore.ts`（草稿持久化）→ ⑤ `GeneratePage.tsx`、`ResumePreview.tsx`、`resumeFormat.ts`；
- **零改动验证**：③ `generate.agent.ts` 和 `generate.routes.ts` 一行未改自动贯通；
- **防御式编程内化**：渲染与导出统一使用 `(resume.certifications ?? []).map(trim).filter(Boolean)`，彻底防住旧缓存字段缺失白屏与脏空格；快捷微调直接复用 `<SkillCommaInput />`。

---

## 四、4 道面试 / 复盘快问快答

1. **AI 流式输出中途报错 `Failed to parse stream` 是怎么定位和兜底的？**
   - 答：绕开 SDK 用原生 `fetch` 抓 SSE 原始流并核对 `@google/generative-ai` 源码，发现是 Google 流式中途 503 塞了无 `data:` 前缀的裸 JSON 被 SDK 误报。我们在公共层做了分级恢复：起步断流自动切换备选模型重跑，中后段断流则保留已有文本并无缝进入非流式 Phase 2 保住结构化产出，同时拦截后台游离流异常防进程崩溃。
2. **为什么导出简历 PDF 选原生 `@media print` 而不是 `html2canvas + jsPDF`？**
   - 答：`html2canvas` 导出来是位图截图，文字模糊且无法被企业 ATS 系统解析提取；原生 `@media print` 零依赖、中文字体高清矢量、文本可直接复制选中，再配合 `print:hidden` 隐藏交互区、`break-inside: avoid` 防跨页断裂以及打印前未填占位符拦截，体验更像成熟产品。
3. **为什么同样包含 `aborted` 字样，客户端断开和模型超时必须分开处理？**
   - 答：客户端切页/点停止触发的是用户主动取消（`userSignal.aborted === true`），必须立刻停掉推理省 Token 且绝不重试；而 `AbortSignal.timeout()` 抛出的 `TimeoutError`（`The operation was aborted due to timeout`）属于服务端响应超时，应当触发 `runWithFallback` 切备选模型兜底重试。
4. **如果现在要在所有 AI 页面加一个跨页同步的“是否开启 RAG 检索”开关，你要改哪几层？**
   - 答：改 ①（3 个请求 Schema 加 `enableRag` 默认 `true`）、③（路由透传、Agent Step 1 判断关闭时跳过检索返回空数组）、④（Zustand Store 跨页共享开关状态）、⑤（页面开关控件与提交）；**不动 ② Prompt**，因为 Prompt 模板本来就内置了 `references` 为空时的兜底分支。

---

## 五、下阶段衔接（阶段 4：知识库管理页面 `Knowledge`）

> **准备开工时的推荐节奏（三步陪练）**：  
> 先用「5 抽屉 + 4 问法」预判知识库列表、在线预览（PDF/DOCX）与批量上传入库需要动哪些抽屉与接口契约，确认对齐后再按 `shared → backend → frontend` 推进。
