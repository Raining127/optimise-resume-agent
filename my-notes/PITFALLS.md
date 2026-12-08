# 我的 Agent 开发踩坑本（PITFALLS）

> **使用规则**：每踩完一个真实 Bug，花 2 分钟按「现象 → 根因 → 解法」记 3~5 行，绝不长篇大论。遇到类似报错时先搜这里。

---

## 1. 调用 `gemini-2.5-flash` 报 404 Not Found
- **现象**：`[404 Not Found] This model models/gemini-2.5-flash is no longer available to new users`
- **根因**：厂商下线了面向新 API 用户的旧模型，模型名不可用。
- **解法**：读报错提示里推荐的新模型名（如 `gemini-3.8-flash` / `gemini-3.5-flash-lite`），更新 `.env` 中的 `GEMINI_MODEL`。
- **排障心法**：调 LLM 接口先看 HTTP 状态码——`404` 查模型名/URL，`401/403` 查 Key/权限，`429` 查限流，`503` 查服务端拥堵。

---

## 2. 流式请求干等几分钟无任何输出（疑似卡死）
- **现象**：调用 `llm.stream()` 后终端光标一直闪，几分钟无输出，也没有报错。
- **根因**：
  1. `gemini-3.8-flash` 当时服务端高负载返回 `503 Service Unavailable`；
  2. LangChain 默认 `maxRetries: 6`，在后台按指数退避静默重试几分钟，期间不向终端输出任何提示。
- **解法**：
  1. 显式设置 `maxRetries: 1` + 60 秒超时（`AbortSignal.timeout`），快速失败；
  2. 增加主/备模型自动降级机制：主模型用 `gemini-3.8-flash`，遇到 `503/429` 时自动切换到更稳的备选模型 `gemini-3.5-flash-lite` 重试（本地调试高峰期也可在 `.env` 临时把主模型改为 `gemini-3.5-flash-lite`）。

---

## 3. Gemini 结构化输出报 400（Schema 跨厂商不兼容）
- **现象**：`[400 Bad Request] Invalid JSON payload received. Unknown name "type" at '...suggestions.items.example': Proto field is not repeating, cannot start list.`
- **根因**：OpenAI Structured Outputs 要求可选字段写 `.nullable().optional()`（生成 JSON Schema `type: ["string", "null"]`），但 Gemini 底层的 `response_schema` 是 Protobuf OpenAPI 结构，`type` 只接受单个字符串，不支持数组写法。
- **解法**：面向 Gemini 的 Zod Schema 中，可选字段直接用 `.optional()`，不要叠加 `.nullable()`。

---

## 4. Gemini 3.x 思考模型流式输出时 `chunk.content` 可能是数组
- **现象**：只判断 `typeof chunk.content === 'string'` 时，遇到思考模型或工具调用块可能漏文字，直接拼接甚至会出现 `[object Object]`。
- **根因**：部分模型流式返回的 `chunk.content` 是内容块数组 `[{ type: 'thinking', ... }, { type: 'text', text: '...' }]`。
- **解法**：写一个统一的文本提取辅助函数，把字符串直接返回、把数组里 `type === 'text'` 的片段拼接起来，屏蔽不同模型的数据格式差异。

---

## 5. 不同 Embedding 模型的向量库不能混查
- **现象**：原目录 `chroma/` 已有 `resume-knowledge-base`（OpenAI `text-embedding-3-small` 向量），切换到 Gemini API 后无法直接拿 Gemini Embedding 去检索原集合。
- **根因**：不同厂商/版本的 Embedding 模型向量空间互不相通，就算维度一样，坐标语义也完全不同。
- **解法**：入库（Indexing）和查询（Query）必须使用**同一个 Embedding 模型**。本项目中通过读取原库保留的纯文本，用 `gemini-embedding-001` 重建新集合 `resume-kb-gemini`（不破坏原数据）。

---

## 6. Chroma 原生写入的 3 个硬约束
- **现象**：写入 Chroma 时容易报 `422 Unprocessable Entity` 或 `413 Payload Too Large`。
- **根因**：
  1. LangChain 的 Chroma 封装容易与新版 Chroma v2 API 断层；
  2. `metadata` 中包含 `null` / `undefined` / 对象会报 `422`；
  3. 一次性写入过多文档块会超请求体上限。
- **解法**：直接使用原生 `chromadb` 客户端 + `embeddingFunction: null`（手动算向量）+ 写入前清洗 `metadata`（只留 `string | number | boolean`）+ 分批写入（如每批 20~50 条）。

---

## 7. Windows pnpm v12 安装 `tsx` 报 `ERR_PNPM_IGNORED_BUILDS` & TypeScript 7 默认不加载 `@types/node`
- **现象**：安装 `tsx` 提示 `Ignored build scripts: esbuild`；升级到 TypeScript 7 后 `tsc --noEmit` 报 `Cannot find name 'process'`。
- **根因**：pnpm v12 默认拦截依赖 postinstall 脚本，配置迁移到了 `pnpm-workspace.yaml` 的 `allowBuilds`；TypeScript 7 默认不再隐式包含所有 `@types/*`。
- **解法**：在 `pnpm-workspace.yaml` 配置 `allowBuilds: { esbuild: true }`；在 `tsconfig.json` 显式添加 `"types": ["node"]`。

---

## 8. `tsx` 运行时调用 `pdf-parse@1.1.1` 报 `bad XRef entry`
- **现象**：同一个合法 PDF，原生 `node` 直接调用 `pdf-parse` 正常提取文本，但在 `tsx` 启动的 Express 后端里却报 `FormatError: bad XRef entry`。
- **根因**：`tsx` 的 CJS 转译钩子会匹配 `.js` 文件中的关键词并用 esbuild 重新处理，误伤了 `pdf-parse@1.1.1` 内置老旧 `pdf.js` 的字节流解析逻辑。
- **解法**：把 `pdf-parse` 放到独立的 `pdf-worker.cjs`，调用时删除 `NODE_OPTIONS`（去掉 tsx loader），通过纯净 `process.execPath` 子进程运行并加 15 秒超时保护。

---

## 9. Express POST 接口建 SSE 时监听 `req.on('close')` 导致连接立刻断开
- **现象**：按旧教程写 `req.on('close', () => res.end())`，在 Node 18+ / Express 5 下 POST 请求还没推几个字连接就被提前关闭。
- **根因**：POST 请求的 JSON body 读取完毕后，请求流 `req` 会立即触发 `close` 事件，这并不代表客户端断开了响应流。
- **解法**：改为监听 `res.on('close', () => { if (!res.writableEnded) abortController.abort(); })`，准确捕获浏览器提前关闭或点击「停止生成」，并同步取消后端 Gemini 推理。

---

## 10. pnpm v12 + TypeScript 7 下 `@types/express` 报 `Response` 缺少 `setHeader` / `status`
- **现象**：`packages/backend` 执行 `tsc --noEmit` 时，Express 的 `Response` 类型提示找不到 `setHeader`、`status`、`write`、`end` 等方法。
- **根因**：`@types/express` 依赖传递类型包 `@types/express-serve-static-core`，pnpm 严格依赖隔离下未提升到根 `node_modules/@types`，TypeScript 7 未能顺着 symlink 解析到子类型。
- **解法**：在 `pnpm-workspace.yaml` 中添加 `publicHoistPattern: ["*types*"]` 并重新 `pnpm install`，让 TypeScript 与 VS Code 都能稳定解析所有传递 `@types/*`。

---

## 11. 全栈新增必填字段后，Vite 热更新导致页面白屏（`Cannot read properties of undefined`）
- **现象**：在 `shared` 和前端新增 `item.changeType` 字段并映射到字典 `CHANGE_TYPE_STYLE[item.changeType].badge` 后，保存代码触发 Vite HMR，页面直接白屏报错 `Cannot read properties of undefined (reading 'badge')`。
- **根因**：
  1. Vite 热更新会保留组件内存里改代码前的旧 state 数据，旧数据里没有新加的 `changeType` 字段（为 `undefined`），字典取值失败；
  2. 若后端未重启加载最新 Schema，接口返回的依然是旧结构。
- **解法**：
  1. 前端字典映射渲染务必做**防御式判断**（如 `{changeTypeStyle && (<span ... />)}`），既兼容 HMR 旧状态，也防止线上灰度发布前后端短暂不同步时整页白屏；
  2. 修改共享 Schema 后同步重启后端并刷新页面重新发起请求。

---

## 12. 公开仓库保护：本地测试简历散落在 `data/` 根目录未命中 `data/uploads/` 忽略规则
- **现象**：`.gitignore` 原本只忽略了 `data/uploads/`，本地放入 `data/test-resume.pdf` 测试文件后在 `git status` 中暴露，若直接推送公开仓库会泄露隐私。
- **解法**：将 `.gitignore` 收紧为忽略整个 `data/` 目录，提交前习惯检查 `git status -s` 确认无个人 PDF 或 `.env` 混入。

---

## 13. 新接口报 `HTTP 404` 或后端改代码不生效（旧进程占端口 / 未开 watch）
- **现象**：前端右上角显示「后端在线」（`/api/health` 正常），但新加的 `/api/generate/stream` 返回 `404`；后续修改后端容错代码后日志和行为也一直没变化。
- **根因**：3001 端口被早先残留的旧后端进程占用；重启时又运行了不带 `watch` 的 `start`（`tsx src/index.ts`），导致改代码不热重载。
- **解法**：按端口查 PID、启动时间与父进程命令（`Get-NetTCPConnection -LocalPort 3001` + `Win32_Process`）清理旧进程，开发时统一在根目录运行 `pnpm dev`（`tsx watch` + Vite）。

---

## 14. Gemini 流式中途报 `[GoogleGenerativeAI Error]: Failed to parse stream`
- **现象**：Phase 1 流式输出到 ~280 字时频繁中断，抛出看似是解析错误的 `Failed to parse stream`。
- **根因**：绕过 SDK 原生 `fetch` 抓包 + 查 `@google/generative-ai@0.24.1` 源码发现——Google 高峰期流式中途 503 熔断时，会在 SSE 末尾塞一段**无 `data:` 前缀的裸 503 JSON**；SDK 的正则只认 `data:` 行，把真正的 `503 high demand` 误报成了 `Failed to parse stream`。
- **解法**：在 `llm.config.ts` 抽离 `consumePhase1Stream()` 分级恢复（`< 200` 字切备选模型重跑，`≥ 200` 字保留正文直通非流式 Phase 2 保住结构化产出），并把该错误加入 `index.ts` 的 `unhandledRejection` 白名单防后台游离流拖垮进程。

---

## 15. `AbortSignal.timeout()` 超时被字符串误判成“用户主动取消”
- **现象**：Phase 2 模型排队超时报 `The operation was aborted due to timeout`，没有触发 `runWithFallback` 切备选模型重试。
- **根因**：取消判定函数里写了 `msg.includes('The operation was aborted')`，把 `TimeoutError` 和用户主动取消 `AbortError` 混为一谈。
- **解法**：专门写 `isTimeoutError(err)` 识别 `TimeoutError` / `due to timeout`，并把客户端断开信号 `userSignal` 传入降级层——用户取消（`userSignal.aborted`）绝不重试，服务端超时则自动切备选模型重试并格式化为友好中文提示。

---

## 16. 逗号分隔标签输入框实时 `split/join` 导致敲逗号和空格被吞
- **现象**：受控 `<input value={arr.join(', ')} onChange={e => setArr(parseTagList(e.target.value))} />` 中，刚敲完逗号和空格就被立刻过滤并回写，无法流畅输入下一个词条。
- **解法**：封装独立组件 `SkillCommaInput`，聚焦期间由组件本地 `rawText` 保留用户原始键入内容（只向父级同步解析后的数组），失焦时再规范化回显为 `values.join(', ')`。
