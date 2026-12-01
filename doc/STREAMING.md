# 流式输出实现原理

---

## 为什么需要流式输出

LLM 生成一份完整的简历点评通常需要 10~30 秒。如果等全部生成完再返回，用户会面对一个空白页面长时间等待。流式输出让 AI 每生成一个词就立即推送到浏览器，用户体验从"等待"变成"阅读"。

---

## 整体数据流

```
浏览器 (React)
    │
    │  POST /api/review/stream  (普通 HTTP 请求)
    ▼
后端 Express 路由
    │  建立 SSE 长连接，保持 HTTP 响应不关闭
    ▼
Agent（LangChain）
    │
    ├─── Phase 1: llm.stream()  ──► 每个 token 推送 SSE "token" 事件
    │
    └─── Phase 2: withStructuredOutput()  ──► 推送 SSE "structured" 事件
    │
    └─── 推送 SSE "done" 事件，关闭连接
    │
    ▼
浏览器 useSSE Hook
    │
    ├── token 事件 ──► 累加到 text 状态 ──► StreamOutput 组件实时渲染
    │
    └── structured 事件 ──► 触发 onStructured 回调 ──► 评分卡/建议列表渲染
```

---

## 技术选型：SSE 而非 WebSocket

本项目用的是 **Server-Sent Events（SSE）**，不是 WebSocket。

| | SSE | WebSocket |
|--|-----|-----------|
| 方向 | 单向（服务端 → 客户端） | 双向 |
| 协议 | 普通 HTTP | 独立协议（ws://） |
| 复杂度 | 简单，原生浏览器支持 | 需要握手、心跳管理 |
| 适用场景 | LLM 流式输出、进度推送 | 聊天室、游戏 |

LLM 流式输出是单向的（服务端推数据，客户端只接收），SSE 完全够用，比 WebSocket 简单很多。

---

## 第一层：SSE 协议格式

SSE 是一种特殊格式的 HTTP 响应。响应头设置 `Content-Type: text/event-stream`，然后持续往响应流里写文本，浏览器会自动解析。

每条消息的格式固定为：
```
event: 事件名\n
data: JSON字符串\n
\n
```

**关键点**：两个 `\n` 表示一条消息结束。`event:` 和 `data:` 是两行，缺一不可。

本项目定义了 4 种事件：

```
event: token
data: {"content":"这份简历"}

event: token
data: {"content":"整体结构"}

event: structured
data: {"result":{"overallScore":82,...}}

event: done
data: {"sessionId":"abc-123"}
```

---

## 第二层：后端 SSE 中间件

文件：[sse.middleware.ts](../packages/backend/src/middleware/sse.middleware.ts)

```typescript
export function setupSSE(req: Request, res: Response): SSESender {
  // 告诉浏览器这是 SSE 连接，不要缓存，保持长连接
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no'); // 禁止 Nginx 缓冲，否则数据会憋着不发
  res.flushHeaders(); // 立即发送响应头，不等 body

  // 客户端断开时自动关闭响应
  req.on('close', () => res.end());

  return {
    sendToken:      (content) => res.write(`event: token\ndata: ${JSON.stringify({ content })}\n\n`),
    sendStructured: (result)  => res.write(`event: structured\ndata: ${JSON.stringify({ result })}\n\n`),
    sendDone:       (sid)     => { res.write(`event: done\ndata: ${JSON.stringify({ sessionId: sid })}\n\n`); res.end(); },
    sendError:      (msg)     => { res.write(`event: error\ndata: ${JSON.stringify({ message: msg })}\n\n`); res.end(); },
  };
}
```

返回一个 `SSESender` 对象，路由和 Agent 只需调用这 4 个方法，不需要关心 SSE 格式细节。

---

## 第三层：Agent 两阶段流式策略

文件：[review.agent.ts](../packages/backend/src/agents/review.agent.ts)

这是本项目流式输出最核心的设计。LLM 有两种调用方式，本项目同时用了两种：

### Phase 1 — `llm.stream()` 逐 token 推送

```typescript
const stream = await llm.stream([
  new SystemMessage('你是专业简历顾问...'),
  new HumanMessage(prompt + '\n\n请先用自然语言给出详细点评分析。'),
]);

for await (const chunk of stream) {
  // chunk.content 是当前这一片内容，可能是一个词、一个字、甚至半个词
  const content = typeof chunk.content === 'string' ? chunk.content : '';
  if (content) onToken(content); // 立即推送给前端
}
```

`chunk.content` 的类型判断是关键。LangChain 的 chunk 结构会因模型不同而变化：

```typescript
// 文字内容时：
chunk.content = "这份简历"   // string

// 工具调用时：
chunk.content = [{ type: 'tool_use', id: '...', ... }]  // 数组！

// 空片段时：
chunk.content = ""
```

直接把 `chunk.content` 发给前端，前端就会显示 `[Object object]`。
**必须判断类型，只取 string**：
```typescript
const content = typeof chunk.content === 'string' ? chunk.content : '';
```

### Phase 2 — `withStructuredOutput()` 生成结构化结果

```typescript
// 注意：这里用 streaming: false，结构化输出不适合流式
const structuredLLM = createLLM(model, false).withStructuredOutput(ReviewResultSchema);
const structuredResult = await structuredLLM.invoke([new HumanMessage(prompt)]);
onDone(structuredResult); // 一次性推送完整 JSON
```

`withStructuredOutput()` 让 LLM 按照 Zod Schema 的约束输出 JSON，返回的是完整对象而不是 token 流。这个结果通过 `structured` 事件一次性推送。

**为什么要两个阶段？**

- 只用 Phase 1（stream）：能显示流式文字，但拿不到结构化评分数据
- 只用 Phase 2（structured）：能拿到评分数据，但要等全部生成完才有内容，没有流式体验
- 两者结合：用户先看到流式文字，等阅读完自然语言分析后，评分卡恰好也生成好了

---

## 第四层：路由层连接 Agent 和 SSE

文件：[review.routes.ts](../packages/backend/src/routes/review.routes.ts)

```typescript
router.post('/stream', async (req, res) => {
  // 1. 校验参数
  const { fileId, resumeText, model, jobDescription } = ReviewRequestSchema.parse(req.body);

  // 2. 建立 SSE 连接（从这一刻起，HTTP 响应就不会关闭了）
  const sse = setupSSE(req, res);

  // 3. 把 SSE 的推送方法传给 Agent
  await streamReviewAgent(
    resumeText,
    model,
    jobDescription,
    (token)  => sse.sendToken(token),      // Agent 每产生一个 token，路由就推给前端
    (result) => { sse.sendStructured(result); sse.sendDone(sessionId); },
    (err)    => sse.sendError(err),
  );
});
```

路由层只负责"连接管道"：把 SSE 推送方法作为回调传给 Agent，Agent 在内部决定什么时候调用。

---

## 第五层：前端 useSSE Hook

文件：[useSSE.ts](../packages/frontend/src/hooks/useSSE.ts)

前端不使用浏览器原生的 `EventSource` API（它不支持 POST 请求），而是用 `fetch` + `ReadableStream` 手动解析。

```typescript
const response = await fetch(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

const reader = response.body!.getReader();
const decoder = new TextDecoder();
let buffer = '';
let currentEvent: SSEEvent = 'token';

while (true) {
  const { done, value } = await reader.read();
  if (done) break;

  buffer += decoder.decode(value, { stream: true }); // 追加到缓冲区
  const lines = buffer.split('\n');
  buffer = lines.pop() ?? ''; // 最后一行可能不完整，留到下次

  for (const line of lines) {
    if (line.startsWith('event: ')) {
      currentEvent = line.slice(7).trim() as SSEEvent; // 记住当前事件名
    } else if (line.startsWith('data: ')) {
      const data = JSON.parse(line.slice(6)); // 解析 JSON
      if (currentEvent === 'token')      setText(prev => prev + data.content);
      if (currentEvent === 'structured') onStructured?.(data.result);
      if (currentEvent === 'done')       onDone?.(data.sessionId);
      if (currentEvent === 'error')      onError?.(data.message);
    }
  }
}
```

**buffer 拼接的原因**：网络数据不是整行整行到达的。一次 `reader.read()` 可能读到半行，下一次才读完。所以每次把未处理的最后一行留在 `buffer` 里，等下次读到更多数据再合并处理。

**`currentEvent` 变量的作用**：SSE 格式里 `event:` 行和 `data:` 行是分开的两行，需要用一个变量记住当前处理的是哪种事件，等读到 `data:` 行时才知道该怎么处理。

---

## 在页面里使用

```typescript
const { text, isStreaming, error, start, reset } = useSSE<ReviewResult>({
  url: '/api/review/stream',
  onStructured: (result) => setStructured(result), // 评分卡数据
  onError: (e) => toast.error(e),
});

// 触发流式请求
start({ fileId: uploadResult.fileId, model, jobDescription });

// 渲染
<StreamOutput text={text} isStreaming={isStreaming} />  {/* 流式文字 */}
{structured && <ScoreCard data={structured} />}         {/* 评分卡，结束后出现 */}
```

Hook 返回的 `text` 是一个不断累加的字符串，每次 token 事件到来时通过 `setText(prev => prev + data.content)` 追加，React 自动触发重渲染，用户就看到文字一点点出现的效果。

---

## 常见问题

### Q: 前端显示 `[Object object]`

原因：直接把 `chunk.content` 当字符串用了，但此时它是数组（工具调用 chunk）。

```typescript
// 错误
onToken(chunk.content)

// 正确
const content = typeof chunk.content === 'string' ? chunk.content : '';
if (content) onToken(content);
```

### Q: 所有 token 一起出现，没有流式效果

原因一：Nginx/反向代理开启了缓冲。后端已设置 `X-Accel-Buffering: no` 解决此问题。

原因二：前端使用了 `EventSource` 而不是 `fetch + ReadableStream`。`EventSource` 只支持 GET 请求，无法发送 POST body。

### Q: structured 结果显示 `[Object object]`

原因：直接渲染了对象而不是对象的某个字段。

```tsx
// 错误：直接渲染对象
<p>{structured}</p>

// 正确：访问具体字段
<p>{structured.overallScore}</p>
<p>{structured.summary}</p>
```

### Q: 为什么 withStructuredOutput 不能流式

`withStructuredOutput` 要求 LLM 输出合法的 JSON，必须等到整个 JSON 闭合才能解析。流式输出的中间状态是不完整的 JSON（如 `{"score": 82, "su`），无法解析。所以 Phase 2 必须等待完整输出。
