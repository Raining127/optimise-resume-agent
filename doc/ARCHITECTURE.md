# 技术架构文档

---

## 整体架构

```
┌─────────────────────────────────────────────────────────┐
│                    浏览器 (React SPA)                    │
│   ReviewPage  OptimizePage  GeneratePage  KnowledgePage  │
│         useSSE Hook          useResumeUpload Hook         │
└──────────────────────┬──────────────────────────────────┘
                       │  HTTP / SSE (proxied by Vite)
                       ▼
┌─────────────────────────────────────────────────────────┐
│                  Express 后端 (port 3001)                │
│                                                          │
│  /api/upload   /api/review   /api/optimize  /api/generate│
│  /api/knowledge                                          │
│                                                          │
│  ┌──────────┐  ┌──────────────────────────────────────┐ │
│  │  multer  │  │     LangGraph Agents (StateGraph)     │ │
│  │ 文件上传  │  │  reviewAgent  optimizeAgent          │ │
│  └──────────┘  │  generateAgent                        │ │
│                └─────────────┬────────────────────────┘ │
│  ┌──────────┐                │                          │
│  │ SSE 中间件│ ◄─────────────┘ token/structured/done    │
│  └──────────┘                                           │
│                                                          │
│  ┌──────────────────────────────────────────────────┐   │
│  │               RAG 层                              │   │
│  │  vectorstore.ts (chromadb JS client)              │   │
│  │  ┌───────────┐   ┌──────────────────────────┐    │   │
│  │  │ ingestor  │   │  searchResumes(query, k)  │    │   │
│  │  │  pnpm     │   │  addDocuments(docs)        │    │   │
│  │  │  ingest   │   └──────────────────────────┘    │   │
│  │  └─────┬─────┘                                   │   │
│  │        │ embedDocuments (text-embedding-3-small)  │   │
│  └────────┼────────────────────────────────────────┘   │
└───────────┼────────────────────────────────────────────┘
            │  HTTP  (:8000)
            ▼
┌──────────────────────┐      ┌──────────────────────────┐
│  Chroma Vector DB     │      │  linkapi.ai (OpenAI 兼容) │
│  (本地 Python 进程)   │      │  gpt-5.4 / gpt-5.4-mini  │
│  余弦相似度检索        │      │  gpt-5.2 / gpt-5.3-codex │
│  集合: resume-kb      │      │  text-embedding-3-small   │
└──────────────────────┘      └──────────────────────────┘
```

---

## Monorepo 结构

项目采用 **pnpm workspaces** 管理三个包，TypeScript 贯穿全栈。

```
packages/
├── shared/          # 共享层（类型 + Schema）
│   └── src/schemas/
│       ├── resume.schema.ts    # 简历结构
│       ├── review.schema.ts    # 点评结果
│       ├── optimize.schema.ts  # 优化结果
│       ├── generate.schema.ts  # 生成请求
│       └── api.schema.ts       # 通用请求/响应
│
├── backend/         # 服务端
│   └── src/
│       ├── index.ts            # Express 入口
│       ├── config/             # env.ts, llm.config.ts
│       ├── routes/             # 路由层
│       ├── agents/             # LangGraph Agent
│       ├── rag/                # vectorstore, ingestor, splitter
│       ├── parsers/            # pdf.parser, docx.parser
│       ├── prompts/            # Prompt 模板
│       ├── utils/              # file.utils
│       └── middleware/         # SSE, multer, error
│
└── frontend/        # 客户端
    └── src/
        ├── pages/              # 四个功能页面
        ├── components/         # FileUpload, StreamOutput
        ├── hooks/              # useSSE, useResumeUpload
        ├── store/              # Zustand stores
        └── api/                # axios 封装
```

---

## 核心模块详解

### 1. 共享 Zod Schema（packages/shared）

前后端共享同一份 Schema 定义，实现：
- 后端请求参数校验（`schema.safeParse(req.body)`）
- 前端类型推导（`z.infer<typeof Schema>`）
- LLM 结构化输出约束（`llm.withStructuredOutput(schema)`）

```
shared/src/schemas/
├── resume.schema.ts     → ResumeSchema（最终简历结构）
├── review.schema.ts     → ReviewResultSchema（点评结果）
├── optimize.schema.ts   → OptimizeResultSchema（优化建议）
├── generate.schema.ts   → GenerateRequestSchema（生成请求）
└── api.schema.ts        → 请求/响应通用 Schema，ModelSchema
```

---

### 2. LangGraph Agent（packages/backend/src/agents）

每个功能对应一个独立 Agent，内部用 `StateGraph` 定义节点和边的有向图。

#### Review Agent（点评）

```
         ┌─────────────┐
         │ retrieveNode│  searchResumes(query, k=5)
         └──────┬──────┘
                │ 注入 5 条相似简历作为 context
                ▼
         ┌─────────────┐
         │  reviewNode │  LLM + withStructuredOutput(ReviewResultSchema)
         └──────┬──────┘
                │ onToken / onStructured / onDone
                ▼
            SSE 输出
```

#### Optimize Agent（优化）

```
    searchResumes(resumeText, k=5)
           │
           ▼
    构造优化 Prompt（含参考简历 + JD）
           │
     Phase 1: streaming narrative
           │
     Phase 2: withStructuredOutput(OptimizeResultSchema)
           │
        SSE 输出
```

#### Generate Agent（生成）

```
    searchResumes(`${targetRole} ${skills}`, k=5)
           │
           ▼
    构造生成 Prompt（用户信息 + JD + 参考模板）
           │
     Phase 1: streaming explanation
           │
     Phase 2: withStructuredOutput(ResumeSchema)
           │
        SSE 输出
```

---

### 3. RAG 层（packages/backend/src/rag）

#### 知识库构建（离线，`pnpm ingest`）

```
data/knowledge-base/*.pdf|doc|docx
        │
        ▼  parseResumeFile()
   提取纯文本（pdf-parse / mammoth）
        │
        ▼  RecursiveCharacterTextSplitter
   切分为 800 字符块，重叠 100 字符
   分隔符优先级: \n\n > \n > 。 > ；
        │
        ▼  OpenAIEmbeddings(text-embedding-3-small)
   生成 1536 维向量（batch size: 50）
        │
        ▼  chromadb.Collection.add()
   存入 Chroma，集合名: resume-knowledge-base
   距离度量: cosine（余弦相似度）
```

#### 查询检索（在线）

```typescript
async function searchResumes(query: string, k = 5): Promise<Document[]>
```

1. 对 query 生成 embedding
2. `col.query({ queryEmbeddings: [vector], nResults: min(k, count) })`
3. 返回最相似的 k 个文档块（含 metadata）

#### 关键设计决策

- **绕过 LangChain Chroma 包装**：直接使用 `chromadb` JS client，避免 Chroma v2 API 的 422 兼容性问题
- **手动生成向量**：先调 `embedDocuments()` 获取向量，再传给 `col.add()`，不依赖服务端 embedding function
- **metadata 净化**：`sanitizeMetadata()` 过滤 `null/undefined` 和复杂对象，Chroma 只接受 `string | number | boolean`
- **分批写入**：每批 50 个文档，防止请求体过大（413 错误）

---

### 4. SSE 中间件（packages/backend/src/middleware/sse.middleware.ts）

```typescript
interface SSESender {
  sendToken(content: string): void
  sendStructured(result: unknown): void
  sendDone(sessionId: string): void
  sendError(message: string): void
}
```

每个事件按 SSE 规范格式化：

```
event: {type}\n
data: {JSON.stringify(payload)}\n\n
```

连接断开检测：`res.on('close', callback)` 防止客户端提前关闭后继续写入。

---

### 5. 多模型工厂（packages/backend/src/config/llm.config.ts）

```typescript
export function createLLM(model: ModelName, streaming = true): BaseChatModel
```

所有模型通过同一个 OpenAI 兼容接口（linkapi.ai）访问，URL 构建逻辑：

```typescript
baseURL = OPENAI_BASE_URL
  .replace(/\/v1\/?$/, '')  // 去掉末尾的 /v1
  .replace(/\/$/, '')        // 去掉末尾的 /
  + '/v1'                    // 统一追加 /v1
```

这样无论 `.env` 中 URL 是否带 `/v1` 后缀都能正确拼接，避免出现 `/v1/v1/` 双重路径。

---

### 6. 文件解析层（packages/backend/src/parsers）

| 文件 | 解析库 | 说明 |
|------|--------|------|
| `pdf.parser.ts` | pdf-parse v1.1.1 | 使用 `require()` 加载（非 import），v2 API 不兼容 |
| `docx.parser.ts` | mammoth v1.8.0 | `.extractRawText()` 提取纯文本；`.convertToHtml()` 用于预览 |

`parseResumeFile(filePath)` 根据扩展名自动分发。

---

### 7. 前端状态与数据流

#### useSSE Hook

```typescript
const { text, isStreaming, error, start, reset } = useSSE<T>({
  url: '/api/review/stream',
  onStructured: (result: T) => void,
  onError: (msg: string) => void,
})
```

内部使用 `fetch` + `ReadableStream`，逐行解析 `event:` / `data:` 并分发。

#### useResumeUpload Hook

```typescript
const { upload, uploading, result } = useResumeUpload()
// result: { fileId, filename, size, extractedText }
```

POST `multipart/form-data` 到 `/api/upload/resume`。

#### Zustand Store

轻量全局状态（当前 session、选中模型等），无 Redux 样板代码。

---

## 数据流汇总

### 上传 + 点评完整流程

```
用户选择文件
    │
    ▼ POST /api/upload/resume
multer 保存文件 → pdf-parse/mammoth 提取文本
    │ 返回 { fileId, extractedText }
    ▼ POST /api/review/stream { fileId, model, jobDescription }
readUploadedFile(fileId) → 获取文本
    │
    ▼ reviewAgent(resumeText)
    ├── searchResumes(text, 5) → Chroma 检索相似简历
    ├── [streaming] LLM 生成点评叙述 → SSE token events
    └── withStructuredOutput(ReviewResultSchema) → SSE structured event
    │
    ▼ 前端 useSSE
text 字符串实时累积 → StreamOutput 组件渲染
structured 结果 → ScoreCard + 建议列表渲染
```

### 知识库直接点评流程

```
KnowledgePage 点击"点评"
    │
    ▼ GET /api/knowledge/read/:filename
服务器解析文件 → 返回 { text }
    │
    ▼ navigate('/review', { state: { resumeText, filename } })
ReviewPage useLocation() → 读取 state
    │
    ▼ POST /api/review/stream { resumeText }
（跳过上传步骤，直接进入 Agent 流程）
```

---

## 环境变量

| 变量 | 必填 | 默认值 | 说明 |
|------|------|--------|------|
| `OPENAI_API_KEY` | ✅ | — | LLM 调用密钥 |
| `EMBEDDING_API_KEY` | ✅ | — | Embedding 专用密钥 |
| `OPENAI_BASE_URL` | ❌ | 官方地址 | 第三方兼容接口地址 |
| `CHROMA_URL` | ❌ | `http://localhost:8000` | Chroma 服务地址 |
| `DEFAULT_MODEL` | ❌ | `gpt54` | 默认 LLM 模型 |
| `PORT` | ❌ | `3001` | 后端端口 |
| `UPLOAD_DIR` | ❌ | `./data/uploads` | 上传文件目录（建议用绝对路径） |
| `KNOWLEDGE_DIR` | ❌ | `./data/knowledge-base` | 知识库目录（建议用绝对路径） |
| `SESSION_TTL` | ❌ | `1800` | 会话超时（秒） |

> **注意**：不要在 `.env` 中设置 `ANTHROPIC_API_KEY`，否则 `@langchain/anthropic` 包会自动尝试调用 Claude API，导致 "Invalid signature in thinking block" 错误。

---

## 依赖版本说明

| 包 | 版本约束 | 原因 |
|----|---------|------|
| `pdf-parse` | `^1.1.1`（非 v2） | v2 改为 class API，`parse()` 方法签名不兼容 |
| `chromadb` | `^1.9.4`（JS client） | 直接操作 Chroma v2 Python 服务，不使用 LangChain 包装 |
| `langchain` / `@langchain/*` | `^1.x` | v1 为当前稳定大版本，与 LangGraph v1 匹配 |
