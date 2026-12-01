import { ChromaClient } from 'chromadb';
import type { RetrievedReference } from '@resume-agent/shared';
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
