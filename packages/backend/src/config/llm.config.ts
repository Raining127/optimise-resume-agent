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

function isRetryableOverloadError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    lower.includes('503') ||
    lower.includes('429') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('resource exhausted') ||
    lower.includes('service unavailable')
  );
}

/**
 * 自动降级包装层（类似前端请求拦截器做故障切换）
 * 泛型 <T> 表示“你传进来的任务返回什么类型，我就原样把那种类型返回出去”。
 */
export async function runWithFallback<T>(
  primaryModel: GeminiModel,
  task: (modelName: GeminiModel) => Promise<T>,
  onFallback?: (fromModel: GeminiModel, toModel: GeminiModel) => void,
): Promise<{ result: T; modelUsed: GeminiModel }> {
  try {
    const result = await task(primaryModel);
    return { result, modelUsed: primaryModel };
  } catch (err) {
    const fallbackModel = pickFallbackModel(primaryModel);
    if (!fallbackModel || !isRetryableOverloadError(err)) {
      throw err;
    }

    console.warn(
      `[LLM Fallback] 主模型 [${primaryModel}] 暂时繁忙/限流，自动降级为 [${fallbackModel}] 重试...`,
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
