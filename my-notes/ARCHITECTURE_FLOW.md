# 简历优化 Agent 项目 · 整体架构与数据流向图解

> **更爽的看图方式**：如果觉得 Markdown 里静态图不够大，直接用浏览器打开同目录下的 [architecture-flow.html](./architecture-flow.html)，支持**无极放大缩小、切换 3 张图、点击任意模块看核心函数和大白话解释**（完全离线，无需启动服务）。

---

## 图 1：全局静态模块地图（竖向版：从上往下看清分层与复用）

> **前端类比**：`packages/shared` 是全栈共享的 **数据图纸中心**；前后端都分成 **公共底座（写一次反复用）** 和 **业务插槽（点评 / 优化 / 未来生成）**。

```mermaid
graph TD
  subgraph 共享契约_packages_shared
    S_API["api.schema.ts / SSE 事件"]
    S_REV["review.schema.ts / 评分卡图纸"]
    S_OPT["optimize.schema.ts / Diff 图纸"]
  end

  subgraph 前端_React_5173
    FE_LAYOUT["AppLayout 路由导航 + 健康探活"]
    FE_REV["ReviewPage 点评页 + ScoreCard"]
    FE_OPT["OptimizePage 优化页 + Diff 卡片"]
    FE_BASE["前端公共底座：useWorkspaceStore + useSSE + useResumeUpload"]

    FE_LAYOUT --> FE_REV
    FE_LAYOUT --> FE_OPT
    FE_REV --> FE_BASE
    FE_OPT --> FE_BASE
  end

  subgraph 后端_Express_3001
    BE_ENTRY["index.ts 路由总入口"]
    BE_UP["/api/upload -> pdf-worker 子进程 / docx 解析"]
    BE_REV["/api/review -> review.agent + review.prompt"]
    BE_OPT["/api/optimize -> optimize.agent + optimize.prompt"]
    BE_BASE["后端公共底座：sse.middleware + vectorstore + llm.config 降级工厂"]

    BE_ENTRY --> BE_UP
    BE_ENTRY --> BE_REV
    BE_ENTRY --> BE_OPT
    BE_REV --> BE_BASE
    BE_OPT --> BE_BASE
  end

  subgraph 外部服务
    CHROMA["本地 Chroma :8000 / resume-kb-gemini"]
    GEMINI["Google Gemini API / 对话模型 + Embedding"]
  end

  S_REV -.->|类型同步| FE_REV
  S_OPT -.->|类型同步| FE_OPT
  S_API -.->|事件契约| BE_BASE
  FE_BASE -->|HTTP POST / Vite 代理| BE_ENTRY
  BE_BASE -->|余弦检索| CHROMA
  BE_BASE -->|流式与结构化推理| GEMINI
```

---

## 图 2：端到端动态时序图（5 列紧凑版：上传 → 跨页 → 流式优化）

```mermaid
sequenceDiagram
  participant UI as 前端页面与 Zustand
  participant Hook as useResumeUpload / useSSE
  participant Route as Express 路由与 SSE
  participant Agent as streamOptimizeAgent
  participant Ext as Chroma 与 Gemini

  Note over UI,Route: 阶段 A：上传解析并写入跨页 Store
  UI->>Hook: upload(file)
  Hook->>Route: POST /api/upload/resume
  Route->>Route: pdf-worker.cjs 提取纯文本并缓存
  Route-->>Hook: 返回 fileId 与 extractedText
  Hook->>UI: 存入 useWorkspaceStore

  Note over UI,Hook: 阶段 B：点评页点按钮跳 /optimize，直接读取 Store 里的 fileId 和 JD

  Note over UI,Ext: 阶段 C：发起优化与两阶段 SSE 推流
  UI->>Hook: useSSE.start(fileId, JD, model)
  Hook->>Route: POST /api/optimize/stream
  Route->>Route: safeParse 校验 + setupSSE 建连
  Route->>Agent: streamOptimizeAgent(resumeText, callbacks)

  Agent->>Ext: Embedding 向量化 + Chroma Top-5 检索
  Ext-->>Agent: 返回 5 条参考标杆与相似度
  Agent-->>Route: onRetrieved
  Route-->>Hook: SSE event retrieved -> 展示参考标杆

  Agent->>Ext: Phase 1 流式生成精修思路
  loop 逐块吐字
    Ext-->>Agent: chunk.content
    Agent-->>Route: extractChunkText -> onToken
    Route-->>Hook: SSE event token -> buffer 拼接渲染 Markdown
  end

  Agent-->>Route: onThinking 整理对比卡片
  Route-->>Hook: SSE event thinking -> 切 structuring 状态

  Agent->>Ext: Phase 2 喂入 Phase 1 全文 + Schema 约束
  Ext-->>Agent: 严格 JSON -> Schema.parse 二次校验
  Agent-->>Route: onStructured + onDone
  Route-->>Hook: SSE structured & done -> 渲染 Diff 卡片

  Note over UI,Ext: 取消分支：点停止或切页 -> AbortController -> res.on close -> 立刻中止推理
```

---

## 图 3：微观引擎图（Agent 内部的 5 道工程护栏）

```mermaid
graph TD
  START["入口：streamOptimizeAgent"] --> RAG["Step 1：Chroma 检索 Top-5"]
  RAG --> RAG_OK{"超时内命中?"}
  RAG_OK -->|是| P1_BUILD["拼装 Prompt：=== 分隔标杆 / JD / 简历"]
  RAG_OK -->|否| RAG_FB["护栏 1 降级：带 warning 走纯行业标准"]
  RAG_FB --> P1_BUILD

  P1_BUILD --> P1_CALL["Step 2 Phase 1：gemini-3.8-flash 流式调用"]
  P1_CALL --> P1_ERR{"遇 503 或 429?"}
  P1_ERR -->|是| P1_FB["护栏 2 自动降级：切 gemini-3.5-flash-lite"]
  P1_ERR -->|否| P1_LOOP["消费流式块 + 护栏 3 extractChunkText 防乱码"]
  P1_FB --> P1_LOOP

  P1_LOOP --> ABORT{"用户停止或切页?"}
  ABORT -->|是| STOP["立即 return 停止扣费"]
  ABORT -->|否| P2_BUILD["护栏 4：把 Phase 1 全文喂入 Phase 2"]

  P2_BUILD --> P2_CALL["Step 3 Phase 2：withStructuredOutput + Schema.parse"]
  P2_CALL --> GUARD5["护栏 5 防幻觉：禁编数字 + 缺项统一标占位符"]
  GUARD5 --> DONE["推送 structured 与 done 完成"]
```

---

## 附：对照这 3 张图，5 分钟读懂代码的 6 站路线

1. **看图纸**：[optimize.schema.ts](../packages/shared/src/schemas/optimize.schema.ts)
2. **看后端接线**：[optimize.routes.ts](../packages/backend/src/routes/optimize.routes.ts)
3. **看后端编排**：[optimize.agent.ts](../packages/backend/src/agents/optimize.agent.ts)
4. **看前端共享**：[useWorkspaceStore.ts](../packages/frontend/src/store/useWorkspaceStore.ts) 与 [AppLayout.tsx](../packages/frontend/src/components/AppLayout.tsx)
5. **看前端流式**：[useSSE.ts](../packages/frontend/src/hooks/useSSE.ts)
6. **看前端展示**：[OptimizeResultView.tsx](../packages/frontend/src/components/OptimizeResultView.tsx)
