import { z } from 'zod';
import { GeminiModelSchema } from './api.schema.js';

/**
 * 简历点评请求体 Schema（POST /api/review/stream）
 * fileId 和 resumeText 二选一，优先使用 resumeText
 */
export const ReviewRequestSchema = z
  .object({
    fileId: z.string().trim().min(1).optional().describe('上传简历后获得的 fileId'),
    resumeText: z.string().trim().min(1).optional().describe('直接传入的简历纯文本'),
    sessionId: z.string().trim().optional().describe('可选，会话追踪 ID'),
    model: GeminiModelSchema.optional().describe('可选，指定本次点评使用的 Gemini 模型'),
    jobDescription: z.string().trim().optional().describe('可选，目标岗位 JD 描述'),
  })
  .refine((data) => Boolean(data.fileId || data.resumeText), {
    message: '请先上传简历文件或输入简历文本内容',
  });

export type ReviewRequest = z.infer<typeof ReviewRequestSchema>;

/**
 * 简历点评结构化输出 Schema（Phase 2：传给 Gemini withStructuredOutput）
 *
 * 注意：
 * - Gemini Structured Output（OpenAPI 3.0 Protobuf）不支持 .nullable() 叠加，
 *   因此可选字段只写 .optional()，禁止写 .nullable().optional()！
 * - 每个关键字段的 .describe() 会直接作为提示发给大模型，指导它准确填写字段。
 */
export const ReviewResultSchema = z.object({
  overallScore: z
    .number()
    .min(0)
    .max(100)
    .describe('简历综合评分（0-100 的整数），由四个维度综合加权得出'),
  sections: z
    .object({
      completeness: z
        .number()
        .min(0)
        .max(100)
        .describe('完整性评分（0-100）：联系方式、个人总结、教育、经历、项目、技能等模块是否齐全'),
      clarity: z
        .number()
        .min(0)
        .max(100)
        .describe('清晰度评分（0-100）：排版层次、逻辑结构与文字表达是否清晰易读'),
      impact: z
        .number()
        .min(0)
        .max(100)
        .describe('影响力评分（0-100）：工作与项目成果是否有数据量化、是否突出个人核心贡献'),
      atsCompatibility: z
        .number()
        .min(0)
        .max(100)
        .describe('ATS 兼容性评分（0-100）：岗位关键词覆盖率、技术栈规范度及机器解析友好度'),
    })
    .describe('四个核心维度的细分评分'),
  strengths: z
    .array(z.string())
    .describe('3-5 条核心优势，简明扼要、有据可依'),
  weaknesses: z
    .array(z.string())
    .describe('3-5 条主要不足，指出具体缺失或薄弱之处'),
  missingKeywords: z
    .array(z.string())
    .describe('缺失的岗位关键词列表，精炼返回 3-8 个具体技术或业务关键词；无缺失时返回空数组'),
  suggestions: z
    .array(
      z.object({
        priority: z
          .enum(['high', 'medium', 'low'])
          .describe('修改优先级：high（必须优先改）、medium（建议优化）、low（锦上添花）'),
        section: z
          .string()
          .describe('所属简历模块，例如：个人总结、工作经历、项目经历、技能清单'),
        suggestion: z
          .string()
          .describe('具体、可落地的修改建议'),
        example: z
          .string()
          .optional()
          .describe('可选，修改后的参考示例句子（尽量带量化指标或 STAR 结构）'),
      }),
    )
    .describe('按优先级排列的具体修改建议列表（3-6 条）'),
  comparativeInsights: z
    .string()
    .describe('与知识库中同岗位参考简历对比后的具体洞察；若未命中参考简历，则基于同岗位行业标杆给出对比分析'),
  summary: z
    .string()
    .describe('1-2 句总体评价，高度概括简历当前水平与最核心的提分方向'),
});

export type ReviewResult = z.infer<typeof ReviewResultSchema>;
