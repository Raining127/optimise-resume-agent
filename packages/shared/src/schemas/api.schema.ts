import { z } from 'zod';

/**
 * 支持的 Gemini 对话模型枚举
 *
 * 约定：
 * - gemini-3.8-flash：标准主模型，质量优先
 * - gemini-3.5-flash-lite：轻量高速模型，主模型遇 503/429 时自动降级
 * - 禁止使用已下线的 gemini-2.5-flash
 */
export const GeminiModelSchema = z.enum([
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
]);

// z.infer<typeof X> 是 Zod 提供的类型推导工具：
// 类似把一份运行时校验规则自动翻译成 TypeScript 类型，省去手写重复 interface
export type GeminiModel = z.infer<typeof GeminiModelSchema>;

export interface ModelOption {
  id: GeminiModel;
  label: string;
  description: string;
}

export const MODEL_OPTIONS: readonly ModelOption[] = [
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    description: '标准主模型 · 点评深度与结构化质量优先（繁忙时自动降级）',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    description: '极速轻量模型 · 响应快、高并发稳定，适合高频调试',
  },
] as const;

/**
 * 简历文件上传接口响应（POST /api/upload/resume）
 */
export const UploadResumeResponseSchema = z.object({
  fileId: z.string().describe('服务端生成的唯一文件标识 UUID'),
  filename: z.string().describe('原始文件名'),
  size: z.number().describe('文件大小（字节）'),
  extractedText: z.string().describe('从 PDF/DOCX 中解析出的纯文本内容'),
});

export type UploadResumeResponse = z.infer<typeof UploadResumeResponseSchema>;

/**
 * RAG 检索命中的单条参考简历摘要（用于前端可观测性展示）
 */
export const RetrievedReferenceSchema = z.object({
  filename: z.string().describe('参考简历来源文件名'),
  similarity: z.number().optional().describe('余弦相似度（0~1，越高越相似）'),
  preview: z.string().describe('命中的文本片段预览'),
});

export type RetrievedReference = z.infer<typeof RetrievedReferenceSchema>;

/**
 * SSE 事件类型枚举（后端推送 → 前端 useSSE 监听）
 */
export type SSEEventType =
  | 'retrieved'
  | 'thinking'
  | 'token'
  | 'structured'
  | 'done'
  | 'error';

export interface SSERetrievedPayload {
  references: RetrievedReference[];
  collection: string;
  warning?: string;
}

export interface SSEThinkingPayload {
  message: string;
}

export interface SSETokenPayload {
  content: string;
}

export interface SSEStructuredPayload<T = unknown> {
  result: T;
  modelUsed?: string;
}

export interface SSEDonePayload {
  sessionId: string;
  modelUsed?: string;
}

export interface SSEErrorPayload {
  message: string;
}
