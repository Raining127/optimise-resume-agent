import { Router } from 'express';
import { GenerateRequestSchema } from '@resume-agent/shared';
import { streamGenerateAgent } from '../agents/generate.agent.js';
import { setupSSE } from '../middleware/sse.middleware.js';

export const generateRouter = Router();

/**
 * POST /api/generate/stream
 * 流式简历生成接口：Zod 校验表单 → 建立 SSE → 执行 Generate Agent
 */
generateRouter.post('/stream', async (req, res) => {
  const parsed = GenerateRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const message = firstIssue?.message ?? '简历生成请求参数不合法';
    res.status(400).json({ error: message });
    return;
  }

  // 建立 SSE 长连接（内部监听 res.on('close') 自动联动 AbortController）
  const sse = setupSSE(req, res);

  await streamGenerateAgent({
    request: parsed.data,
    callbacks: {
      signal: sse.signal,
      onRetrieved: (payload) => sse.sendRetrieved(payload),
      onThinking: (message) => sse.sendThinking({ message }),
      onToken: (token) => sse.sendToken(token),
      onStructured: (result, modelUsed) => sse.sendStructured(result, modelUsed),
      onDone: (sid, modelUsed) => sse.sendDone(sid, modelUsed),
      onError: (message) => sse.sendError(message),
    },
  });
});
