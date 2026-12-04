import crypto from 'node:crypto';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import {
  OptimizeResultSchema,
  type GeminiModel,
  type OptimizeResult,
  type RetrievedReference,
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
  buildBaseOptimizePrompt,
  buildOptimizePhase2Prompt,
  OPTIMIZE_PHASE1_SYSTEM_PROMPT,
  OPTIMIZE_PHASE2_SYSTEM_PROMPT,
} from '../prompts/optimize.prompt.js';
import { searchSimilarResumes } from '../rag/vectorstore.js';

export interface StreamOptimizeCallbacks {
  signal?: AbortSignal;
  onRetrieved?: (payload: {
    references: RetrievedReference[];
    collection: string;
    warning?: string;
  }) => void;
  onThinking?: (message: string) => void;
  onToken: (token: string) => void;
  onStructured: (result: OptimizeResult, modelUsed: GeminiModel) => void;
  onDone: (sessionId: string, modelUsed: GeminiModel) => void;
  onError: (message: string) => void;
}

export interface StreamOptimizeOptions {
  resumeText: string;
  jobDescription?: string;
  model?: GeminiModel;
  sessionId?: string;
  callbacks: StreamOptimizeCallbacks;
}

const PHASE_TIMEOUT_MS = 90_000;

/**
 * 简历优化 Agent（两阶段流式策略：RAG 检索 → Phase 1 流式精修思路 → Phase 2 逐段 Diff 改写清单）
 */
export async function streamOptimizeAgent(options: StreamOptimizeOptions): Promise<void> {
  const {
    resumeText,
    jobDescription,
    model = env.geminiModel,
    sessionId = crypto.randomUUID(),
    callbacks,
  } = options;

  try {
    // Step 1：RAG 检索同岗位参考简历标杆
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

    const basePrompt = buildBaseOptimizePrompt({
      resumeText,
      references: ragOutcome.items,
      jobDescription,
    });

    // Step 2：Phase 1 — 流式输出自然语言优化思路（1~2 秒内先让用户看到改写方向）
    const phase1 = await runWithFallback(
      model,
      async (activeModel) => {
        const streamLLM = createGeminiChat(true, activeModel);
        const stream = await streamLLM.stream(
          [
            new SystemMessage(OPTIMIZE_PHASE1_SYSTEM_PROMPT),
            new HumanMessage(basePrompt),
          ],
          { signal: createTimeoutSignal(PHASE_TIMEOUT_MS, callbacks.signal) },
        );

        let fullText = '';
        let notifiedThinking = false;

        for await (const chunk of stream) {
          if (callbacks.signal?.aborted) break;

          if (!notifiedThinking && isThinkingChunk(chunk.content)) {
            callbacks.onThinking?.(`模型 [${activeModel}] 正在拆解简历并构思逐段改写方案...`);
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

    // Step 3：Phase 2 — 结构化输出逐段 Diff 改写清单与 ATS 关键词（喂入 Phase 1 保持一致）
    callbacks.onThinking?.('优化思路已生成，正在整理逐段「原文 vs 改写」对比卡片...');

    const phase2Prompt = buildOptimizePhase2Prompt(basePrompt, phase1.result);
    const phase2 = await runWithFallback(
      phase1.modelUsed,
      async (activeModel) => {
        const structuredLLM = createGeminiChat(false, activeModel).withStructuredOutput(
          OptimizeResultSchema,
        );
        const rawResult = await structuredLLM.invoke(
          [
            new SystemMessage(OPTIMIZE_PHASE2_SYSTEM_PROMPT),
            new HumanMessage(phase2Prompt),
          ],
          { signal: createTimeoutSignal(PHASE_TIMEOUT_MS, callbacks.signal) },
        );
        return OptimizeResultSchema.parse(rawResult);
      },
      (fromModel, toModel) => {
        callbacks.onThinking?.(
          `整理对比清单时 [${fromModel}] 繁忙，已自动切换至 [${toModel}]...`,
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
    console.error('[OptimizeAgent] 执行失败:', err);
    callbacks.onError(`简历优化失败：${rawMsg}`);
  }
}
