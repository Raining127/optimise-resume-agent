# PDF 解析与文本预处理

---

## 概述

模块一负责将用户上传的简历文件转换为可供 AI 处理的纯文本。系统支持 PDF、DOC、DOCX 三种格式，解析结果统一为 UTF-8 字符串后交由上层业务使用。

---

## 文件格式支持

| 格式 | 解析库 | 说明 |
|------|--------|------|
| `.pdf` | `pdf-parse@1.1.1` | 提取所有页面文本，兼容多页简历 |
| `.docx` | `mammoth` | 提取纯文本（`extractRawText`），忽略样式 |
| `.doc` | `mammoth` | 同上 |

---

## 解析流程

```
用户上传文件
      │
      ▼
multer 中间件（upload.middleware.ts）
  - 验证文件扩展名（.pdf / .doc / .docx）
  - 限制单文件 10MB
  - 生成 UUID 作为 fileId，保存至 UPLOAD_DIR
      │
      ▼
parseResumeFile(filePath)  ← parsers/index.ts
  - 根据扩展名分发：
    ├── .pdf  → parsePDF()
    └── .doc/.docx → parseDocx()
      │
      ▼
返回纯文本字符串（string）
      │
      ▼
upload 路由返回 { fileId, filename, size, extractedText }
```

---

## 核心代码

### 统一入口（parsers/index.ts）

```typescript
export async function parseResumeFile(filePath: string): Promise<string> {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.pdf')                    return parsePDF(filePath);
  if (ext === '.doc' || ext === '.docx') return parseDocx(filePath);
  throw new Error(`Unsupported file type: ${ext}`);
}
```

### PDF 解析（parsers/pdf.parser.ts）

```typescript
const pdfParse = require('pdf-parse'); // 必须用 require，不能用 import（见 PITFALLS #2）

export async function parsePDF(filePath: string): Promise<string> {
  const buffer = fs.readFileSync(path.resolve(filePath));
  const data = await pdfParse(buffer);
  return (data.text as string).trim();
}
```

`pdf-parse` 的工作原理：读取 PDF 的内容流（content stream），按页顺序拼接文本，自动处理多页。返回的 `data.text` 已包含所有页面的内容，页间以换行分隔。

### DOCX 解析（parsers/docx.parser.ts）

```typescript
export async function parseDocx(filePath: string): Promise<string> {
  const result = await mammoth.extractRawText({ path: path.resolve(filePath) });
  return result.value.trim();
}
```

`mammoth.extractRawText` 只提取文字，不保留加粗、颜色等样式信息，适合作为 LLM 输入。

---

## 文本清洗策略

解析后的原始文本会有以下问题，系统采用以下策略处理：

| 问题 | 来源 | 处理方式 |
|------|------|----------|
| 首尾空白 | 所有格式 | `.trim()` |
| 多余空行 | PDF 多页间距 | LLM 输入时自然处理（不单独裁剪，避免破坏段落结构） |
| 特殊字符警告（`TT: undefined function: 21`） | PDF 字体表缺失 | 仅警告，不影响文字提取结果 |
| 表格文本顺序错乱 | PDF 表格布局 | 目前不做特殊处理；建议用户上传无表格布局的简历 |

> **注意**：`TT: undefined function: 21` 是 `pdf-parse` 遇到某些 PDF 字体表时输出的警告，属于正常现象，不影响文字提取。

---

## 知识库批量入库流程（ingestor.ts）

知识库简历的处理比单次上传多一个**文本分块**步骤：

```
data/knowledge-base/ 目录下的 PDF/DOC/DOCX
      │
      ▼
loadDocumentsFromDirectory()
  - 遍历目录，跳过非简历文件
  - 每个文件调用 parseResumeFile() 提取文本
  - 包装为 LangChain Document（含 metadata: { source, filename, type }）
      │
      ▼
RecursiveCharacterTextSplitter 文本分块
  - chunkSize: 800 字符
  - chunkOverlap: 100 字符（相邻块有重叠，保留上下文连贯性）
  - separators: ['\n\n', '\n', '。', '；', ' ']（中文友好分隔符）
      │
      ▼
addDocuments() → 向量化 → 写入 Chroma
```

分块的目的：Embedding 模型对输入长度有限制（`text-embedding-3-small` 推荐 ≤ 8191 tokens），将长简历切成 800 字符的块后，每块单独向量化，检索时返回最相关的块而非整份简历。

---

## 关键约束

- `pdf-parse` 必须锁定 `^1.1.1`，v2 破坏了函数导出方式（见 PITFALLS #2）
- 必须用 `require()` 加载，不能用 ES `import`
- 文件大小上限：10MB（multer 配置）
- 支持格式：仅 `.pdf`、`.doc`、`.docx`，其他格式返回 400
