import type { Request, Response } from 'express';
import type {
  SSEDonePayload,
  SSEErrorPayload,
  SSEEventType,
  SSERetrievedPayload,
  SSEStructuredPayload,
  SSEThinkingPayload,
  SSETokenPayload,
} from '@resume-agent/shared';

export interface SSESender {
  /** 客户端是否已经主动断开或流已结束 */
  isClosed(): boolean;
  /** 当客户端断开连接时触发的 AbortSignal，用于立刻取消正在进行的 LLM 请求 */
  signal: AbortSignal;
  sendRetrieved(payload: SSERetrievedPayload): void;
  sendThinking(payload: SSEThinkingPayload): void;
  sendToken(content: string): void;
  sendStructured<T>(result: T, modelUsed?: string): void;
  sendDone(sessionId: string, modelUsed?: string): void;
  sendError(message: string): void;
}

/**
 * 建立 Server-Sent Events（SSE）长连接
 *
 * 注意一个 Node.js / Express 常见坑：
 * 不要监听 req.on('close') 来判断断开！因为 POST 请求的 body 读取完毕后 req 就会触发 close。
 * 正确做法是监听 res.on('close') 并检查 !res.writableEnded，才能准确捕获“浏览器提前关闭/取消请求”。
 */
export function setupSSE(req: Request, res: Response): SSESender {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  // 禁止 Nginx / 反向代理缓冲，保证 token 实时推送到浏览器
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const abortController = new AbortController();
  let closed = false;

  res.on('close', () => {
    closed = true;
    if (!res.writableEnded) {
      console.log(`[SSE] 客户端断开连接 (${req.originalUrl})，已触发 AbortSignal 中止模型推理`);
      // 不传自定义 Error，保留标准 AbortError，便于底层 fetch / Gemini SDK 识别为正常中止
      abortController.abort();
    }
  });

  const writeEvent = <T>(event: SSEEventType, payload: T): void => {
    if (closed || res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  };

  return {
    isClosed: () => closed || res.writableEnded,
    signal: abortController.signal,
    sendRetrieved: (payload) => writeEvent<SSERetrievedPayload>('retrieved', payload),
    sendThinking: (payload) => writeEvent<SSEThinkingPayload>('thinking', payload),
    sendToken: (content) => writeEvent<SSETokenPayload>('token', { content }),
    sendStructured: (result, modelUsed) =>
      writeEvent<SSEStructuredPayload>('structured', { result, modelUsed }),
    sendDone: (sessionId, modelUsed) => {
      writeEvent<SSEDonePayload>('done', { sessionId, modelUsed });
      if (!res.writableEnded) {
        res.end();
      }
      closed = true;
    },
    sendError: (message) => {
      writeEvent<SSEErrorPayload>('error', { message });
      if (!res.writableEnded) {
        res.end();
      }
      closed = true;
    },
  };
}
