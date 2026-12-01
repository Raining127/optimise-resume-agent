# 开发踩坑记录

按踩坑顺序记录，每条包含现象、原因和解决方案。

---

## 1. LangChain 包版本找不到

**现象**
```
ERR_PNPM_NO_MATCHING_VERSION @langchain/openai@^0.3.18: No matching version found
```

**原因**

LangChain 在 2024 年底发布了 v1.x 大版本，0.x 的包已从 npm 下架或不再维护，版本号对应关系变了。

**解决**

所有 `@langchain/*` 包统一升到 `^1.x`：
```json
"langchain": "^1.3.4",
"@langchain/core": "^1.1.41",
"@langchain/openai": "^1.4.4",
"@langchain/langgraph": "^1.2.9"
```

---

## 2. pdf-parse v2 破坏性更新

**现象**
```
TypeError: pdfParse is not a function
```

**原因**

`pdf-parse` v2 把导出方式从函数改成了类，`import pdfParse from 'pdf-parse'` 拿到的不再是可调用的函数。

**解决**

锁定 v1.1.1，并用 `require()` 代替 `import`：
```json
"pdf-parse": "^1.1.1"
```
```typescript
const pdfParse = require('pdf-parse'); // 不能用 import
const data = await pdfParse(buffer);
```

---

## 3. API 地址出现双重 /v1

**现象**
```
POST https://api.linkapi.ai/v1/v1/embeddings  404
```

**原因**

`.env` 里 `OPENAI_BASE_URL=https://api.linkapi.ai/` 已含路径，LangChain 的 `OpenAIEmbeddings` 又自动在末尾追加 `/v1`，导致路径重复。

**解决**

写入前先剥掉末尾的 `/v1`：
```typescript
baseURL: env.OPENAI_BASE_URL
  .replace(/\/v1\/?$/, '')
  .replace(/\/$/, '')
  + '/v1'
```

---

## 4. Docker 无法安装（权限问题）

**现象**
```
C:\ProgramData\DockerDesktop must be owned by elevated account
```

**原因**

公司电脑账户权限不足，无法完成 Docker Desktop 的安装。

**解决**

放弃 Docker，改用 Python 直接安装 Chroma：
```powershell
pip install chromadb
chroma run --path d:\work\resume\data\chroma
```

---

## 5. LangChain Chroma 包装器与 Python 服务版本不兼容

**现象**
```
422 Unprocessable Entity
```

**原因**

LangChain 的 `@langchain/community` 里封装的 `Chroma` 类使用 v1 REST API（`/api/v1/`），而新版 Python chromadb 服务已迁移到 v2 REST API（`/api/v2/`）。

**解决**

完全绕过 LangChain 的 Chroma 封装，直接使用 `chromadb` JS 原生客户端操作集合：
```typescript
import { ChromaClient } from 'chromadb';
const client = new ChromaClient({ host: 'localhost', port: 8000 });
```

---

## 6. Chroma 传入 embeddingFunction 报 422

**现象**

`getOrCreateCollection` 传入 `embeddingFunction` 后报 422。

**原因**

自己传 `embeddingFunction` 时，Chroma 服务端会同时尝试用它处理传入的 `documents`，与我们自己生成向量再传入的做法冲突。

**解决**

不传 `embeddingFunction`，完全手动生成向量后直接调用 `col.add({ embeddings: vectors, ... })`：
```typescript
collection = await client.getOrCreateCollection({
  name: 'resume-knowledge-base',
  metadata: { 'hnsw:space': 'cosine' },
  embeddingFunction: null,
});
```

---

## 7. Chroma metadata 字段类型导致 422

**现象**

`col.add()` 报 422，排查发现是 metadata 字段里有 `undefined`、`null` 或嵌套对象。

**原因**

Chroma 的 metadata 只接受 `string | number | boolean` 三种类型，其他类型（包括 `null`、`undefined`、数组、对象）一律报错。

**解决**

写入前过滤：
```typescript
function sanitizeMetadata(meta: Record<string, unknown>) {
  const result: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (v === null || v === undefined) continue;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      result[k] = v;
    } else {
      result[k] = String(v);
    }
  }
  return result;
}
```

---

## 8. Embedding 模型无权限

**现象**
```
503 No available channel for model text-embedding-3-small
```

**原因**

主 API Key（`OPENAI_API_KEY`）没有 `text-embedding-3-small` 的调用权限，该模型需要单独的授权 Key。

**解决**

在 `.env` 新增独立的 Embedding Key：
```env
EMBEDDING_API_KEY=sk-xxx   # 专用于 text-embedding-3-small
```
代码里优先使用该 Key：
```typescript
apiKey: env.EMBEDDING_API_KEY ?? env.OPENAI_API_KEY
```

---

## 9. 批量写入 Chroma 请求体过大

**现象**
```
413 Payload Too Large
```

**原因**

2000+ 个文档块一次性全部发给 Chroma，请求体超过服务端限制。

**解决**

分批写入，每批 50 个：
```typescript
const BATCH_SIZE = 50;
for (let i = 0; i < docs.length; i += BATCH_SIZE) {
  const batch = docs.slice(i, i + BATCH_SIZE);
  // ...
}
```

---

## 10. 知识库路径解析错误

**现象**

`pnpm ingest` 运行成功，但实际文件写入了 `packages/backend/data/knowledge-base/` 而不是项目根目录的 `data/knowledge-base/`。

**原因**

`.env` 里使用了相对路径 `KNOWLEDGE_DIR=./data/knowledge-base`，`path.resolve()` 相对于 Node 进程的工作目录（即 `packages/backend/`）解析。

**解决**

`.env` 里改为绝对路径：
```env
KNOWLEDGE_DIR=D:/work/resume/data/knowledge-base
UPLOAD_DIR=D:/work/resume/data/uploads
```

---

## 11. ANTHROPIC_API_KEY 触发 thinking block 报错

**现象**
```
API Error: 400 Invalid signature in thinking block
```

**原因**

`.env` 里存在 `ANTHROPIC_API_KEY`，`@langchain/anthropic` 包检测到后自动尝试走 Claude API，而第三方中转接口（linkapi.ai）不支持 Claude 的 thinking block 格式，导致响应签名校验失败。

**解决**

注释掉 `.env` 里的 Anthropic 相关变量（当前不使用 Claude 模型）：
```env
# ANTHROPIC_API_KEY=...
# ANTHROPIC_BASE_URL=...
```

---

## 12. chromadb JS 客户端与 Python 服务版本断层

**现象**
```
The v1 API is deprecated. Please use /v2 apis
ChromaConnectionError: Failed to connect to chromadb
```

**原因**

`pip install chromadb` 升级到 1.x 后，Python 服务只提供 v2 REST API，而当时项目用的 JS 客户端 `chromadb@1.9.4` 仍请求 v1 端点。

**解决**

将 JS 客户端升级至对应 v2 API 的 `chromadb@3.4.3`，并更新构造函数（`path` 参数在 v3 中已弃用）：
```typescript
// 旧
new ChromaClient({ path: 'http://localhost:8000' })

// 新
new ChromaClient({ host: 'localhost', port: 8000 })
```

---

## 13. OpenAI Structured Outputs 不支持 .optional()

**现象**
```
Zod field uses .optional() without .nullable() which is not supported by the API
```

**原因**

OpenAI Structured Outputs（`withStructuredOutput()`）要求所有字段必须在 `required` 列表中，不允许字段缺失。Zod 的 `.optional()` 会让字段从 `required` 中移除，触发报错。

**解决**

LLM 输出 Schema 中所有 `.optional()` 改为 `.nullable().optional()`：
```typescript
// 旧
example: z.string().optional()

// 新（字段必须存在，值可以是 null）
example: z.string().nullable().optional()
```

---

## 14. PowerShell 不认识 CMD 的 rmdir 参数

**现象**
```powershell
rmdir /s /q d:\work\resume\data\chroma
# Remove-Item: 找不到接受实际参数"/q"的位置形式参数
```

**原因**

`rmdir /s /q` 是 CMD 语法，PowerShell 的 `rmdir` 是 `Remove-Item` 的别名，参数格式不同。

**解决**

```powershell
Remove-Item -Recurse -Force d:\work\resume\data\chroma
```

---

## 15. 升级依赖后 IDE 仍显示旧版类型错误

**现象**

`pnpm install` 明确安装了新版包，`tsc` 编译无报错，但 VS Code 里仍显示基于旧版类型的红色波浪线。

**原因**

VS Code 的 TypeScript 语言服务器有类型缓存，不会在 `node_modules` 变更后自动刷新。

**解决**

`Ctrl+Shift+P` → 输入 `TypeScript: Restart TS Server` → 回车。
