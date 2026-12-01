# API 接口文档

后端基础地址：`http://localhost:3001`

前端开发环境通过 Vite 代理将 `/api/*` 转发至后端，无需跨域处理。

---

## 目录

- [通用说明](#通用说明)
- [健康检查](#健康检查)
- [文件上传](#文件上传)
- [知识库](#知识库)
- [简历点评（SSE）](#简历点评)
- [简历优化（SSE）](#简历优化)
- [简历生成（SSE）](#简历生成)
- [SSE 事件格式](#sse-事件格式)
- [数据结构](#数据结构)
- [错误处理](#错误处理)

---

## 通用说明

### 支持的文件格式

| 格式 | 扩展名 | 说明 |
|------|--------|------|
| PDF | `.pdf` | 使用 pdf-parse 提取文本 |
| Word 文档 | `.doc` / `.docx` | 使用 mammoth 提取文本或转 HTML |

### 文件大小限制

- 单文件最大：**10 MB**
- 批量上传最多：**50 个文件**

### 模型选项

| 值 | 对应模型 | 说明 |
|----|----------|------|
| `gpt54` | gpt-5.4 | 默认，综合能力最强 |
| `gpt54mini` | gpt-5.4-mini | 速度更快，适合简单任务 |
| `gpt52` | gpt-5.2 | 轻量模型 |
| `gpt53codex` | gpt-5.3-codex | 代码/结构化输出能力强 |

---

## 健康检查

### `GET /api/health`

检查后端服务是否正常运行。

**响应**

```json
{
  "status": "ok",
  "timestamp": "2026-04-23T10:00:00.000Z"
}
```

---

## 文件上传

### `POST /api/upload/resume`

上传单个简历文件，用于点评或优化。服务器解析文本后返回 `fileId`，后续传给 SSE 接口。

**请求**

```
Content-Type: multipart/form-data
字段名: file（单个文件）
```

**响应 200**

```json
{
  "fileId": "a1b2c3d4-...",
  "filename": "张三_前端工程师.pdf",
  "size": 204800,
  "extractedText": "张三\n前端工程师\n..."
}
```

**错误**

| 状态码 | 原因 |
|--------|------|
| 400 | 未上传文件或格式不支持 |
| 500 | 文件解析失败 |

---

### `POST /api/upload/knowledge`

批量上传简历文件到知识库目录（不立即向量化，需手动运行 `pnpm ingest`）。

**请求**

```
Content-Type: multipart/form-data
字段名: files（支持多文件）
```

**响应 200**

```json
{
  "message": "上传完成",
  "results": [
    {
      "filename": "resume1.pdf",
      "status": "success",
      "chars": 1523
    },
    {
      "filename": "resume2.docx",
      "status": "error",
      "error": "文件解析失败"
    }
  ]
}
```

---

## 知识库

### `GET /api/knowledge/list`

列出知识库中所有简历文件（已按文件名排序）。

**响应 200**

```json
{
  "files": [
    {
      "filename": "Alice_Software_Engineer.pdf",
      "size": 153600,
      "ext": "pdf"
    },
    {
      "filename": "Bob_Product_Manager.docx",
      "size": 87040,
      "ext": "docx"
    }
  ],
  "total": 2
}
```

---

### `GET /api/knowledge/preview/:filename`

在线预览知识库中的简历文件。

- **PDF**：直接流式返回二进制，浏览器可内嵌渲染（`Content-Type: application/pdf`）
- **DOC/DOCX**：转换为带基础样式的 HTML 页面返回（`Content-Type: text/html`）

**路径参数**

| 参数 | 说明 |
|------|------|
| `filename` | 文件名（需 URL encode），自动防路径穿越 |

**示例**

```
GET /api/knowledge/preview/Alice_Software_Engineer.pdf
```

**错误**

| 状态码 | 原因 |
|--------|------|
| 404 | 文件不存在 |
| 500 | 解析/转换失败 |

---

### `GET /api/knowledge/read/:filename`

读取知识库中某个文件的纯文本内容（用于直接传给 AI 分析）。

**响应 200**

```json
{
  "filename": "Alice_Software_Engineer.pdf",
  "text": "Alice Chen\nSoftware Engineer\n\nExperience\n..."
}
```

---

## 简历点评

### `POST /api/review/stream`

对上传的简历进行多维度点评，流式输出结果。

**请求体**

```json
{
  "fileId": "a1b2c3d4-...",
  "resumeText": "张三\n前端工程师...",
  "sessionId": "可选，用于会话追踪",
  "model": "gpt54",
  "jobDescription": "可选，目标岗位描述"
}
```

> `fileId` 和 `resumeText` 二选一，优先使用 `resumeText`。

**响应**：SSE 流（见 [SSE 事件格式](#sse-事件格式)）

**structured 事件的 result 字段**（`ReviewResult`）

```json
{
  "overallScore": 82,
  "sections": {
    "completeness": 90,
    "clarity": 85,
    "impact": 75,
    "atsCompatibility": 78
  },
  "strengths": [
    "工作经历描述具体，有量化指标",
    "技术栈覆盖全面"
  ],
  "weaknesses": [
    "缺少个人总结/Profile 部分",
    "项目描述过于简略"
  ],
  "suggestions": [
    {
      "priority": "high",
      "section": "个人总结",
      "suggestion": "添加 3-4 句专业总结，突出核心竞争力",
      "example": "5 年前端开发经验，擅长 React 生态..."
    }
  ],
  "comparativeInsights": "与知识库中同岗位简历相比，技术深度较好，但项目影响力表达偏弱",
  "summary": "整体质量良好，主要需要加强结果量化和个人定位表达"
}
```

---

## 简历优化

### `POST /api/optimize/stream`

逐段分析简历并给出具体优化意见，流式输出。

**请求体**

```json
{
  "fileId": "a1b2c3d4-...",
  "resumeText": "张三\n前端工程师...",
  "sessionId": "可选",
  "model": "gpt54",
  "jobDescription": "可选，目标岗位描述（提供后优化更有针对性）"
}
```

**structured 事件的 result 字段**（`OptimizeResult`）

```json
{
  "items": [
    {
      "section": "工作经历",
      "original": "负责前端开发工作",
      "suggested": "主导 3 个核心业务模块的前端架构设计与实现，使页面加载速度提升 40%",
      "reason": "原描述缺乏具体成果，修改后突出了技术深度和量化影响",
      "priority": "high"
    },
    {
      "section": "技能",
      "original": "熟悉 React",
      "suggested": "React 18（Hooks/Context/Suspense）、Redux Toolkit、React Query",
      "reason": "细化技术栈版本和具体工具，提升 ATS 匹配度",
      "priority": "medium"
    }
  ],
  "atsKeywords": ["React", "TypeScript", "性能优化", "微前端", "CI/CD"],
  "overallAdvice": "整体结构清晰，重点加强量化表达和关键词密度"
}
```

---

## 简历生成

### `POST /api/generate/stream`

根据用户提供的信息和目标岗位，参考知识库中的优秀模板，生成结构化简历，流式输出。

**请求体**

```json
{
  "contact": {
    "name": "张三",
    "email": "zhangsan@example.com",
    "phone": "138-0000-0000",
    "location": "上海",
    "linkedin": "https://linkedin.com/in/zhangsan",
    "github": "https://github.com/zhangsan"
  },
  "targetRole": "前端工程师",
  "jobDescription": "可选，目标岗位 JD",
  "experience": [
    {
      "company": "某科技公司",
      "title": "高级前端工程师",
      "startDate": "2021-03",
      "endDate": "2024-12",
      "isCurrent": false,
      "description": "负责核心业务前端架构，React + TypeScript 技术栈"
    }
  ],
  "education": [
    {
      "school": "某大学",
      "degree": "本科",
      "major": "计算机科学",
      "graduationYear": "2021"
    }
  ],
  "skills": ["React", "TypeScript", "Node.js", "Webpack"],
  "projects": [
    {
      "name": "低代码平台",
      "description": "搭建面向业务团队的可视化页面搭建工具",
      "techStack": ["React", "AntD", "Zustand"]
    }
  ],
  "language": "zh",
  "model": "gpt54"
}
```

**字段说明**

| 字段 | 必填 | 说明 |
|------|------|------|
| `contact.name` | ✅ | 姓名 |
| `targetRole` | ✅ | 目标岗位名称 |
| `experience` | ✅ | 工作经历列表 |
| `education` | ✅ | 教育经历列表 |
| `skills` | ✅ | 技能列表 |
| `jobDescription` | ❌ | 目标 JD，提供后生成更有针对性 |
| `projects` | ❌ | 项目经历 |
| `language` | ❌ | `zh`（默认）或 `en` |
| `model` | ❌ | 模型选择，默认 `gpt54` |

**structured 事件的 result 字段**（`Resume`）

```json
{
  "contact": {
    "name": "张三",
    "email": "zhangsan@example.com",
    "phone": "138-0000-0000",
    "location": "上海",
    "github": "https://github.com/zhangsan"
  },
  "summary": "5 年前端开发经验，专注 React 生态...",
  "experience": [
    {
      "company": "某科技公司",
      "title": "高级前端工程师",
      "startDate": "2021-03",
      "endDate": "2024-12",
      "bullets": [
        "主导低代码平台前端架构，支撑 200+ 业务页面搭建",
        "优化打包配置，首屏加载时间从 3.2s 降至 1.1s"
      ]
    }
  ],
  "education": [
    {
      "school": "某大学",
      "degree": "本科",
      "major": "计算机科学",
      "startDate": "2017-09",
      "endDate": "2021-06"
    }
  ],
  "skills": {
    "technical": ["React", "TypeScript", "Node.js", "Webpack", "Vite"],
    "soft": ["跨团队协作", "技术方案评审"],
    "languages": ["中文（母语）", "英文（读写）"]
  },
  "projects": [
    {
      "name": "低代码平台",
      "description": "搭建面向业务团队的可视化页面搭建工具，提升页面交付效率 60%",
      "techStack": ["React", "AntD", "Zustand"]
    }
  ]
}
```

---

## SSE 事件格式

所有 `/stream` 接口均以 [Server-Sent Events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events) 格式返回，`Content-Type: text/event-stream`。

### 事件类型

| 事件名 | 触发时机 | data 格式 |
|--------|----------|-----------|
| `token` | LLM 每生成一个 token | `{ "content": "..." }` |
| `structured` | LLM 完成结构化输出 | `{ "result": {...} }` |
| `done` | 流式输出完成，连接关闭 | `{ "sessionId": "..." }` |
| `error` | 发生错误，连接关闭 | `{ "message": "..." }` |

### 原始响应示例

```
event: token
data: {"content":"这份简历整体"}

event: token
data: {"content":"结构清晰，"}

event: structured
data: {"result":{"overallScore":82,...}}

event: done
data: {"sessionId":"abc-123"}
```

### 前端消费示例（JavaScript）

```javascript
const response = await fetch('/api/review/stream', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ resumeText: '...', model: 'gpt54' }),
});

const reader = response.body.getReader();
const decoder = new TextDecoder();
let buffer = '';

while (true) {
  const { done, value } = await reader.read();
  if (done) break;
  buffer += decoder.decode(value, { stream: true });
  
  const lines = buffer.split('\n');
  buffer = lines.pop() ?? '';
  
  let eventName = '';
  for (const line of lines) {
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      const data = JSON.parse(line.slice(5).trim());
      if (eventName === 'token') console.log(data.content);
      if (eventName === 'structured') console.log('结果:', data.result);
    }
  }
}
```

---

## 数据结构

### ResumeSchema

```typescript
{
  contact: {
    name: string
    email?: string
    phone?: string
    location?: string
    linkedin?: string   // URL
    github?: string     // URL
    website?: string    // URL
  }
  summary?: string
  experience: Array<{
    company: string
    title: string
    startDate: string
    endDate?: string
    isCurrent?: boolean
    bullets: string[]   // 至少 1 条
    location?: string
  }>
  education: Array<{
    school: string
    degree: string
    major?: string
    gpa?: string
    startDate: string
    endDate?: string
    honors?: string[]
  }>
  skills: {
    technical: string[]
    soft?: string[]
    languages?: string[]
  }
  projects?: Array<{
    name: string
    description: string
    techStack?: string[]
    link?: string       // URL
    startDate?: string
    endDate?: string
  }>
  certifications?: string[]
}
```

### ReviewResultSchema

```typescript
{
  overallScore: number        // 0-100
  sections: {
    completeness: number      // 完整性 0-100
    clarity: number           // 清晰度 0-100
    impact: number            // 影响力 0-100
    atsCompatibility: number  // ATS 兼容性 0-100
  }
  strengths: string[]
  weaknesses: string[]
  suggestions: Array<{
    priority: 'high' | 'medium' | 'low'
    section: string
    suggestion: string
    example?: string
  }>
  comparativeInsights: string  // 与知识库对比洞察
  summary: string
}
```

### OptimizeResultSchema

```typescript
{
  items: Array<{
    section: string
    original: string
    suggested: string
    reason: string
    priority: 'high' | 'medium' | 'low'
  }>
  atsKeywords: string[]
  overallAdvice: string
}
```

---

## 错误处理

所有接口在发生错误时返回标准 JSON 格式：

```json
{
  "error": "错误描述信息"
}
```

SSE 接口的错误通过 `error` 事件发送：

```
event: error
data: {"message":"文件不存在，请重新上传"}
```

### 常见错误

| 状态码 / 事件 | 原因 | 处理建议 |
|---------------|------|---------|
| 400 | 请求参数不合法 | 检查必填字段 |
| 404 | 文件不存在 | 重新上传或刷新列表 |
| 500 | 服务器内部错误 | 查看后端日志 |
| SSE error | LLM 调用失败 | 检查 API key 和网络连接 |
