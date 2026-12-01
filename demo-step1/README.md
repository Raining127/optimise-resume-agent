# Step 1 学习 Demo：从 0 到 1 跑通简历优化 Agent 核心链路

这个最小项目用来帮你用最少的代码（3 个单文件脚本）亲手跑通整个「简历优化 Agent 系统」最核心的底层技术：

1. **流式输出（Streaming）**：大模型逐字输出，减少等待焦虑
2. **结构化输出（Structured Output + Zod）**：让大模型严格按 Schema 返回评分 JSON
3. **RAG 检索增强（Chroma + Gemini Embedding）**：从 484 份简历知识库中检索相似案例，作为评分标杆

---

## 准备步骤（仅需 2 分钟）

### 1. 填入你的 Gemini API Key

打开当前目录的 `.env` 文件，把 `GEMINI_API_KEY` 替换成你在 [Google AI Studio](https://aistudio.google.com/apikey) 创建的密钥：

```env
GEMINI_API_KEY=AIzaSy...你的密钥
```

### 2. 第 1 课：无 RAG 的两阶段流式简历点评

```powershell
cd F:\MyLearning\HY\code\demo-step1
pnpm step1
```

**观察重点**：
- 先看 Phase 1 的打字机流式输出（对应 `doc/STREAMING.md`）；
- 再看 Phase 2 输出的 JSON，是否完全符合 `src/config.ts` 中定义的 `ReviewResultSchema`；
- 留意一下此时的 `comparativeInsights`（没有参考简历时，模型只能泛泛对比）。

也可以传你自己的纯文本简历进去：`pnpm step1 你的简历.txt`

---

### 3. 第 2 课：启动 Chroma 并重建 Gemini 向量集合

新开一个 PowerShell 窗口，启动你目录里现成的向量数据库（保持窗口运行）：

```powershell
chroma run --path F:\MyLearning\HY\code\chroma
```

回到原来的窗口运行第 2 课：

```powershell
cd F:\MyLearning\HY\code\demo-step1
pnpm step2
```

**为什么需要这一步？**
原集合 `resume-knowledge-base` 是用 OpenAI `text-embedding-3-small` 算的向量，不同模型的向量空间不互通。脚本会从原库安全读取前 60 条简历文本（不会修改原库），用 Gemini Embedding 写入新集合 `resume-kb-gemini`。

> 想重建全部 2,395 条，可运行 `pnpm step2 -- --all`（需注意免费额度速率限制）。

---

### 4. 第 3 课：RAG 增强版简历点评（对比效果！）

```powershell
pnpm step3
```

**观察重点**：
- 终端会先打印 **RAG 检索到的 5 条最相似简历片段及相似度**；
- 对比 `pnpm step1` 和 `pnpm step3` 的点评内容与 `comparativeInsights`，直观感受 RAG 带来的“有标杆对比”的提升！
