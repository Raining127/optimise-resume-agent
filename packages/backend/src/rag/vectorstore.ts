import crypto from 'node:crypto';
import path from 'node:path';
import { ChromaClient } from 'chromadb';
import type {
  KnowledgeChunk,
  KnowledgeDeleteResponse,
  KnowledgeDocSummary,
  KnowledgeDocumentDetail,
  KnowledgeListResponse,
  RetrievedReference,
} from '@resume-agent/shared';
import { env } from '../config/env.js';
import { createGeminiEmbeddings } from '../config/llm.config.js';

export interface SearchResumeItem extends RetrievedReference {
  content: string;
  distance: number | null;
}

export interface SearchResumesOutcome {
  items: SearchResumeItem[];
  collection: string;
  warning?: string;
}

function createChromaClient(): ChromaClient {
  // 直接使用原生 chromadb v3 JS 客户端，绕过 LangChain Chroma 包装器（避免 v1/v2 API 422 冲突）
  return new ChromaClient({
    host: env.chromaHost,
    port: env.chromaPort,
  });
}

/**
 * 清洗 Chroma metadata：Chroma 仅支持 string | number | boolean，过滤 null/undefined 和嵌套对象
 */
export function sanitizeMetadata(
  meta: Record<string, unknown>,
): Record<string, string | number | boolean> {
  const cleaned: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (value === null || value === undefined) continue;
    if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean'
    ) {
      cleaned[key] = value;
    } else {
      cleaned[key] = String(value);
    }
  }
  return cleaned;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label}超时（>${timeoutMs}ms）`));
    }, timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/**
 * 探测 Chroma 服务与 resume-kb-gemini 集合状态（用于 /api/health 诊断，限时 2.5 秒防止阻塞健康检查）
 */
export async function checkChromaStatus(): Promise<{
  connected: boolean;
  collection: string;
  count?: number;
  error?: string;
}> {
  try {
    const client = createChromaClient();
    const count = await withTimeout(
      (async () => {
        const col = await client.getCollection({ name: env.chromaCollection });
        return col.count();
      })(),
      2500,
      'Chroma 探活',
    );
    return {
      connected: true,
      collection: env.chromaCollection,
      count,
    };
  } catch (err) {
    return {
      connected: false,
      collection: env.chromaCollection,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * 在线 RAG 检索：用 gemini-embedding-001 把待点评简历转成向量，在 Chroma 集合中按余弦相似度检索 Top-K 片段
 */
export async function searchSimilarResumes(
  resumeText: string,
  k = 5,
): Promise<SearchResumesOutcome> {
  const client = createChromaClient();

  try {
    // 若集合不存在时主动提示，避免误建空集合掩盖问题（加超时保护，防止 Chroma 未启动时卡住主流程）
    const col = await withTimeout(
      client.getCollection({ name: env.chromaCollection }),
      4000,
      '连接 Chroma 集合',
    );
    const count = await withTimeout(col.count(), 3000, '读取集合数量');
    if (count === 0) {
      return {
        items: [],
        collection: env.chromaCollection,
        warning: `Chroma 集合 [${env.chromaCollection}] 暂无数据，已降级为无参考标杆模式点评。`,
      };
    }

    const embeddings = createGeminiEmbeddings();
    // 截取前 1500 字覆盖核心岗位/技能/经历，同时避免超长输入拖慢向量化
    const queryVector = await withTimeout(
      embeddings.embedQuery(resumeText.slice(0, 1500)),
      20_000,
      'Gemini 向量化',
    );

    const res = await withTimeout(
      col.query({
        queryEmbeddings: [queryVector],
        nResults: Math.min(k, count),
        include: ['documents', 'metadatas', 'distances'],
      }),
      5000,
      'Chroma 相似度检索',
    );

    const docs = res.documents[0] ?? [];
    const metas = res.metadatas[0] ?? [];
    const distances = res.distances?.[0] ?? [];

    const items: SearchResumeItem[] = docs.map((rawContent, idx) => {
      const content = rawContent ?? '';
      const meta = (metas[idx] ?? {}) as Record<string, unknown>;
      const distance = typeof distances[idx] === 'number' ? distances[idx] : null;
      const similarity =
        distance !== null ? Number(Math.max(0, Math.min(1, 1 - distance)).toFixed(3)) : undefined;

      return {
        filename: String(meta.filename ?? meta.source ?? `参考片段 #${idx + 1}`),
        distance,
        similarity,
        content,
        preview: content.replace(/\s+/g, ' ').trim().slice(0, 140),
      };
    });

    // 打印可观测性日志，方便区分效果问题是「检索没找准」还是「生成质量差」
    console.log(
      `[RAG] 从 [${env.chromaCollection}] 检索到 ${items.length} 条相似简历：`,
      items
        .map(
          (item, i) =>
            `#${i + 1} ${item.filename} (相似度=${item.similarity ?? 'N/A'})`,
        )
        .join(' | '),
    );

    return {
      items,
      collection: env.chromaCollection,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.warn(`[RAG] 检索失败，已降级为无参考模式：${reason}`);
    return {
      items: [],
      collection: env.chromaCollection,
      warning: `暂未连接到本地 Chroma 知识库（${env.chromaHost}:${env.chromaPort}/${env.chromaCollection}），本次已自动降级为纯模型点评。`,
    };
  }
}

const DEFAULT_CHUNK_SIZE = 800;
const DEFAULT_CHUNK_OVERLAP = 120;
const CHROMA_WRITE_BATCH_SIZE = 25;
const CHROMA_SCAN_PAGE_SIZE = 500;

function extractExt(filename: string): string {
  const ext = path.extname(filename).replace(/^\./, '').toLowerCase();
  return ext || 'txt';
}

function makeTextPreview(text: string, maxLen = 120): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/**
 * 段落优先的智能切块器（面向简历文本：默认每块约 800 字，块间保留 120 字重叠上下文）
 */
export function splitResumeIntoChunks(
  rawText: string,
  chunkSize = DEFAULT_CHUNK_SIZE,
  chunkOverlap = DEFAULT_CHUNK_OVERLAP,
): string[] {
  const normalized = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!normalized) return [];
  if (normalized.length <= chunkSize) return [normalized];

  // 先按空行拆自然段；超长单段再按单换行或定长滑窗拆细，避免拦腰截断普通句子
  const units: string[] = [];
  const paragraphs = normalized.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

  for (const para of paragraphs) {
    if (para.length <= chunkSize) {
      units.push(para);
      continue;
    }

    const lines = para.split('\n').map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      if (line.length <= chunkSize) {
        units.push(line);
      } else {
        const step = Math.max(100, chunkSize - chunkOverlap);
        for (let start = 0; start < line.length; start += step) {
          const piece = line.slice(start, start + chunkSize).trim();
          if (piece) units.push(piece);
          if (start + chunkSize >= line.length) break;
        }
      }
    }
  }

  const chunks: string[] = [];
  let current = '';

  for (const unit of units) {
    const candidate = current ? `${current}\n\n${unit}` : unit;
    if (candidate.length <= chunkSize) {
      current = candidate;
    } else {
      if (current) {
        chunks.push(current);
      }
      if (chunkOverlap > 0 && current.length > 0) {
        const tail = current.slice(-chunkOverlap).trim();
        const combined = tail ? `${tail}\n${unit}` : unit;
        current = combined.length <= chunkSize + chunkOverlap ? combined : unit;
      } else {
        current = unit;
      }
    }
  }

  if (current.trim()) {
    chunks.push(current.trim());
  }

  return chunks;
}

async function getOrCreateKnowledgeCollection(client: ChromaClient) {
  return withTimeout(
    client.getOrCreateCollection({
      name: env.chromaCollection,
      metadata: { 'hnsw:space': 'cosine' },
      embeddingFunction: null,
    }),
    4000,
    '连接或创建 Chroma 集合',
  );
}

/**
 * 列出 Chroma 知识库中所有已入库简历（按 filename 聚合块数、总字数与摘要）
 */
export async function listKnowledgeDocuments(): Promise<KnowledgeListResponse> {
  const client = createChromaClient();

  try {
    const col = await withTimeout(
      client.getCollection({ name: env.chromaCollection }),
      4000,
      '连接 Chroma 集合',
    );
    const totalChunks = await withTimeout(col.count(), 3000, '读取集合数量');

    const grouped = new Map<
      string,
      {
        chunkCount: number;
        totalChars: number;
        preview: string;
        uploadedAt?: string;
      }
    >();

    for (let offset = 0; offset < totalChunks; offset += CHROMA_SCAN_PAGE_SIZE) {
      const page = await withTimeout(
        col.get({
          limit: CHROMA_SCAN_PAGE_SIZE,
          offset,
          include: ['documents', 'metadatas'],
        }),
        6000,
        '分页扫描知识库文档',
      );

      for (let i = 0; i < page.ids.length; i++) {
        const meta = (page.metadatas[i] ?? {}) as Record<string, unknown>;
        const doc = page.documents[i] ?? '';
        const filename = String(meta.filename ?? meta.source ?? page.ids[i]);
        const uploadedAt = typeof meta.uploadedAt === 'string' ? meta.uploadedAt : undefined;

        const existing = grouped.get(filename);
        if (!existing) {
          grouped.set(filename, {
            chunkCount: 1,
            totalChars: doc.length,
            preview: makeTextPreview(doc),
            uploadedAt,
          });
        } else {
          existing.chunkCount += 1;
          existing.totalChars += doc.length;
          if (!existing.preview && doc.trim()) {
            existing.preview = makeTextPreview(doc);
          }
          if (uploadedAt && (!existing.uploadedAt || uploadedAt > existing.uploadedAt)) {
            existing.uploadedAt = uploadedAt;
          }
        }
      }
    }

    const documents: KnowledgeDocSummary[] = [...grouped.entries()]
      .map(([filename, stat]) => ({
        filename,
        ext: extractExt(filename),
        chunkCount: stat.chunkCount,
        totalChars: stat.totalChars,
        preview: stat.preview,
        ...(stat.uploadedAt ? { uploadedAt: stat.uploadedAt } : {}),
      }))
      .sort((a, b) => {
        // 新上传入库（带时间戳）排在前面，历史数据按自然数字序排（避免 10.pdf 排在 2.pdf 前）
        if (a.uploadedAt && b.uploadedAt) {
          return b.uploadedAt.localeCompare(a.uploadedAt);
        }
        if (a.uploadedAt) return -1;
        if (b.uploadedAt) return 1;
        return a.filename.localeCompare(b.filename, 'zh-CN', { numeric: true });
      });

    return {
      collection: env.chromaCollection,
      connected: true,
      totalDocuments: documents.length,
      totalChunks,
      documents,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    return {
      collection: env.chromaCollection,
      connected: false,
      totalDocuments: 0,
      totalChunks: 0,
      documents: [],
      warning: `暂未连接到本地 Chroma 知识库（${env.chromaHost}:${env.chromaPort}/${env.chromaCollection}）：${reason}`,
    };
  }
}

function parseChunkOrder(meta: Record<string, unknown>, id: string, fallbackIndex: number): number {
  if (typeof meta.chunkIndex === 'number' && Number.isFinite(meta.chunkIndex)) {
    return meta.chunkIndex;
  }
  const tailMatch = id.match(/_(\d+)$/);
  if (tailMatch) {
    return Number.parseInt(tailMatch[1], 10);
  }
  return fallbackIndex;
}

/**
 * 读取知识库中某份简历的所有分块原文
 */
export async function getKnowledgeDocumentDetail(
  filename: string,
): Promise<KnowledgeDocumentDetail | null> {
  const client = createChromaClient();
  const col = await withTimeout(
    client.getCollection({ name: env.chromaCollection }),
    4000,
    '连接 Chroma 集合',
  );

  let res = await withTimeout(
    col.get({
      where: { filename },
      include: ['documents', 'metadatas'],
    }),
    5000,
    '查询知识库文档详情',
  );

  // 兼容极少数只写了 source 的历史数据
  if (res.ids.length === 0) {
    res = await withTimeout(
      col.get({
        where: { source: filename },
        include: ['documents', 'metadatas'],
      }),
      5000,
      '按 source 查询知识库文档详情',
    );
  }

  if (res.ids.length === 0) return null;

  let uploadedAt: string | undefined;
  const rawChunks = res.ids.map((id, idx) => {
    const meta = (res.metadatas[idx] ?? {}) as Record<string, unknown>;
    const content = res.documents[idx] ?? '';
    if (typeof meta.uploadedAt === 'string' && (!uploadedAt || meta.uploadedAt > uploadedAt)) {
      uploadedAt = meta.uploadedAt;
    }
    return {
      id,
      sortKey: parseChunkOrder(meta, id, idx),
      content,
    };
  });

  rawChunks.sort((a, b) => a.sortKey - b.sortKey);

  const chunks: KnowledgeChunk[] = rawChunks.map((item, idx) => ({
    id: item.id,
    chunkIndex: idx,
    content: item.content,
    chars: item.content.length,
  }));

  const totalChars = chunks.reduce((sum, c) => sum + c.chars, 0);
  const fullText = chunks.map((c) => c.content.trim()).filter(Boolean).join('\n\n');

  return {
    filename,
    ext: extractExt(filename),
    chunkCount: chunks.length,
    totalChars,
    ...(uploadedAt ? { uploadedAt } : {}),
    chunks,
    fullText,
  };
}

export interface UpsertKnowledgeOutcome {
  status: 'created' | 'replaced';
  chunkCount: number;
  chars: number;
  replacedChunks: number;
}

/**
 * 将解析后的简历文本切块、调用 gemini-embedding-001 向量化并原子覆盖写入 Chroma：
 * 关键保护：先完成全部分块的向量计算，确认成功后再删同名旧块并分批写入新块，避免中途失败导致原数据丢失。
 */
export async function upsertKnowledgeDocument(
  filename: string,
  rawText: string,
): Promise<UpsertKnowledgeOutcome> {
  const trimmed = rawText.trim();
  if (trimmed.length < 20) {
    throw new Error('提取到的有效文本过少（不足 20 字），可能是纯图片扫描件或空白文件');
  }

  const chunks = splitResumeIntoChunks(trimmed);
  if (chunks.length === 0) {
    throw new Error('文档切块结果为空，请检查文件内容');
  }

  const client = createChromaClient();
  const col = await getOrCreateKnowledgeCollection(client);
  const embeddings = createGeminiEmbeddings();

  // Step 1：先分批算完所有新块的 Embedding 向量（每批最多 25 条，防超请求体或限流）
  const allVectors: number[][] = [];
  for (let i = 0; i < chunks.length; i += CHROMA_WRITE_BATCH_SIZE) {
    const batch = chunks.slice(i, i + CHROMA_WRITE_BATCH_SIZE);
    const vectors = await withTimeout(
      embeddings.embedDocuments(batch),
      45_000,
      'Gemini 批量向量化',
    );
    allVectors.push(...vectors);
  }

  // Step 2：新向量全部就绪后，检查并清理同名旧块（实现幂等覆盖更新）
  const existing = await withTimeout(
    col.get({ where: { filename } }),
    4000,
    '检查同名旧文档',
  );
  const replacedChunks = existing.ids.length;
  if (replacedChunks > 0) {
    await withTimeout(col.delete({ ids: existing.ids }), 5000, '清理同名旧向量块');
  }

  // Step 3：清洗 metadata 并分批写入新向量块
  const uploadedAt = new Date().toISOString();
  const batchPrefix = `kb_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

  for (let i = 0; i < chunks.length; i += CHROMA_WRITE_BATCH_SIZE) {
    const sliceDocs = chunks.slice(i, i + CHROMA_WRITE_BATCH_SIZE);
    const sliceVectors = allVectors.slice(i, i + CHROMA_WRITE_BATCH_SIZE);
    const sliceIds = sliceDocs.map((_, offset) => `${batchPrefix}_${i + offset}`);
    const sliceMetas = sliceDocs.map((_, offset) =>
      sanitizeMetadata({
        filename,
        source: filename,
        type: 'resume',
        chunkIndex: i + offset,
        uploadedAt,
      }),
    );

    await withTimeout(
      col.add({
        ids: sliceIds,
        documents: sliceDocs,
        metadatas: sliceMetas,
        embeddings: sliceVectors,
      }),
      8000,
      '写入 Chroma 向量块',
    );
  }

  console.log(
    `[Knowledge] ${replacedChunks > 0 ? '覆盖更新' : '新增入库'} "${filename}"：${chunks.length} 块（${trimmed.length} 字）`,
  );

  return {
    status: replacedChunks > 0 ? 'replaced' : 'created',
    chunkCount: chunks.length,
    chars: trimmed.length,
    replacedChunks,
  };
}

/**
 * 按文件名删除知识库中该简历的所有向量块
 */
export async function deleteKnowledgeDocument(
  filename: string,
): Promise<KnowledgeDeleteResponse> {
  const client = createChromaClient();
  const col = await withTimeout(
    client.getCollection({ name: env.chromaCollection }),
    4000,
    '连接 Chroma 集合',
  );

  let existing = await withTimeout(
    col.get({ where: { filename } }),
    4000,
    '查找待删除文档',
  );

  if (existing.ids.length === 0) {
    existing = await withTimeout(
      col.get({ where: { source: filename } }),
      4000,
      '按 source 查找待删除文档',
    );
  }

  if (existing.ids.length > 0) {
    await withTimeout(col.delete({ ids: existing.ids }), 5000, '删除 Chroma 向量块');
    console.log(`[Knowledge] 已删除 "${filename}"（共 ${existing.ids.length} 个向量块）`);
  }

  return {
    filename,
    deletedChunks: existing.ids.length,
    collection: env.chromaCollection,
  };
}
