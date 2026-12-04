import { z } from 'zod';
import { GeminiModelSchema } from './api.schema.js';

/**
 * 简历优化请求体 Schema（POST /api/optimize/stream）
 * fileId 和 resumeText 二选一，优先使用 resumeText
 */
export const OptimizeRequestSchema = z
  .object({
    fileId: z.string().trim().min(1).optional().describe('上传简历后获得的 fileId'),
    resumeText: z.string().trim().min(1).optional().describe('直接传入的简历纯文本'),
    sessionId: z.string().trim().optional().describe('可选，会话追踪 ID'),
    model: GeminiModelSchema.optional().describe('可选，指定本次优化使用的 Gemini 模型'),
    jobDescription: z.string().trim().optional().describe('可选，目标岗位 JD 描述'),
  })
  .refine((data) => Boolean(data.fileId || data.resumeText), {
    message: '请先上传简历文件或输入简历文本内容',
  });

export type OptimizeRequest = z.infer<typeof OptimizeRequestSchema>;

/**
 * 单条逐段改写建议 Schema
 */
export const OptimizeItemSchema = z.object({
  section: z
    .string()
    .describe('所属简历模块，例如：个人总结、工作经历、项目经历、技能清单、教育背景'),
  original: z
    .string()
    .describe(
      '简历中真实存在的原句或原段落摘要；若为建议新增原本缺失的模块（如个人总结），统一填写“[当前简历缺失此项]”',
    ),
  suggested: z
    .string()
    .describe(
      '优化改写后的成品文本，可直接复制到简历中使用；严禁虚构不存在的业绩数字，需要求职者补充量化指标处用“[待补充: 例如 XX%]”标注',
    ),
  reason: z
    .string()
    .describe('改写理由：说明原句痛点以及新写法如何提升 STAR 结构、成果影响力或 ATS 匹配度'),
  priority: z
    .enum(['high', 'medium', 'low'])
    .describe('优化优先级：high（直接影响初筛/面试转化）、medium（显著加分）、low（润色完善）'),
  changeType: z
    .enum(['quantify', 'keyword', 'rewrite', 'add_section'])
    .describe('改写类型：quantify（量化成果（补充数据指标、突出业务影响））、keyword（关键词补充（植入 JD / ATS 核心技术与业务词））、rewrite（表达精简（改写为 STAR 结构、强化动词与逻辑））、add_section（补充模块（原简历缺失该模块，例如缺个人总结））'),
});

export type OptimizeItem = z.infer<typeof OptimizeItemSchema>;

/**
 * 简历优化结构化输出 Schema（Phase 2：传给 Gemini withStructuredOutput）
 *
 * 注意：
 * - Gemini Structured Output 不支持 .nullable() 叠加，可选字段只能写 .optional()；
 * - 数组字段全部设为必填（无数据时返回空数组 []），降低前端判空心智。
 */
export const OptimizeResultSchema = z.object({
  items: z
    .array(OptimizeItemSchema)
    .describe('4-8 条按优先级排序的逐段改写建议（先 high 再 medium 再 low）'),
  atsKeywords: z
    .array(z.string())
    .describe('建议补充或强化的 5-10 个核心 ATS 岗位/技术关键词（精炼词条，无则返回空数组）'),
  overallAdvice: z
    .string()
    .describe('2-3 句整体优化策略总结，指出整份简历改写后的核心提分抓手'),
});

export type OptimizeResult = z.infer<typeof OptimizeResultSchema>;
