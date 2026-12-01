import 'dotenv/config';
import { ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings } from '@langchain/google-genai';
import { z } from 'zod';

/**
 * 环境变量与模型工厂
 * 对应原项目文档中的 packages/backend/src/config/env.ts 和 llm.config.ts
 */
export const config = {
  geminiApiKey: process.env.GEMINI_API_KEY ?? '',
  geminiModel: process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite',
  fallbackModel: process.env.GEMINI_FALLBACK_MODEL ?? 'gemini-3.8-flash',
  embeddingModel: process.env.GEMINI_EMBEDDING_MODEL ?? 'gemini-embedding-001',
  chromaHost: process.env.CHROMA_HOST ?? 'localhost',
  chromaPort: Number(process.env.CHROMA_PORT ?? 8000),
  rebuildLimit: Number(process.env.REBUILD_LIMIT ?? 60),
  sourceCollection: 'resume-knowledge-base', // 原目录 chroma/ 里已有的 OpenAI 向量集合
  geminiCollection: 'resume-kb-gemini',      // 我们用 Gemini Embedding 新建的集合（不破坏原数据）
};

export function assertApiKey(): string {
  if (!config.geminiApiKey || config.geminiApiKey === 'your_gemini_api_key_here') {
    console.error('\n❌ 请先在 demo-step1/.env 中填入你的 GEMINI_API_KEY！');
    console.error('   获取地址: https://aistudio.google.com/apikey\n');
    process.exit(1);
  }
  return config.geminiApiKey;
}

/**
 * 创建 Gemini 对话模型实例
 * @param streaming 是否开启流式输出（Phase 1 用 true，Phase 2 结构化输出用 false）
 */
export function createGeminiChat(streaming = true, modelName = config.geminiModel) {
  const apiKey = assertApiKey();
  return new ChatGoogleGenerativeAI({
    apiKey,
    model: modelName,
    streaming,
    temperature: 0.3,
    // 降低重试次数，避免遇到 429/503 时在后台静默重试几分钟无任何提示
    maxRetries: 1,
  });
}

/**
 * 生产级 Agent 常用容错模式：主模型遇到 503 繁忙/429 限流时，自动切换备选模型
 */
export async function runWithFallback<T>(
  fn: (modelName: string) => Promise<T>,
): Promise<T> {
  try {
    return await fn(config.geminiModel);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const shouldFallback =
      config.fallbackModel &&
      config.fallbackModel !== config.geminiModel &&
      (msg.includes('503') || msg.includes('429') || msg.includes('high demand'));
    if (!shouldFallback) throw err;

    console.warn(`\n⚠️ 主模型 [${config.geminiModel}] 暂时繁忙，自动切换备选模型 [${config.fallbackModel}] 重试...\n`);
    return await fn(config.fallbackModel);
  }
}

/**
 * 从 LangChain 流式 chunk.content 中提取可打印的纯文本
 * Gemini 3.x 思考模型有时会返回内容块数组 [{ type: 'thinking', ... }, { type: 'text', text: '...' }]
 */
export function extractChunkText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object' && 'type' in part && part.type === 'text' && 'text' in part) {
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
    content.some((part) => part && typeof part === 'object' && 'type' in part && part.type === 'thinking')
  );
}

/**
 * 创建 Gemini 向量模型实例（用于 RAG 检索与入库）
 */
export function createGeminiEmbeddings() {
  const apiKey = assertApiKey();
  return new GoogleGenerativeAIEmbeddings({
    apiKey,
    model: config.embeddingModel,
  });
}

/**
 * 简历点评结果 Schema（完全对齐 doc/SCORING.md 和 doc/API.md）
 *
 * 💡 跨模型避坑对比：
 * - OpenAI Structured Outputs（见 doc/PITFALLS.md #13）要求可选字段写 .nullable().optional()
 * - Gemini response_schema（OpenAPI 3.0 Protobuf）不支持 JSON Schema 的 type: ["string", "null"] 数组写法，
 *   因此这里用 .optional() 即可，不要叠加 .nullable()！
 */
export const ReviewResultSchema = z.object({
  overallScore: z.number().min(0).max(100).describe('综合评分，0-100'),
  sections: z.object({
    completeness: z.number().min(0).max(100).describe('完整性评分，0-100'),
    clarity: z.number().min(0).max(100).describe('清晰度评分，0-100'),
    impact: z.number().min(0).max(100).describe('影响力与量化程度评分，0-100'),
    atsCompatibility: z.number().min(0).max(100).describe('ATS 关键词兼容性评分，0-100'),
  }),
  strengths: z.array(z.string()).describe('3-5 条核心优势'),
  weaknesses: z.array(z.string()).describe('3-5 条主要不足'),
  suggestions: z.array(
    z.object({
      priority: z.enum(['high', 'medium', 'low']).describe('优先级'),
      section: z.string().describe('所属简历模块'),
      suggestion: z.string().describe('具体修改建议'),
      example: z.string().optional().describe('修改后的参考示例'),
    }),
  ),
  comparativeInsights: z.string().describe('与同岗位优秀简历对比后的洞察'),
  summary: z.string().describe('1-2 句总体评价'),
});

export type ReviewResult = z.infer<typeof ReviewResultSchema>;
