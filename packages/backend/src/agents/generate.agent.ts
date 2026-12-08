import crypto from 'node:crypto';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import {
  ResumeSchema,
  type GeminiModel,
  type GenerateRequest,
  type Resume,
  type RetrievedReference,
} from '@resume-agent/shared';
import { env } from '../config/env.js';
import {
  consumePhase1Stream,
  createGeminiChat,
  createTimeoutSignal,
  formatLLMErrorMessage,
  runWithFallback,
} from '../config/llm.config.js';
import {
  buildBaseGeneratePrompt,
  buildGeneratePhase1SystemPrompt,
  buildGeneratePhase2Prompt,
  buildGeneratePhase2SystemPrompt,
  buildGenerateRagQuery,
} from '../prompts/generate.prompt.js';
import { searchSimilarResumes } from '../rag/vectorstore.js';

export interface StreamGenerateCallbacks {
  signal?: AbortSignal;
  onRetrieved?: (payload: {
    references: RetrievedReference[];
    collection: string;
    warning?: string;
  }) => void;
  onThinking?: (message: string) => void;
  onToken: (token: string) => void;
  onStructured: (result: Resume, modelUsed: GeminiModel) => void;
  onDone: (sessionId: string, modelUsed: GeminiModel) => void;
  onError: (message: string) => void;
}

export interface StreamGenerateOptions {
  request: GenerateRequest;
  callbacks: StreamGenerateCallbacks;
}

const PHASE1_TIMEOUT_MS = 90_000;
const PHASE2_TIMEOUT_MS = 60_000;

/**
 * 简历生成 Agent（两阶段流式策略：RAG 检索同岗位标杆 → Phase 1 流式写作策略 → Phase 2 结构化 ResumeSchema）
 */
export async function streamGenerateAgent(options: StreamGenerateOptions): Promise<void> {
  const { request, callbacks } = options;
  const model = request.model ?? env.geminiModel;
  const sessionId = request.sessionId || crypto.randomUUID();
  const language = request.language;

  try {
    // Step 1：构造复合查询，从 Chroma 检索 Top-5 同岗位高分简历片段
    const ragQuery = buildGenerateRagQuery(request);
    const ragOutcome = await searchSimilarResumes(ragQuery, 5);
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

    const basePrompt = buildBaseGeneratePrompt({
      request,
      references: ragOutcome.items,
    });

    // Step 2：Phase 1 — 流式输出「简历写作策略与 JD 匹配思路」
    const phase1 = await runWithFallback(
      model,
      async (activeModel) => {
        const streamLLM = createGeminiChat(true, activeModel);
        const stream = await streamLLM.stream(
          [
            new SystemMessage(buildGeneratePhase1SystemPrompt(language)),
            new HumanMessage(basePrompt),
          ],
          { signal: createTimeoutSignal(PHASE1_TIMEOUT_MS, callbacks.signal) },
        );

        return consumePhase1Stream({
          stream,
          activeModel,
          thinkingMessage: `模型 [${activeModel}] 正在分析目标岗位与原始经历，构思简历写作策略...`,
          signal: callbacks.signal,
          onThinking: callbacks.onThinking,
          onToken: callbacks.onToken,
        });
      },
      (fromModel, toModel) => {
        callbacks.onThinking?.(
          `主模型 [${fromModel}] 暂时繁忙或超时，已自动切换至备选模型 [${toModel}]...`,
        );
      },
      callbacks.signal,
    );

    if (callbacks.signal?.aborted) return;

    // Step 3：Phase 2 — 结构化生成成品简历（严格遵循 ResumeSchema）
    callbacks.onThinking?.(
      language === 'en'
        ? '写作策略已生成，正在按英文专业规范排布结构化简历...'
        : '写作策略已生成，正在整理可排版导出的结构化成品简历...',
    );

    const phase2Prompt = buildGeneratePhase2Prompt(basePrompt, phase1.result, language);
    const phase2 = await runWithFallback(
      phase1.modelUsed,
      async (activeModel) => {
        const structuredLLM = createGeminiChat(false, activeModel).withStructuredOutput(
          ResumeSchema,
        );
        const rawResult = await structuredLLM.invoke(
          [
            new SystemMessage(buildGeneratePhase2SystemPrompt(language)),
            new HumanMessage(phase2Prompt),
          ],
          { signal: createTimeoutSignal(PHASE2_TIMEOUT_MS, callbacks.signal) },
        );
        return ResumeSchema.parse(rawResult);
      },
      (fromModel, toModel) => {
        callbacks.onThinking?.(
          `生成结构化简历时 [${fromModel}] 繁忙或超时，已自动切换至 [${toModel}] 重试...`,
        );
      },
      callbacks.signal,
    );

    if (callbacks.signal?.aborted) return;

    callbacks.onStructured(phase2.result, phase2.modelUsed);
    callbacks.onDone(sessionId, phase2.modelUsed);
  } catch (err) {
    if (callbacks.signal?.aborted) {
      return;
    }
    console.error('[GenerateAgent] 执行失败:', err);
    callbacks.onError(`简历生成失败：${formatLLMErrorMessage(err)}`);
  }
}
