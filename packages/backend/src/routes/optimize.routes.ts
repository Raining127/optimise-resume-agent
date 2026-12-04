import { Router } from 'express';
import { OptimizeRequestSchema } from '@resume-agent/shared';
import { streamOptimizeAgent } from '../agents/optimize.agent.js';
import { setupSSE } from '../middleware/sse.middleware.js';
import { readUploadedResumeText } from '../utils/file.utils.js';

export const optimizeRouter = Router();

/**
 * POST /api/optimize/stream
 * 流式简历优化接口：校验入参 → 获取简历文本 → 建立 SSE → 执行 Optimize Agent
 */
optimizeRouter.post('/stream', async (req, res) => {
  const parsed = OptimizeRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? '请求参数不合法';
    res.status(400).json({ error: firstIssue });
    return;
  }

  const { fileId, resumeText: rawText, model, jobDescription, sessionId } = parsed.data;

  // fileId 和 resumeText 二选一，优先使用 resumeText
  let resumeText = rawText?.trim() ?? '';
  if (!resumeText && fileId) {
    try {
      resumeText = await readUploadedResumeText(fileId);
    } catch (err) {
      const message = err instanceof Error ? err.message : '读取已上传简历失败';
      res.status(404).json({ error: message });
      return;
    }
  }

  if (resumeText.length < 10) {
    res.status(400).json({ error: '简历内容过短，请至少提供 10 个有效字符' });
    return;
  }

  // 建立 SSE 长连接
  const sse = setupSSE(req, res);

  await streamOptimizeAgent({
    resumeText,
    jobDescription,
    model,
    sessionId,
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
