import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  SSEDonePayload,
  SSEErrorPayload,
  SSEEventType,
  SSERetrievedPayload,
  SSEStructuredPayload,
  SSEThinkingPayload,
  SSETokenPayload,
} from '@resume-agent/shared';

export type StreamPhase =
  | 'idle'
  | 'retrieving'
  | 'streaming'
  | 'structuring'
  | 'done'
  | 'error';

export interface UseSSEOptions<TStructured> {
  url: string;
  onRetrieved?: (payload: SSERetrievedPayload) => void;
  onStructured?: (result: TStructured, modelUsed?: string) => void;
  onDone?: (payload: SSEDonePayload) => void;
  onError?: (message: string) => void;
}

/**
 * 通用 POST SSE 流式消费 Hook（基于 fetch + ReadableStream）
 *
 * 为什么不用浏览器原生的 EventSource？
 * 因为 EventSource 只支持 GET 请求，无法把简历文本和长 JD 放在 POST JSON body 中传给后端。
 *
 * 泛型 <TStructured> 表示 Phase 2 返回的结构化数据类型（点评页就是 ReviewResult）。
 */
export function useSSE<TStructured>(options: UseSSEOptions<TStructured>) {
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<StreamPhase>('idle');
  const [statusMessage, setStatusMessage] = useState('');
  const [retrieved, setRetrieved] = useState<SSERetrievedPayload | null>(null);
  const [structured, setStructured] = useState<TStructured | null>(null);
  const [modelUsed, setModelUsed] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const isStreaming =
    phase === 'retrieving' || phase === 'streaming' || phase === 'structuring';

  // 组件卸载（例如用户中途切换路由页面）时主动断开流，联动后端取消 LLM 推理
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setPhase((prev) => (prev === 'done' || prev === 'error' ? prev : 'idle'));
    setStatusMessage('已停止生成');
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setText('');
    setPhase('idle');
    setStatusMessage('');
    setRetrieved(null);
    setStructured(null);
    setModelUsed(null);
    setError(null);
  }, []);

  const start = useCallback(async (body: Record<string, unknown>) => {
    // 若上一次请求仍在进行，先中止
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setText('');
    setError(null);
    setRetrieved(null);
    setStructured(null);
    setModelUsed(null);
    setPhase('retrieving');
    setStatusMessage('正在检索 Chroma 知识库中的同类参考简历...');

    try {
      const response = await fetch(optionsRef.current.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        let message = `请求失败（HTTP ${response.status}）`;
        try {
          const errJson = (await response.json()) as { error?: string };
          if (errJson.error) message = errJson.error;
        } catch {
          // 忽略非 JSON 错误体
        }
        throw new Error(message);
      }

      if (!response.body) {
        throw new Error('当前浏览器不支持 ReadableStream 流式响应');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let currentEvent: SSEEventType = 'token';
      let receivedErrorEvent = false;

      const dispatchEvent = (eventName: SSEEventType, rawJson: string) => {
        const parsed = JSON.parse(rawJson) as unknown;

        switch (eventName) {
          case 'retrieved': {
            const payload = parsed as SSERetrievedPayload;
            setRetrieved(payload);
            setPhase('streaming');
            setStatusMessage(
              payload.references.length > 0
                ? `已命中 ${payload.references.length} 份参考标杆，AI 正在逐字生成...`
                : 'AI 正在逐字生成专业分析...',
            );
            optionsRef.current.onRetrieved?.(payload);
            break;
          }
          case 'thinking': {
            const payload = parsed as SSEThinkingPayload;
            setStatusMessage(payload.message);
            if (
              payload.message.includes('评分卡') ||
              payload.message.includes('对比卡片') ||
              payload.message.includes('对比清单') ||
              payload.message.includes('结构化')
            ) {
              setPhase('structuring');
            }
            break;
          }
          case 'token': {
            const payload = parsed as SSETokenPayload;
            setPhase('streaming');
            setText((prev) => prev + payload.content);
            break;
          }
          case 'structured': {
            const payload = parsed as SSEStructuredPayload<TStructured>;
            setStructured(payload.result);
            if (payload.modelUsed) setModelUsed(payload.modelUsed);
            optionsRef.current.onStructured?.(payload.result, payload.modelUsed);
            break;
          }
          case 'done': {
            const payload = parsed as SSEDonePayload;
            if (payload.modelUsed) setModelUsed(payload.modelUsed);
            setPhase('done');
            setStatusMessage('流式分析与结构化结果已全部生成');
            optionsRef.current.onDone?.(payload);
            break;
          }
          case 'error': {
            const payload = parsed as SSEErrorPayload;
            receivedErrorEvent = true;
            setError(payload.message);
            setPhase('error');
            setStatusMessage('');
            optionsRef.current.onError?.(payload.message);
            break;
          }
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        // 最后一行可能只传了一半，留在 buffer 里和下个 chunk 拼起来
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim() as SSEEventType;
          } else if (line.startsWith('data:')) {
            const rawData = line.slice(5).trim();
            if (rawData) {
              dispatchEvent(currentEvent, rawData);
            }
          }
        }
      }

      if (!receivedErrorEvent && !controller.signal.aborted) {
        setPhase((prev) => (prev === 'error' ? prev : 'done'));
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      const message = err instanceof Error ? err.message : '流式连接异常中断';
      setError(message);
      setPhase('error');
      setStatusMessage('');
      optionsRef.current.onError?.(message);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  }, []);

  return {
    text,
    phase,
    isStreaming,
    statusMessage,
    retrieved,
    structured,
    modelUsed,
    error,
    start,
    stop,
    reset,
  };
}
