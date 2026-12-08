import { z } from 'zod';

/**
 * 知识库按 filename 聚合后的单份简历概览
 */
export const KnowledgeDocSummarySchema = z.object({
  filename: z.string().describe('简历文件名（Chroma 集合内按此聚合文档分块）'),
  ext: z.string().describe('文件扩展名，如 pdf、docx、doc'),
  chunkCount: z.number().int().nonnegative().describe('该简历切分后的向量文本块数量'),
  totalChars: z.number().int().nonnegative().describe('所有文本块的累计字符数'),
  preview: z.string().describe('首块文本摘要预览'),
  uploadedAt: z.string().optional().describe('最近一次入库时间（ISO 字符串，历史数据可能为空）'),
});

export type KnowledgeDocSummary = z.infer<typeof KnowledgeDocSummarySchema>;

/**
 * GET /api/knowledge/list 响应结构
 */
export const KnowledgeListResponseSchema = z.object({
  collection: z.string().describe('当前连接的 Chroma 集合名称'),
  connected: z.boolean().describe('Chroma 服务是否正常连通'),
  totalDocuments: z.number().int().nonnegative().describe('聚合后的简历份数'),
  totalChunks: z.number().int().nonnegative().describe('集合内总文本块数'),
  documents: z.array(KnowledgeDocSummarySchema).describe('按入库时间或文件名排序的简历列表'),
  warning: z.string().optional().describe('Chroma 未连接或降级时的提示信息'),
});

export type KnowledgeListResponse = z.infer<typeof KnowledgeListResponseSchema>;

/**
 * 单个知识库文本块
 */
export const KnowledgeChunkSchema = z.object({
  id: z.string().describe('Chroma 内部块 ID'),
  chunkIndex: z.number().int().nonnegative().describe('该块在当前简历中的顺序编号（从 0 开始）'),
  content: z.string().describe('该文本块正文内容'),
  chars: z.number().int().nonnegative().describe('该文本块字符数'),
});

export type KnowledgeChunk = z.infer<typeof KnowledgeChunkSchema>;

/**
 * GET /api/knowledge/document/:filename 响应结构
 */
export const KnowledgeDocumentDetailSchema = z.object({
  filename: z.string().describe('简历文件名'),
  ext: z.string().describe('文件扩展名'),
  chunkCount: z.number().int().nonnegative().describe('分块总数'),
  totalChars: z.number().int().nonnegative().describe('总字符数'),
  uploadedAt: z.string().optional().describe('最近入库时间'),
  chunks: z.array(KnowledgeChunkSchema).describe('按顺序排列的文本分块列表'),
  fullText: z.string().describe('按分块顺序合并后的纯文本，可用于一键送去点评或优化'),
});

export type KnowledgeDocumentDetail = z.infer<typeof KnowledgeDocumentDetailSchema>;

/**
 * 批量上传入库：单个文件的处理结果明细
 */
export const KnowledgeUploadItemResultSchema = z.object({
  filename: z.string().describe('原始文件名'),
  status: z
    .enum(['created', 'replaced', 'error'])
    .describe('入库状态：created 新建入库、replaced 同名覆盖更新、error 处理失败'),
  chunkCount: z.number().int().nonnegative().optional().describe('成功写入的文本块数量'),
  chars: z.number().int().nonnegative().optional().describe('解析提取出的原文总字符数'),
  replacedChunks: z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe('若为覆盖更新，此前删除的旧文本块数量'),
  error: z.string().optional().describe('失败原因说明'),
});

export type KnowledgeUploadItemResult = z.infer<typeof KnowledgeUploadItemResultSchema>;

/**
 * POST /api/knowledge/upload 批量入库响应结构
 */
export const KnowledgeUploadResponseSchema = z.object({
  collection: z.string().describe('写入的目标 Chroma 集合名'),
  totalFiles: z.number().int().nonnegative().describe('本次上传的文件总数'),
  successCount: z.number().int().nonnegative().describe('成功入库（含覆盖更新）的文件数'),
  errorCount: z.number().int().nonnegative().describe('解析或入库失败的文件数'),
  results: z.array(KnowledgeUploadItemResultSchema).describe('逐文件入库明细列表'),
});

export type KnowledgeUploadResponse = z.infer<typeof KnowledgeUploadResponseSchema>;

/**
 * DELETE /api/knowledge/document/:filename 删除响应结构
 */
export const KnowledgeDeleteResponseSchema = z.object({
  filename: z.string().describe('被删除的简历文件名'),
  deletedChunks: z.number().int().nonnegative().describe('实际删除的向量文本块数量'),
  collection: z.string().describe('操作的 Chroma 集合名'),
});

export type KnowledgeDeleteResponse = z.infer<typeof KnowledgeDeleteResponseSchema>;

/**
 * POST /api/knowledge/search 在线 RAG 检索调试请求
 */
export const KnowledgeSearchRequestSchema = z.object({
  query: z
    .string()
    .trim()
    .min(2, '请输入至少 2 个字的岗位、技能或简历片段')
    .max(2000, '检索内容最长不超过 2000 字')
    .describe('用于向量相似度检索的查询文本'),
  topK: z
    .number()
    .int()
    .min(1, 'Top-K 至少为 1')
    .max(12, 'Top-K 最多为 12')
    .default(5)
    .describe('返回最相似的前 K 条简历片段'),
});

export type KnowledgeSearchRequest = z.infer<typeof KnowledgeSearchRequestSchema>;

/**
 * 在线 RAG 检索单条命中结果
 */
export const KnowledgeSearchHitSchema = z.object({
  filename: z.string().describe('命中的简历文件名'),
  similarity: z.number().min(0).max(1).optional().describe('余弦相似度（1 - distance，越接近 1 越相似）'),
  distance: z.number().optional().describe('Chroma 返回的原始余弦距离'),
  preview: z.string().describe('命中片段摘要'),
  content: z.string().describe('命中文本块完整内容'),
});

export type KnowledgeSearchHit = z.infer<typeof KnowledgeSearchHitSchema>;

/**
 * POST /api/knowledge/search 响应结构
 */
export const KnowledgeSearchResponseSchema = z.object({
  collection: z.string().describe('检索的 Chroma 集合名'),
  query: z.string().describe('实际执行的检索文本'),
  hits: z.array(KnowledgeSearchHitSchema).describe('按相似度从高到低排列的命中片段'),
  warning: z.string().optional().describe('检索降级或异常提示'),
});

export type KnowledgeSearchResponse = z.infer<typeof KnowledgeSearchResponseSchema>;
