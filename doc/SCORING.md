# 简历评分与岗位匹配

---

## 概述

模块三负责对简历进行多维度评分，并将简历与目标岗位需求进行匹配度分析。系统采用 **RAG + LLM 两阶段策略**：先用向量检索找到相似优质简历作为评分参照，再用大模型进行深度语义分析，最终输出结构化的评分结果。

---

## 评分维度

| 维度 | 字段 | 说明 | 满分 |
|------|------|------|------|
| 完整性 | `completeness` | 各模块是否齐全（联系方式/教育/经历/技能等） | 100 |
| 清晰度 | `clarity` | 表达是否清晰、逻辑是否分明 | 100 |
| 影响力 | `impact` | 成就是否量化、是否突出个人价值 | 100 |
| ATS 兼容性 | `atsCompatibility` | 关键词密度、格式是否利于系统解析 | 100 |
| **综合评分** | `overallScore` | 四维度加权综合 | 100 |

---

## 完整评分结果结构（ReviewResult）

```typescript
// packages/shared/src/schemas/review.schema.ts
export const ReviewResultSchema = z.object({
  overallScore: z.number().min(0).max(100),   // 综合分
  sections: z.object({
    completeness:     z.number().min(0).max(100),
    clarity:          z.number().min(0).max(100),
    impact:           z.number().min(0).max(100),
    atsCompatibility: z.number().min(0).max(100),
  }),
  strengths:           z.array(z.string()),   // 3-5 个核心优势
  weaknesses:          z.array(z.string()),   // 3-5 个主要不足
  suggestions: z.array(z.object({
    priority: z.enum(['high', 'medium', 'low']),
    section:    z.string(),   // 建议所属模块
    suggestion: z.string(),   // 具体建议内容
    example:    z.string().nullable().optional(),  // 修改示例
  })),
  comparativeInsights: z.string(),  // 与参考简历的对比洞察
  summary:             z.string(),  // 整体总结（1-2句）
});
```

---

## 岗位匹配流程

### 无 JD（通用评分模式）

```
简历文本
    │
    ▼
searchResumes(resumeText, k=5)
  — 用简历全文作为查询向量
  — 从知识库找 5 份余弦相似度最高的参考简历
    │
    ▼
构造 Prompt（简历 + 5份参考简历片段）
    │
    ▼
Phase 1: llm.stream() → 自然语言点评（流式输出给用户）
    │
    ▼
Phase 2: llm.withStructuredOutput(ReviewResultSchema)
  → 输出标准化评分 JSON
```

### 有 JD（岗位匹配模式）

在无 JD 流程基础上，Prompt 中注入岗位描述：

```
## 目标岗位描述
{jobDescription}
```

LLM 会额外分析：
- 简历关键词与 JD 关键词的覆盖率
- 工作经历与岗位要求的相关性
- 缺失的核心技能或经验
- ATS 关键词补充建议（针对该 JD）

---

## RAG 增强评分原理

单纯依赖 LLM 评分有局限：模型无法得知"同类岗位优秀简历的标准是什么"。RAG 机制解决了这个问题：

```
用户简历
    │  text-embedding-3-small 向量化
    ▼
查询向量 ──► Chroma 余弦相似度检索 ──► 5份相似简历片段
                                              │
                                              ▼
                                    注入 Prompt 作为"参考标杆"
                                              │
                                              ▼
                                LLM 以参考简历为基准进行对比评分
```

效果：LLM 能说出"与知识库中同岗位简历相比，你的项目影响力表达偏弱"这类有参照的具体评语，而不是泛泛而谈。

---

## 关键词提取与匹配评分

系统在 ATS 兼容性评分中隐式完成关键词分析：

1. **从 JD 提取关键词**：LLM 在 Prompt 中分析 JD 的核心技能要求（如"React、TypeScript、CI/CD"）
2. **简历关键词扫描**：对比简历中出现的技术词汇
3. **计算覆盖率**：作为 `atsCompatibility` 分数的核心依据
4. **ATS 关键词建议**：在优化阶段的 `atsKeywords` 字段中，列出建议补充的高频词

---

## API 接口

### POST /api/review/stream

完整接口说明见 [API.md](./API.md#简历点评)，核心参数：

```json
{
  "fileId": "上传后获得的 fileId（与 resumeText 二选一）",
  "resumeText": "简历纯文本（与 fileId 二选一）",
  "model": "gpt54",
  "jobDescription": "可选，目标岗位 JD 文本"
}
```

响应为 SSE 流，事件序列：

```
event: retrieved   ← RAG 检索完成，前端显示"已找到 N 份参考简历"
event: token       ← 自然语言点评逐字输出（Phase 1）
event: structured  ← 完整评分 JSON（Phase 2）
event: done        ← 流结束
```

---

## 评分示例

```json
{
  "overallScore": 78,
  "sections": {
    "completeness": 90,
    "clarity": 80,
    "impact": 65,
    "atsCompatibility": 75
  },
  "strengths": [
    "技术栈覆盖全面，React/Node.js/Docker 均有实际项目经验",
    "教育背景优秀，GPA 3.9/4.0",
    "有完整的实习经历，不是纯校园背景"
  ],
  "weaknesses": [
    "工作经历缺乏量化数据，多为'参与'、'负责'等模糊动词",
    "项目描述偏长且结构松散，HR 扫描困难",
    "缺少个人 Summary/Profile 模块"
  ],
  "suggestions": [
    {
      "priority": "high",
      "section": "工作经历",
      "suggestion": "将'负责前端开发'改为具体成果，如'独立开发商品列表模块，日均 PV 2万+'",
      "example": "主导商品详情页重构，首屏加载时间从 3.2s 降至 1.1s"
    }
  ],
  "comparativeInsights": "与知识库中同为应届前端的简历相比，技术广度相近，但缺少可量化的项目成果，影响力维度明显偏低",
  "summary": "简历基础扎实，主要问题是经历描述不够有力，建议重点优化项目和工作经历部分的量化表达"
}
```
