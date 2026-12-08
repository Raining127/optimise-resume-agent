import {
  ChatGoogleGenerativeAI,
  GoogleGenerativeAIEmbeddings,
} from '@langchain/google-genai';
import type { GeminiModel } from '@resume-agent/shared';
import { assertGeminiApiKey, env } from './env.js';

/**
 * 创建 Gemini 对话模型实例（类似前端封装 axios.create()，统一收口公共配置）
 *
 * @param streaming Phase 1 流式点评用 true；Phase 2 结构化 JSON 输出用 false
 * @param modelName 使用的模型名称
 */
export function createGeminiChat(
  streaming = true,
  modelName: GeminiModel = env.geminiModel,
): ChatGoogleGenerativeAI {
  const apiKey = assertGeminiApiKey();
  return new ChatGoogleGenerativeAI({
    apiKey,
    model: modelName,
    streaming,
    temperature: 0.3,
    // 显式限制内部重试为 1 次，防止遇到 503/429 时后台静默重试导致请求假死
    maxRetries: 1,
  });
}

/**
 * 创建 Gemini Embedding 模型实例（固定与 Chroma 建库保持一致：gemini-embedding-001）
 */
export function createGeminiEmbeddings(): GoogleGenerativeAIEmbeddings {
  const apiKey = assertGeminiApiKey();
  return new GoogleGenerativeAIEmbeddings({
    apiKey,
    model: env.embeddingModel,
  });
}

/**
 * 根据当前选中的主模型，决定遇到 503/429 时的降级备选模型
 */
function pickFallbackModel(primaryModel: GeminiModel): GeminiModel | null {
  if (env.geminiFallbackModel && env.geminiFallbackModel !== primaryModel) {
    return env.geminiFallbackModel;
  }
  // 如果用户主动选了默认备选模型，则另一个可用模型作为兜底
  return primaryModel === 'gemini-3.8-flash'
    ? 'gemini-3.5-flash-lite'
    : 'gemini-3.8-flash';
}

/**
 * 识别是否为 AbortSignal.timeout 触发的请求超时（区别于用户主动点击停止/切页取消）
 */
export function isTimeoutError(err: unknown): boolean {
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    name === 'TimeoutError' ||
    lower.includes('due to timeout') ||
    lower.includes('timed out') ||
    lower.includes('etimedout')
  );
}

/**
 * 识别上游流式解析截断或瞬时网络抖动（如 Gemini SDK 常见的 "Failed to parse stream"）
 */
export function isStreamParseOrNetworkError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    lower.includes('failed to parse stream') ||
    lower.includes('fetch failed') ||
    lower.includes('econnreset') ||
    lower.includes('terminated') ||
    lower.includes('socket') ||
    lower.includes('unexpected end')
  );
}

function isUserAbortError(err: unknown, userSignal?: AbortSignal): boolean {
  if (userSignal?.aborted) return true;
  if (isTimeoutError(err)) return false;
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : String(err);
  return (
    name === 'AbortError' ||
    name === 'GoogleGenerativeAIAbortError' ||
    msg.includes('Request aborted')
  );
}

function isRetryableOverloadError(err: unknown, userSignal?: AbortSignal): boolean {
  if (isUserAbortError(err, userSignal)) return false;
  if (isTimeoutError(err)) return true;
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    lower.includes('503') ||
    lower.includes('429') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('resource exhausted') ||
    lower.includes('service unavailable') ||
    isStreamParseOrNetworkError(err)
  );
}

/**
 * 将底层 Gemini/网络异常格式化为面向用户的清晰中文错误说明
 */
export function formatLLMErrorMessage(err: unknown): string {
  const rawMsg = err instanceof Error ? err.message : String(err);
  if (isTimeoutError(err)) {
    return '上游模型响应超时（当前服务可能较繁忙或网络波动），请稍后重试或切换另一个 Gemini 模型。';
  }
  const lower = rawMsg.toLowerCase();
  if (lower.includes('503') || lower.includes('high demand') || lower.includes('overloaded')) {
    return 'Gemini 上游服务当前高负载繁忙（503），主备模型均暂时不可用，请稍后重试。';
  }
  if (lower.includes('429') || lower.includes('resource exhausted')) {
    return 'API 请求触发频率限流（429），请等待几秒后重试。';
  }
  return rawMsg;
}

/**
 * 公共 Phase 1 流式消费包装器：
 * - 流式中途若因上游网络抖动或超时中断：
 *   1) 已收到足够正文（>= minPartialChars）：保留已生成内容并温馨提示，丝滑进入非流式 Phase 2；
 *   2) 刚起步就中断（< minPartialChars）：抛给外层 runWithFallback 自动切备选模型重试。
 */
export async function consumePhase1Stream(options: {
  stream: AsyncIterable<{ content: unknown }>;
  activeModel: GeminiModel;
  thinkingMessage: string;
  signal?: AbortSignal;
  onThinking?: (message: string) => void;
  onToken: (token: string) => void;
  minPartialChars?: number;
}): Promise<string> {
  const {
    stream,
    activeModel,
    thinkingMessage,
    signal,
    onThinking,
    onToken,
    minPartialChars = 200,
  } = options;

  let fullText = '';
  let notifiedThinking = false;

  try {
    for await (const chunk of stream) {
      if (signal?.aborted) break;

      if (!notifiedThinking && isThinkingChunk(chunk.content)) {
        onThinking?.(thinkingMessage);
        notifiedThinking = true;
      }

      const token = extractChunkText(chunk.content);
      if (token) {
        fullText += token;
        onToken(token);
      }
    }
  } catch (err) {
    if (isUserAbortError(err, signal)) {
      return fullText;
    }

    if (
      (isStreamParseOrNetworkError(err) || isTimeoutError(err)) &&
      fullText.length >= minPartialChars
    ) {
      const reason = err instanceof Error ? err.message : String(err);
      console.warn(
        `[LLM Stream Recover] 模型 [${activeModel}] 在输出 ${fullText.length} 字后发生流中断（${reason}），保留已有内容并继续 Phase 2`,
      );
      const notice =
        '\n\n> ⚠️ 上游流式连接出现短暂抖动，已保留以上分析内容并自动继续生成下方结构化结果。';
      fullText += notice;
      onToken(notice);
      return fullText;
    }

    throw err;
  }

  return fullText;
}

/**
 * 自动降级包装层（类似前端请求拦截器做故障切换）
 * 泛型 <T> 表示“你传进来的任务返回什么类型，我就原样把那种类型返回出去”。
 */
export async function runWithFallback<T>(
  primaryModel: GeminiModel,
  task: (modelName: GeminiModel) => Promise<T>,
  onFallback?: (fromModel: GeminiModel, toModel: GeminiModel) => void,
  userSignal?: AbortSignal,
): Promise<{ result: T; modelUsed: GeminiModel }> {
  try {
    const result = await task(primaryModel);
    return { result, modelUsed: primaryModel };
  } catch (err) {
    const fallbackModel = pickFallbackModel(primaryModel);
    if (!fallbackModel || !isRetryableOverloadError(err, userSignal)) {
      throw err;
    }

    console.warn(
      `[LLM Fallback] 主模型 [${primaryModel}] 暂时繁忙/超时，自动降级为 [${fallbackModel}] 重试...`,
    );
    onFallback?.(primaryModel, fallbackModel);
    const result = await task(fallbackModel);
    return { result, modelUsed: fallbackModel };
  }
}

/**
 * 从 LangChain 流式 chunk.content 中安全提取纯文本
 *
 * 为什么要写这个函数？
 * Gemini 3.x 思考模型或工具调用场景下，chunk.content 可能是数组：
 * [{ type: 'thinking', ... }, { type: 'text', text: '这段才是正文' }]
 * 如果直接拼字符串，前端会出现 [object Object]。
 */
export function extractChunkText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (
          part &&
          typeof part === 'object' &&
          'type' in part &&
          part.type === 'text' &&
          'text' in part
        ) {
          return String(part.text ?? '');
        }
        return '';
      })
      .join('');
  }
  return '';
}

export function isThinkingChunk(content: unknown): boolean {
  return (
    Array.isArray(content) &&
    content.some(
      (part) =>
        part &&
        typeof part === 'object' &&
        'type' in part &&
        part.type === 'thinking',
    )
  );
}

/**
 * 将「客户端断开信号」与「接口超时信号」合并为一个 AbortSignal
 */
export function createTimeoutSignal(
  timeoutMs: number,
  parentSignal?: AbortSignal,
): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!parentSignal) return timeoutSignal;
  return AbortSignal.any([parentSignal, timeoutSignal]);
}
