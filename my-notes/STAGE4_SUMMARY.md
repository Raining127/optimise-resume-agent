# 阶段 4 学习总结：RAG 向量知识库管理与面试向掌握指南

> **定位**：把阶段 4 落地的「RAG 在线入库流水线（Indexing）+ Chroma 管理闭环 + 在线检索调试台」按 **AI Agent / RAG 应用开发面试标准** 浓缩成一份 5 分钟可复盘的知识卡片。

---

## 一、全栈数据主线（只记 1 条“简历的一生”5 站闭环）

```text
【第 1 站 · 接入】前端批量拖拽（最多 10 份）→ POST /api/knowledge/upload（multer 限 10MB + 修复中文名）
       ↓
【第 2 站 · 加工】PDF 纯净 Node 子进程 / DOCX mammoth 提纯文本 → 段落优先切块（800 字）+ 留 120 字重叠尾巴
       ↓
【第 3 站 · 入库】gemini-embedding-001 分批算向量 → 先算后删同名旧块 → 清洗 metadata 分批写 Chroma → finally 删临时文件
       ↓
【第 4 站 · 管理】分页扫描按 filename 聚合列表 / where 查分块详情 / 一键送点评优化 / kbVersion 门铃刷新顶栏计数
       ↓
【第 5 站 · 验证】在线 RAG 检索调试台 → 同源 Embedding → 余弦距离转相似度(1-distance) → 直观区分“搜不准”还是“答不好”
```

> **架构取舍**：阶段 4 **零改动 `prompts/` 与 `agents/`，也未强套 SSE / LangGraph**——它属于 RAG 的「数据入库与运维链路（Indexing & Management）」，不调用对话大模型，用标准 REST JSON 最简洁稳定。

---

## 二、面试官真正会考的 5 个核心考点

1. **完整入库流水线**：`上传校验 → 解析提取（PDF/DOCX）→ 段落+重叠切块 → 同源 Embedding 向量化 → Chroma 分批写入`。
2. **切块策略权衡（`chunkSize=800, chunkOverlap=120`）**：
   - 不切块会导致整份简历语义稀释；按字数硬切会拦腰截断句子；
   - 采用「自然段 `\n\n` → 单行 `\n` → 滑窗」三级降级，并保留 120 字重叠上下文防止跨块丢关键信息。
3. **向量库的数据模型思维（Chunk 表 vs Document 表）**：
   - Chroma 只有扁平的文本块记录（类似明细表），没有独立文档表；
   - 列表页通过 `limit=500` 分页扫描 + `Map` 按 `filename` 聚合统计（块数、总字数、自然数字排序）；详情与删除通过 `where: { filename }` 反查并按 `chunkIndex` 还原顺序；
   - 写入严格遵守 Chroma 规范：原生客户端 + `embeddingFunction: null` + `metadata` 清洗（仅留 `string | number | boolean`）+ 每批 25 条分批写入。
4. **生产级容错与一致性设计（最拉分）**：
   - **先算后删（原子覆盖更新）**：同名上传时，先调 Gemini 把所有新向量算完，确认成功后再删旧块写新块——避免中途超时/限流把老数据删丢；
   - **批量逐文件容错 + `finally` 清理**：`try / catch / finally` 放在 `for` 循环内部，单份损坏 PDF（如纯图片扫描件）只记录自身失败明细，不连累其余文件；无论成败都在 `finally` 删除磁盘临时文件，保证 **以 Chroma 为唯一事实来源**（杜绝磁盘与向量库双写不一致）；
   - **超时降级**：Chroma 探活与检索均有超时保护，未启动时优雅降级不拖死主服务。
5. **前后端联动与安全细节**：
   - **跨组件轻量门铃模式**：Zustand 新增 `kbVersion` 计数器，上传/删除后自增，顶栏 `AppLayout` 的 `useEffect` 监听到变化自动重拉 `/api/health` 同步「RAG 就绪 (N 条)」；
   - **一键业务打通**：预览知识库样本时直接复用 `sendResumeToWorkspace()` 把全文送入 `/review` 或 `/optimize`；
   - **URL 参数成对防护**：前端 `encodeURIComponent(filename)` + 后端 `normalizeSafeFilename` 拦截 `/`、`\`、`..` 防路径穿越。

---

## 三、红 / 黄 / 绿三档掌握刻度（绝不死背错东西）

| 档位 | 内容 | 达标标准 |
| :--- | :--- | :--- |
| 🔴 **核心必会**<br>（面试张口就来） | 上面 5 个考点的**大白话原理、为什么这样选、异常怎么兜底** | 合上电脑 2 分钟讲清 5 站主线，接住“写一半失败怎么办”等连环追问 |
| 🟡 **定位会改**<br>（不用背，找得到） | 契约 [knowledge.schema.ts](../packages/shared/src/schemas/knowledge.schema.ts)、路由 [knowledge.routes.ts](../packages/backend/src/routes/knowledge.routes.ts)、向量库 [vectorstore.ts](../packages/backend/src/rag/vectorstore.ts)、联动 [useWorkspaceStore.ts](../packages/frontend/src/store/useWorkspaceStore.ts) | 改切块大小或 `topK` 上限时，1 分钟内找到对应文件改完并通过 `pnpm typecheck` |
| 🟢 **放心当黑盒**<br>（绝对不用背） | Chroma SDK 具体方法拼写、60 行字符串滑窗切分循环、[KnowledgePage.tsx](../packages/frontend/src/pages/KnowledgePage.tsx) 里的 Tailwind JSX 样式 | 知道用途即可，实际写代码现查或由 AI 补全 |

---

## 四、4 道面试高频追问快问快答

1. **用户重复上传同名简历怎么防止向量库脏数据？如果覆盖到一半 Embedding 接口超时了怎么办？**
   - 答：按 `filename` 做幂等覆盖更新，且严格遵守**先算后删**——先把新简历全部分块的 Embedding 向量算完拿到手，确认成功后再删除同名旧块并分批写入新块；若算向量中途失败直接报错退出，老数据毫发无损。
2. **一次批量上传 10 份简历，第 3 份是纯图片扫描件提取不到文字，你的系统怎么表现？**
   - 答：后端循环内对每个文件独立 `try / catch`，第 3 份会因有效文本不足 20 字被记为 `status: 'error'` 并返回原因，其余 9 份照常入库；所有临时文件都在 `finally` 中清理，前端展示逐文件成功/覆盖/失败明细。
3. **为什么选择以 Chroma 为唯一事实来源、入库后清理磁盘原文件？**
   - 答：避免“磁盘文件删了但向量还在”或“向量删了磁盘残留垃圾”的双写不一致问题，同时兼容历史上原本就没有原始 PDF 的存量集合，预览直接读 Chroma 分块即可。
4. **线上如果用户反馈点评或问答不准，怎么快速排查是 RAG 没搜对还是大模型答得差？**
   - 答：后端每次检索打印命中文件名和余弦相似度（`1 - distance`），前端还内置了**在线 RAG 检索调试台**——直接输入岗位/技能词看 Top-K 命中片段和相似度进度条，一眼把检索质量与生成质量拆开定位。

---

## 五、30 分钟消化实操法（面试前/学完本阶段必做）

1. **10 分钟浏览器体感**：启动 Chroma 与 `pnpm dev`，打开 `/knowledge` 完整点一遍「看分块 → 跑在线检索 → 上传入库看顶栏数字跳动 → 同名再传看覆盖 → 删除还原」，同时观察后端终端日志。
2. **10 分钟口述自测**：合上笔记，对着上面 4 道高频追问用大白话讲一遍，哪里卡壳只回看那一段。
3. **10 分钟微创复健**：挑一个 3~5 行小改动亲手改完并跑通 `pnpm typecheck`（例如调整 `knowledge.schema.ts` 中的 `topK` 上限，或给入库记录扩展一个可选字段）。

---

## 六、下阶段衔接（阶段 5：真正的 Agent 核心能力）

> 既然 `DX-RAG` 已覆盖深度 RAG 检索与离线评测，本项目的下一阶段将集中补齐 **真正的 Agent 招牌能力**：
> - **Tool Calling（大模型自主调用工具）**
> - **LangGraph 非线性编排（如：生成/优化 → 自动质检核查 → 不合格打回重写的 Reflection 自检循环）**
> - **最小 MCP Tool 封装与接入**
