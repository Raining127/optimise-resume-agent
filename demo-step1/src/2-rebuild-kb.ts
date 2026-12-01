import { ChromaClient } from 'chromadb';
import { config, createGeminiEmbeddings } from './config.js';

/**
 * 第 2 课：理解 Embedding 向量空间，并把现成知识库重建为 Gemini 向量集合
 *
 * 为什么要跑这一步？
 * - 原目录 chroma/ 中的集合 `resume-knowledge-base` 是用 OpenAI text-embedding-3-small 算的向量；
 * - 不同模型的向量空间互不相通，不能拿 Gemini 的向量去查 OpenAI 的库；
 * - 好在 Chroma 里存了全部 2395 段原文！我们直接通过 ChromaClient 读出原文，
 *   用 Gemini Embedding 重新向量化，写入新集合 `resume-kb-gemini`（不破坏原集合）。
 *
 * 对应避坑记录（doc/PITFALLS.md）：
 * - #5/#12：直接使用原生 chromadb JS 客户端，绕开 LangChain 包装器
 * - #6：传 embeddingFunction: null，自己手动算向量再写入
 * - #7：写入前净化 metadata（只保留 string / number / boolean）
 * - #9：分批写入，避免请求体过大或触发 API 限流
 */

function sanitizeMetadata(meta: Record<string, unknown> | null | undefined): Record<string, string | number | boolean> {
  const result: Record<string, string | number | boolean> = {};
  if (!meta) return result;
  for (const [k, v] of Object.entries(meta)) {
    if (v === null || v === undefined) continue;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      result[k] = v;
    } else {
      result[k] = String(v);
    }
  }
  return result;
}

async function main() {
  const client = new ChromaClient({
    host: config.chromaHost,
    port: config.chromaPort,
  });

  // 1. 测试 Chroma 连接
  try {
    await client.heartbeat();
  } catch {
    console.error(`\n❌ 无法连接本地 Chroma（http://${config.chromaHost}:${config.chromaPort}）`);
    console.error('   请先新开一个终端，在项目根目录运行：');
    console.error('   chroma run --path F:\\MyLearning\\HY\\code\\chroma\n');
    process.exit(1);
  }

  // 2. 读取原集合中的简历文本块（只读，不修改原数据）
  const sourceCol = await client.getCollection({ name: config.sourceCollection });
  const totalCount = await sourceCol.count();
  const targetLimit = process.argv.includes('--all')
    ? totalCount
    : Math.min(config.rebuildLimit, totalCount);

  console.log(`\n📚 原集合 [${config.sourceCollection}] 共有 ${totalCount} 个文档块`);
  console.log(`🔄 本次将提取前 ${targetLimit} 个块，用 [${config.embeddingModel}] 重建到 [${config.geminiCollection}]\n`);

  // 3. 创建（或覆盖）Gemini 专用向量集合
  try {
    await client.deleteCollection({ name: config.geminiCollection });
  } catch {
    // 首次运行集合不存在，忽略即可
  }

  const targetCol = await client.createCollection({
    name: config.geminiCollection,
    metadata: { 'hnsw:space': 'cosine' }, // 余弦相似度
    embeddingFunction: null,              // 手动生成向量，避免 Chroma 服务端再次计算
  });

  const embeddings = createGeminiEmbeddings();
  const BATCH_SIZE = 20;

  let processed = 0;
  for (let offset = 0; offset < targetLimit; offset += BATCH_SIZE) {
    const batchSize = Math.min(BATCH_SIZE, targetLimit - offset);
    const data = await sourceCol.get({
      limit: batchSize,
      offset,
      include: ['documents', 'metadatas'],
    });

    const ids: string[] = [];
    const docs: string[] = [];
    const metas: Record<string, string | number | boolean>[] = [];

    for (let i = 0; i < data.ids.length; i++) {
      const doc = data.documents[i];
      if (!doc || !doc.trim()) continue;
      ids.push(data.ids[i]);
      docs.push(doc);
      metas.push(sanitizeMetadata(data.metadatas[i] as Record<string, unknown> | null));
    }

    if (docs.length === 0) continue;

    // 手动调用 Gemini Embedding 生成向量
    const vectors = await embeddings.embedDocuments(docs);

    await targetCol.add({
      ids,
      documents: docs,
      metadatas: metas,
      embeddings: vectors,
    });

    processed += docs.length;
    console.log(`  ✓ 已写入 ${processed} / ${targetLimit} 块（向量维度：${vectors[0]?.length ?? 0}）`);
  }

  console.log(`\n✅ 重建完成！现在可以运行 pnpm step3 体验 RAG 增强版简历点评了。\n`);
}

main().catch((err) => {
  console.error('\n❌ 重建失败：', err);
  process.exitCode = 1;
});
