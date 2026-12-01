import crypto from 'node:crypto';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import {
  ReviewResultSchema,
  type GeminiModel,
  type RetrievedReference,
  type ReviewResult,
} from '@resume-agent/shared';
import { env } from '../config/env.js';
import {
  createGeminiChat,
  createTimeoutSignal,
  extractChunkText,
  isThinkingChunk,
  runWithFallback,
} from '../config/llm.config.js';
import {
  buildBaseReviewPrompt,
  buildPhase2Prompt,
  PHASE1_SYSTEM_PROMPT,
  PHASE2_SYSTEM_PROMPT,
} from '../prompts/review.prompt.js';
import { searchSimilarResumes } from '../rag/vectorstore.js';

export interface StreamReviewCallbacks {
  signal?: AbortSignal;
  onRetrieved?: (payload: {
    references: RetrievedReference[];
    collection: string;
    warning?: string;
  }) => void;
  onThinking?: (message: string) => void;
  onToken: (token: string) => void;
  onStructured: (result: ReviewResult, modelUsed: GeminiModel) => void;
  onDone: (sessionId: string, modelUsed: GeminiModel) => void;
  onError: (message: string) => void;
}

export interface StreamReviewOptions {
  resumeText: string;
  jobDescription?: string;
  model?: GeminiModel;
  sessionId?: string;
  callbacks: StreamReviewCallbacks;
}

const PHASE_TIMEOUT_MS = 90_000;

/**
 * 简历点评 Agent（两阶段流式策略：RAG 检索 → Phase 1 流式自然语言点评 → Phase 2 结构化评分卡）
 */
export async function streamReviewAgent(options: StreamReviewOptions): Promise<void> {
  const {
    resumeText,
    jobDescription,
    model = env.geminiModel,
    sessionId = crypto.randomUUID(),
    callbacks,
  } = options;

  try {
    // Step 1：RAG 检索同类参考简历
    const ragOutcome = await searchSimilarResumes(resumeText, 5);
    if (callbacks.signal?.aborted) return;

    callbacks.onRetrieved?.({
      references: ragOutcome.items.map(({ filename, similarity, preview }) => ({
        filename,
        similarity,
        preview,
      })),
      collection: ragOutcome.collection,
      warning: ragOutcome.warning,
    });

    const basePrompt = buildBaseReviewPrompt({
      resumeText,
      references: ragOutcome.items,
      jobDescription,
    });

    // Step 2：Phase 1 — 流式自然语言点评（让用户 1~2 秒就能开始阅读）
    const phase1 = await runWithFallback(
      model,
      async (activeModel) => {
        const streamLLM = createGeminiChat(true, activeModel);
        const stream = await streamLLM.stream(
          [
            new SystemMessage(PHASE1_SYSTEM_PROMPT),
            new HumanMessage(basePrompt),
          ],
          { signal: createTimeoutSignal(PHASE_TIMEOUT_MS, callbacks.signal) },
        );

        let fullText = '';
        let notifiedThinking = false;

        for await (const chunk of stream) {
          if (callbacks.signal?.aborted) break;

          if (!notifiedThinking && isThinkingChunk(chunk.content)) {
            callbacks.onThinking?.(`模型 [${activeModel}] 正在深度分析简历...`);
            notifiedThinking = true;
          }

          const token = extractChunkText(chunk.content);
          if (token) {
            fullText += token;
            callbacks.onToken(token);
          }
        }
        return fullText;
      },
      (fromModel, toModel) => {
        callbacks.onThinking?.(
          `主模型 [${fromModel}] 暂时繁忙，已自动切换至备选模型 [${toModel}]...`,
        );
      },
    );

    if (callbacks.signal?.aborted) return;

    // Step 3：Phase 2 — 结构化评分卡（把 Phase 1 点评要点喂给 Phase 2，避免文字与分数自相矛盾）
    callbacks.onThinking?.('点评正文已完成，正在生成结构化多维评分卡...');

    const phase2Prompt = buildPhase2Prompt(basePrompt, phase1.result);
    const phase2 = await runWithFallback(
      phase1.modelUsed,
      async (activeModel) => {
        const structuredLLM = createGeminiChat(false, activeModel).withStructuredOutput(
          ReviewResultSchema,
        );
        const rawResult = await structuredLLM.invoke(
          [
            new SystemMessage(PHASE2_SYSTEM_PROMPT),
            new HumanMessage(phase2Prompt),
          ],
          { signal: createTimeoutSignal(PHASE_TIMEOUT_MS, callbacks.signal) },
        );
        // 二次运行时校验，既确保 LLM 返回严格符合 Schema，又让 TypeScript 精确推导为 ReviewResult
        return ReviewResultSchema.parse(rawResult);
      },
      (fromModel, toModel) => {
        callbacks.onThinking?.(
          `生成评分卡时 [${fromModel}] 繁忙，已自动切换至 [${toModel}]...`,
        );
      },
    );

    if (callbacks.signal?.aborted) return;

    callbacks.onStructured(phase2.result, phase2.modelUsed);
    callbacks.onDone(sessionId, phase2.modelUsed);
  } catch (err) {
    if (callbacks.signal?.aborted) {
      return;
    }
    const rawMsg = err instanceof Error ? err.message : String(err);
    console.error('[ReviewAgent] 执行失败:', err);
    callbacks.onError(`简历点评失败：${rawMsg}`);
  }
}
