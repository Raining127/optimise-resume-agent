# 关键信息提取

---

## 概述

模块二负责从简历纯文本中提取结构化的关键字段，包括基本信息、求职意向和背景信息。系统使用 GPT 大模型完成提取，通过 Zod Schema 约束输出结构，确保字段完整性和类型安全。

---

## 提取字段清单

| 类别 | 字段 | 是否必选 | 说明 |
|------|------|----------|------|
| 基本信息 | 姓名 | ✅ 必选 | |
| 基本信息 | 电话 | ✅ 必选 | |
| 基本信息 | 邮箱 | ✅ 必选 | |
| 基本信息 | 地址 | ✅ 必选 | 城市或详细地址 |
| 求职信息 | 求职意向 | ⭐ 加分项 | 目标岗位名称 |
| 求职信息 | 期望薪资 | ⭐ 加分项 | 原文描述，如"15-20K" |
| 背景信息 | 工作年限 | ⭐ 加分项 | 从工作经历推算 |
| 背景信息 | 学历背景 | ⭐ 加分项 | 最高学历 + 学校 + 专业 |
| 背景信息 | 项目经历 | ⭐ 加分项 | 项目名称列表 |

---

## 技术实现

### Zod Schema 定义

关键信息提取的输出结构定义在 `packages/shared/src/schemas/resume.schema.ts`，前后端共享：

```typescript
export const ResumeSchema = z.object({
  // 基本信息（必选）
  name:    z.string(),
  phone:   z.string(),
  email:   z.string(),
  address: z.string().nullable().optional(),

  // 求职信息（加分项）
  targetRole:     z.string().nullable().optional(),
  expectedSalary: z.string().nullable().optional(),

  // 背景信息（加分项）
  workYears:  z.number().nullable().optional(),
  education: z.object({
    degree:  z.string(),
    school:  z.string(),
    major:   z.string().nullable().optional(),
  }).nullable().optional(),
  projects: z.array(z.string()).nullable().optional(),
});
```

> **设计原则**：可选字段使用 `.nullable().optional()` 而非单独的 `.optional()`。OpenAI Structured Outputs 要求所有字段必须出现在 `required` 列表中，`.optional()` 会导致字段从 required 中移除，触发 API 报错（见 PITFALLS #13）。

---

### 提取流程

```
简历文本（string）
      │
      ▼
searchResumes() — RAG 检索 5 份相似简历作为参考上下文
      │
      ▼
构造 Prompt（含简历文本 + 参考上下文）
      │
      ▼
LLM.withStructuredOutput(ResumeSchema)
  - 模型：gpt-5.4（默认）
  - streaming: false（结构化输出不支持流式）
      │
      ▼
Zod 自动校验返回的 JSON
  - 字段类型检查
  - 缺失必选字段时抛出 ZodError
      │
      ▼
返回 ResumeInfo 对象（JSON）
```

---

### 提取 Prompt 设计要点

```
你是一位简历信息提取专家。请从以下简历文本中提取结构化信息。

规则：
1. name / phone / email 必须提取，若简历中确实不存在则填空字符串
2. 可选字段若简历中未提及，返回 null
3. workYears 从工作经历时间段推算（如 2020.07-2023.06 = 3年），在校生填 0
4. projects 只提取项目名称，不包含描述
5. 不推断、不补充简历中没有的信息
```

---

### withStructuredOutput 的工作原理

`withStructuredOutput(schema)` 是 LangChain 对 OpenAI Function Calling / Structured Outputs 的封装：

1. 将 Zod Schema 转换为 JSON Schema，作为 `response_format` 参数发送给 OpenAI
2. OpenAI 保证返回的 JSON 严格符合该 Schema
3. LangChain 接收响应后用 Zod 再次校验，返回类型安全的对象

```typescript
const structuredLLM = createLLM(model, false).withStructuredOutput(ResumeSchema);
const result = await structuredLLM.invoke([
  new SystemMessage(systemPrompt),
  new HumanMessage(resumeText),
]);
// result 的类型被 TypeScript 自动推导为 z.infer<typeof ResumeSchema>
```

---

## 与简历点评/优化的关系

关键信息提取是**点评和优化功能的上游步骤**，但在本系统中为隐式执行：

- 用户上传简历 → `POST /api/upload/resume` → 解析文本，返回 `extractedText`
- 前端拿到 `extractedText` 后，直接传给点评/优化接口
- 点评/优化的 LLM Prompt 中包含完整简历文本，模型在生成建议时自动理解姓名、职位等上下文

如需**显式提取**结构化字段（如用于简历管理系统、批量筛选），可调用：

```
POST /api/upload/resume
```

响应中的 `extractedText` 即为可用于提取的原始文本，再配合前端展示逻辑即可呈现结构化字段。

---

## 错误处理

| 错误场景 | 表现 | 处理方式 |
|----------|------|----------|
| 简历中无姓名/电话 | name/phone 为空字符串 | 前端提示"简历缺少基本信息" |
| LLM 未遵守 Schema | ZodError | 返回 `500`，日志记录详细字段错误 |
| 简历文本过短（<50字） | 提取结果不可靠 | 建议前端增加文本长度校验 |
| PDF 解析乱码 | 提取出乱码字段 | 建议用户重新上传可复制文本的 PDF |
