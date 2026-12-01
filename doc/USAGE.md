# 使用说明

---

## 一、环境安装（首次使用）

### 1. 安装 Node.js

下载安装 [Node.js 20+](https://nodejs.org/)，安装完成后验证：

```powershell
node -v   # 应显示 v20.x.x 或更高
```

### 2. 安装 pnpm

```powershell
npm i -g pnpm
pnpm -v   # 应显示版本号
```

### 3. 安装 Python 和 Chroma

Chroma 是本地向量数据库，用 Python 运行。

下载安装 [Python 3.9+](https://www.python.org/downloads/)，勾选 **Add Python to PATH**，然后：

```powershell
pip install chromadb
chroma --version   # 验证安装成功
```

### 4. 安装项目依赖

```powershell
cd d:\work\resume
pnpm install
```

### 5. 配置环境变量

编辑 `packages/backend/.env`，填入 API 密钥：

```env
OPENAI_API_KEY=你的API密钥
EMBEDDING_API_KEY=Embedding专用密钥
OPENAI_BASE_URL=https://api.linkapi.ai/
CHROMA_URL=http://localhost:8000
DEFAULT_MODEL=gpt54
PORT=3001
UPLOAD_DIR=D:/work/resume/data/uploads
KNOWLEDGE_DIR=D:/work/resume/data/knowledge-base
SESSION_TTL=1800
```

> 注意：`UPLOAD_DIR` 和 `KNOWLEDGE_DIR` 建议使用绝对路径。

### 6. 构建知识库（首次或简历文件有变动时）

将简历文件（PDF/DOC/DOCX）放入 `data/knowledge-base/` 目录，然后：

```powershell
# 需先启动 Chroma（见下方启动步骤）
pnpm ingest
```

---

## 二、每次启动步骤

需要开**两个** PowerShell 窗口。

### 窗口 1 — 启动 Chroma（保持运行，不要关闭）

```powershell
chroma run --path d:\work\resume\data\chroma
```

看到以下输出说明启动成功：

```
Running server on http://localhost:8000
```

验证是否正常：浏览器访问 `http://localhost:8000/api/v2/heartbeat`，应返回类似 `{"nanosecond heartbeat": 123456789}`。

### 窗口 2 — 启动前后端

```powershell
cd d:\work\resume
pnpm dev
```

看到以下输出说明启动成功：

```
🚀 Backend running on http://localhost:3001
VITE v5.x.x  ready in xxx ms
➜  Local:   http://localhost:5173/
```

浏览器访问 **http://localhost:5173**。

---

## 三、目录说明

```
data/
├── knowledge-base/   # 把简历文件放这里，运行 pnpm ingest 后生效
├── uploads/          # 用户在网页上传的临时文件，自动管理
└── chroma/           # Chroma 向量数据，自动生成，不要手动修改
```

---

## 导航栏页面

| 页面 | 路径 | 功能 |
|------|------|------|
| 首页 | `/` | 功能入口概览 |
| 简历点评 | `/review` | 上传简历，获取多维度评分和建议 |
| 简历优化 | `/optimize` | 上传简历，获取逐段修改意见 |
| 简历生成 | `/generate` | 填写信息，AI 生成完整简历 |
| 知识库管理 | `/knowledge` | 浏览、预览、上传简历文件 |

---

## 功能一：简历点评

**路径**：`/review`

### 步骤

**方式 A：上传新简历**

1. 将 PDF/DOC/DOCX 拖入上传区域，或点击选择文件
2. 上传成功后显示"✓ 已上传: 文件名"
3. 可选填写目标岗位描述（JD）——提供后点评更有针对性
4. 选择模型（默认 GPT-5.4）
5. 点击**开始点评**

**方式 B：从知识库选择**

1. 进入**知识库管理**页面
2. 找到目标简历，点击**点评**按钮
3. 自动跳转到点评页，显示"✓ 已从知识库选择: 文件名"
4. 直接点击**开始点评**

### 输出说明

**流式文本区域**：AI 实时输出点评内容（Markdown 格式渲染）

**结构化评分卡**（流结束后出现）：

| 指标 | 说明 |
|------|------|
| 总体评分 | 0-100 综合分 |
| 完整性 | 简历各模块是否齐全 |
| 清晰度 | 表达是否简洁清晰 |
| 影响力 | 成果是否量化、有说服力 |
| ATS 兼容 | 关键词匹配度，适合机器筛选 |

**核心建议列表**：按优先级（high / medium / low）排列，点击可展开具体示例。

---

## 功能二：简历优化

**路径**：`/optimize`

### 步骤

1. 上传简历（或从知识库选择，同点评功能）
2. 可选填写目标 JD
3. 选择模型
4. 点击**开始优化**

### 输出说明

**流式分析**：AI 逐段分析当前简历存在的问题

**具体优化建议**（结构化）：

每条建议包含：
- **所属模块**（工作经历 / 技能 / 教育等）
- **优先级徽章**：🔴 high、🟡 medium、⚪ low
- **原文**（删除线样式）
- **修改建议**（绿色高亮）
- **修改原因**

**ATS 关键词推荐**：蓝色标签形式列出，可直接复制添加到简历。

---

## 功能三：简历生成

**路径**：`/generate`

### 步骤

1. 填写**基本信息**：姓名（必填）、邮箱、电话、城市、LinkedIn、GitHub
2. 填写**目标岗位**（必填）和**岗位 JD**（可选）
3. 添加**工作经历**：公司、职位、时间、描述
4. 添加**教育经历**：学校、学历、专业、毕业年份
5. 添加**技能**：在输入框输入后按回车或点击添加
6. 可选添加**项目经历**
7. 选择**语言**（中文 / 英文）和**模型**
8. 点击**生成简历**

### 输出说明

**流式叙述**：AI 说明生成思路和参考的模板要素

**结构化简历预览**：生成完成后展示完整简历结构，包含：
- 个人信息头部
- 个人总结（AI 自动撰写）
- 工作经历（AI 将描述转化为量化 bullet points）
- 教育经历
- 技能（分技术/软技能/语言分类）
- 项目经历

**导出 PDF**：点击导出按钮，使用 jsPDF + html2canvas 将预览截图导出为 PDF 文件。

---

## 功能四：知识库管理

**路径**：`/knowledge`

### 浏览文件列表

页面加载时自动拉取知识库中的所有简历文件，显示：
- 文件格式徽章（PDF / DOCX / DOC）
- 文件名（点击即可预览）
- 文件大小

操作按钮：
| 按钮 | 功能 |
|------|------|
| 预览 | 在弹窗中打开文件 |
| 点评 | 读取文件内容，跳转到点评页 |
| 优化 | 读取文件内容，跳转到优化页 |

### 在线预览

- **PDF 文件**：浏览器原生渲染，支持缩放、翻页
- **DOC/DOCX 文件**：服务器用 mammoth 转为 HTML，在弹窗中渲染

弹窗右上角有**新标签页打开**链接，可在全屏浏览。点击弹窗外部区域关闭。

### 上传文件到知识库

1. 将文件拖入上传区域（支持批量，最多 50 个，单文件 ≤ 10MB）
2. 上传后显示结果列表（成功 / 失败 / 字符数）
3. 上传完成后**需要在服务器运行 `pnpm ingest`** 才能向量化并更新知识库

> 上传到知识库的文件不会立即进入 RAG 检索。只有运行 `pnpm ingest` 后，才能被点评/优化/生成功能检索到。

### 重建知识库

每次向知识库添加新文件后，运行：

```bash
pnpm ingest
```

脚本会：
1. 读取 `data/knowledge-base/` 下所有文件
2. 提取文本，切分为 800 字符块
3. 调用 Embedding API 生成向量
4. 写入 Chroma（增量添加，不会删除旧数据）

---

## 工具脚本

### 文件重命名（去除中文和特殊字符）

如果知识库中有中文或特殊字符文件名，可运行：

```bash
cd d:/work/resume
npx tsx scripts/rename-files.ts
```

脚本会将文件名中的中文和特殊字符替换为下划线，保留英文、数字、连字符。

---

## 常见问题

### Q: 点评/优化没有响应，页面一直 loading

**排查步骤**：
1. 确认 Chroma 是否在运行：访问 `http://localhost:8000`，应返回 `{"nanosecond heartbeat": ...}`
2. 确认后端是否在运行：访问 `http://localhost:3001/api/health`
3. 打开浏览器开发者工具 → Network，查看 `/api/review/stream` 请求的响应

---

### Q: 提示"文件不存在，请重新上传"

上传的文件会保存在 `data/uploads/`，服务重启后文件依然存在，但如果删除了 uploads 目录下的文件就会报此错误。重新上传文件即可。

---

### Q: Chroma 提示 422 错误

通常是 Chroma 服务版本与 chromadb JS client 不兼容。

确认 Python 端版本：
```bash
pip show chromadb
```

如果是 Chroma v2（>= 0.4），而 JS client 是 v1，已在代码中处理（直接传向量而非依赖 embeddingFunction）。

---

### Q: 知识库有文件但 AI 没有引用相似案例

可能原因：
1. 向量化尚未运行 → 执行 `pnpm ingest`
2. 查询与知识库内容相似度过低
3. Chroma 集合为空 → 访问 `http://localhost:8000/api/v1/collections` 确认集合存在

---

### Q: 生成的简历内容语言混杂

在生成页面选择正确的**语言**选项（中文 / 英文），生成请求会将语言偏好传给模型。

---

### Q: 如何切换不同 AI 模型

每个功能页面均有模型选择下拉框：
- **GPT-5.4**：综合能力最强，响应稍慢（默认）
- **GPT-5.4-mini**：速度更快，适合快速预览
- **GPT-5.2**：轻量模型
- **GPT-5.3-codex**：结构化输出能力强

也可修改 `.env` 中的 `DEFAULT_MODEL` 修改全局默认值。
