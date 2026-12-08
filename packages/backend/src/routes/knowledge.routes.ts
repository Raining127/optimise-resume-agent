import fs from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import {
  KnowledgeSearchRequestSchema,
  type KnowledgeSearchResponse,
  type KnowledgeUploadItemResult,
  type KnowledgeUploadResponse,
} from '@resume-agent/shared';
import { env } from '../config/env.js';
import {
  MAX_KNOWLEDGE_BATCH_FILES,
  uploadKnowledgeFiles,
} from '../middleware/upload.middleware.js';
import { parseResumeFile } from '../parsers/index.js';
import {
  deleteKnowledgeDocument,
  getKnowledgeDocumentDetail,
  listKnowledgeDocuments,
  searchSimilarResumes,
  upsertKnowledgeDocument,
} from '../rag/vectorstore.js';
import { decodeUploadFilename } from '../utils/file.utils.js';

export const knowledgeRouter = Router();

function normalizeSafeFilename(rawParam: string): string | null {
  const trimmed = rawParam.trim();
  if (!trimmed || trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('..')) {
    return null;
  }
  return trimmed;
}

/**
 * GET /api/knowledge/list
 * 返回 Chroma 集合中所有已入库简历的聚合统计列表
 */
knowledgeRouter.get('/list', async (_req, res) => {
  const result = await listKnowledgeDocuments();
  res.json(result);
});

/**
 * GET /api/knowledge/document/:filename
 * 查看知识库中某份简历的所有文本分块与拼接全文
 */
knowledgeRouter.get('/document/:filename', async (req, res) => {
  const filename = normalizeSafeFilename(req.params.filename ?? '');
  if (!filename) {
    res.status(400).json({ error: '非法文件名参数' });
    return;
  }

  try {
    const detail = await getKnowledgeDocumentDetail(filename);
    if (!detail) {
      res.status(404).json({ error: `知识库中未找到文档 "${filename}"` });
      return;
    }
    res.json(detail);
  } catch (err) {
    const message = err instanceof Error ? err.message : '读取知识库文档失败';
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/knowledge/upload
 * 批量上传 PDF/DOC/DOCX（单次最多 10 份）→ 解析纯文本 → 智能切块 → Gemini 向量化 → 原子覆盖写入 Chroma
 * 逐文件独立容错，入库后立即清理临时磁盘文件（以 Chroma 为唯一事实来源）
 */
knowledgeRouter.post('/upload', (req, res) => {
  uploadKnowledgeFiles(req, res, async (uploadErr) => {
    if (uploadErr) {
      const msg =
        uploadErr instanceof Error ? uploadErr.message : '批量上传文件失败';
      res.status(400).json({
        error: msg.includes('Too many files')
          ? `单次最多上传 ${MAX_KNOWLEDGE_BATCH_FILES} 份简历文件`
          : msg,
      });
      return;
    }

    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (files.length === 0) {
      res.status(400).json({ error: '请至少选择 1 份 PDF、DOC 或 DOCX 简历文件' });
      return;
    }

    const results: KnowledgeUploadItemResult[] = [];

    for (const file of files) {
      const decodedName = path.basename(decodeUploadFilename(file.originalname));
      try {
        const extractedText = await parseResumeFile(file.path);
        const outcome = await upsertKnowledgeDocument(decodedName, extractedText);
        results.push({
          filename: decodedName,
          status: outcome.status,
          chunkCount: outcome.chunkCount,
          chars: outcome.chars,
          ...(outcome.replacedChunks > 0
            ? { replacedChunks: outcome.replacedChunks }
            : {}),
        });
      } catch (err) {
        results.push({
          filename: decodedName,
          status: 'error',
          error: err instanceof Error ? err.message : '文件解析或向量化入库失败',
        });
      } finally {
        // 以 Chroma 为唯一事实来源：解析入库完成后立刻清理临时上传文件
        await fs.unlink(file.path).catch(() => {});
      }
    }

    const successCount = results.filter((r) => r.status !== 'error').length;
    const errorCount = results.length - successCount;

    const payload: KnowledgeUploadResponse = {
      collection: env.chromaCollection,
      totalFiles: results.length,
      successCount,
      errorCount,
      results,
    };

    res.json(payload);
  });
});

/**
 * DELETE /api/knowledge/document/:filename
 * 按文件名删除知识库中该简历的全部向量块
 */
knowledgeRouter.delete('/document/:filename', async (req, res) => {
  const filename = normalizeSafeFilename(req.params.filename ?? '');
  if (!filename) {
    res.status(400).json({ error: '非法文件名参数' });
    return;
  }

  try {
    const result = await deleteKnowledgeDocument(filename);
    if (result.deletedChunks === 0) {
      res.status(404).json({ error: `知识库中未找到文档 "${filename}"` });
      return;
    }
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : '删除知识库文档失败';
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/knowledge/search
 * 在线 RAG 检索调试台：输入岗位/技能文本，实时查看 Chroma Top-K 命中结果与余弦相似度
 */
knowledgeRouter.post('/search', async (req, res) => {
  const parsed = KnowledgeSearchRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? '检索参数格式错误',
    });
    return;
  }

  const { query, topK } = parsed.data;
  const outcome = await searchSimilarResumes(query, topK);

  const payload: KnowledgeSearchResponse = {
    collection: outcome.collection,
    query,
    hits: outcome.items.map((item) => ({
      filename: item.filename,
      similarity: item.similarity,
      distance: item.distance ?? undefined,
      preview: item.preview,
      content: item.content,
    })),
    ...(outcome.warning ? { warning: outcome.warning } : {}),
  };

  res.json(payload);
});
