# 简历优化 Agent 系统

基于 RAG（检索增强生成）的全栈简历优化平台。将已有简历库向量化后，结合大模型实现简历点评、优化和生成三大功能，所有 LLM 输出均为流式（SSE）。

---

## 功能概览

| 功能 | 说明 |
|------|------|
| **简历点评** | 上传简历，返回 0-100 分多维度评分、优缺点分析及改进建议 |
| **简历优化** | 逐段对比原文，给出带优先级的具体修改意见与 ATS 关键词 |
| **简历生成** | 填写个人信息 + 目标岗位，自动参考知识库模板生成结构化简历 |
| **知识库管理** | 上传/浏览/预览简历文件，直接从知识库选取简历进行点评或优化 |

---

## 快速开始

### 1. 前置依赖

- **Node.js** ≥ 20
- **pnpm** ≥ 9（`npm i -g pnpm`）
- **Python** ≥ 3.9（用于运行 Chroma）

### 2. 安装依赖

```bash
cd d:/work/resume
pnpm install
```

### 3. 启动向量数据库（Chroma）

```bash
# 安装（只需一次）
pip install chromadb

# 启动（保持窗口不关闭）
chroma run --path d:/work/resume/data/chroma
```

默认监听 `http://localhost:8000`。

### 4. 配置环境变量

编辑 `packages/backend/.env`：

```env
OPENAI_API_KEY=你的API密钥
EMBEDDING_API_KEY=Embedding专用密钥（text-embedding-3-small）
OPENAI_BASE_URL=https://api.linkapi.ai/    # 第三方兼容接口，留空则走官方
CHROMA_URL=http://localhost:8000
DEFAULT_MODEL=gpt54
PORT=3001
UPLOAD_DIR=D:/work/resume/data/uploads
KNOWLEDGE_DIR=D:/work/resume/data/knowledge-base
SESSION_TTL=1800
```

### 5. 构建知识库（首次运行）

将简历 PDF/DOC/DOCX 文件放入 `data/knowledge-base/`，然后运行向量化：

```bash
pnpm ingest
```

输出示例：

```
已加载 52 个文件
已切分 2395 个文档块
  写入 50 / 2395 块
  ...
✅ 知识库构建完成！共索引 2395 个文档块
```

### 6. 启动应用

```bash
pnpm dev
```

- 前端：http://localhost:5173
- 后端：http://localhost:3001

---

## 目录结构

```
d:\work\resume\
├── packages/
│   ├── shared/            # 前后端共享 Zod Schema 和 TypeScript 类型
│   ├── backend/           # Express + LangGraph 后端
│   └── frontend/          # React + Vite 前端
├── data/
│   ├── knowledge-base/    # 简历原始文件（PDF/DOC/DOCX）
│   ├── uploads/           # 用户上传的临时文件
│   └── chroma/            # Chroma 向量数据持久化
├── scripts/               # 工具脚本（如文件重命名）
└── doc/                   # 本项目文档
```

---

## 文档索引

| 文档 | 内容 |
|------|------|
| [API.md](./API.md) | 完整接口文档（请求/响应/SSE 事件格式） |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | 技术架构、数据流、模块说明 |
| [USAGE.md](./USAGE.md) | 环境安装、启动步骤、功能使用说明 |
| [PITFALLS.md](./PITFALLS.md) | 开发过程中踩过的坑（15 条） |
| [STREAMING.md](./STREAMING.md) | 流式输出实现原理（SSE + LangChain 两阶段策略） |
| [PARSING.md](./PARSING.md) | PDF/DOCX 解析流程与文本预处理策略（模块一） |
| [EXTRACTION.md](./EXTRACTION.md) | AI 关键信息提取方案与字段说明（模块二） |
| [SCORING.md](./SCORING.md) | 简历评分维度与岗位匹配逻辑（模块三） |
| [CACHING.md](./CACHING.md) | 缓存方案设计（Redis，加分项，模块四） |
| [DEPLOYMENT.md](./DEPLOYMENT.md) | 生产环境部署、Caddy 配置、故障排查（模块五） |

---

## 常用命令

```bash
pnpm dev           # 同时启动前端和后端（开发模式）
pnpm build         # 构建所有包
pnpm ingest        # 重建向量知识库
```
