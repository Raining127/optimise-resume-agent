# 我的 Agent Code Review 自查清单（CHECKLIST）

> **使用规则**：每次自己或 AI 写完一段 Agent / RAG / 流式代码后，花 30 秒对照勾选。靠清单记住细节，不靠脑子硬背。

---

## 一、LLM 调用与稳定性
- [ ] 是否为所有外部 LLM 请求设置了超时（如 `AbortSignal.timeout`）？
- [ ] 是否限制了框架默认重试次数（如 `maxRetries: 1`），避免 `503/429` 静默卡死？
- [ ] 是否有备选模型降级（Fallback）或清晰的错误提示？
- [ ] 评审/提取类任务是否将 `temperature` 设在了较低值（如 `0.1 ~ 0.3`）以保证输出稳定？
- [ ] API Key 是否全部通过 `.env` 注入，且 `.env` 已加入 `.gitignore`？

## 二、Prompt 与结构化输出（Structured Output）
- [ ] 是否用显式分隔符（如 `=== 待点评简历 ===`）将系统指令与用户输入隔离？
- [ ] Zod Schema 中每个关键字段是否都写了 `.describe(...)` 明确语义和范围？
- [ ] Schema 可选字段写法是否符合当前模型厂商要求（OpenAI 用 `.nullable().optional()`；Gemini 只用 `.optional()`）？
- [ ] 两阶段输出时，Phase 2 是否参考了 Phase 1 的文本结果以保持评分与评语一致？

## 三、流式输出（Streaming & SSE）
- [ ] 消费流式 `chunk.content` 时，是否同时兼容 `string` 和内容块数组（如思考块/工具块），避免 `[object Object]`？
- [ ] 后端 SSE 响应头是否设置了 `Content-Type: text/event-stream`、`Cache-Control: no-cache`、`X-Accel-Buffering: no` 并调用 `flushHeaders()`？
- [ ] 前端用 `fetch + ReadableStream` 解析 SSE 时，是否正确处理了“跨 chunk 断行”缓冲区（`buffer`）和客户端取消（`AbortController`）？

## 四、RAG 与向量数据库（Chroma）
- [ ] 离线建库与在线检索是否使用了**完全相同的 Embedding 模型**？
- [ ] 写入向量库前，是否做了文本分块、分批写入（避免 413/限流）以及 `metadata` 清洗（只留 `string | number | boolean`）？
- [ ] 在线检索前，是否对超长查询文本做了合理截断，避免超出 Embedding token 上限？
- [ ] 开发调试阶段，是否打印了检索命中的文档片段、来源与相似度分数，确认检索质量？
- [ ] 外部向量库探活和检索是否设置了超时与降级兜底，防止服务未启动时拖死主流程？

## 五、Monorepo 全栈与契约设计
- [ ] 新功能是否先通过「定边界与契约 4 问」敲定 `packages/shared` 中的 Zod Schema，再动后端和前端？
- [ ] 数组类字段（如 `missingKeywords`、`strengths`）是否优先设为必填数组并约定“无数据时返回空数组”，减少前端判空心智？
- [ ] Express POST 的 SSE 断连是否监听 `res.on('close')` + `!res.writableEnded`（而非 `req.on('close')`）并联动 `AbortController`？
- [ ] 前端渲染 LLM 返回的关键词/列表前，是否做了轻量去重、去空白清洗和空状态兜底？
- [ ] 改动 TypeScript 代码后，是否运行 `pnpm typecheck`（`tsc --noEmit`）确认三个包全部零报错？
