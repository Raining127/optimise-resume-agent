import fs from 'node:fs';
import path from 'node:path';
import { ChromaClient } from 'chromadb';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import {
  config,
  createGeminiChat,
  createGeminiEmbeddings,
  extractChunkText,
  isThinkingChunk,
  ReviewResultSchema,
  runWithFallback,
} from './config.js';

/**
 * 第 3 课：RAG 增强的简历点评（与第 1 课对比效果！）
 *
 * 完整流程（对应 doc/SCORING.md 和 doc/ARCHITECTURE.md 中的 Review Agent）：
 * 1. 把待点评简历转成查询向量（embedQuery）
 * 2. 去 Chroma 检索最相似的 5 段参考简历（余弦相似度 Top-K）
 * 3. 把检索结果拼进 Prompt 作为“参考标杆”
 * 4. 执行两阶段输出：Phase 1 流式自然语言 + Phase 2 结构化评分 JSON
 */
async function searchSimilarResumes(resumeText: string, k = 5) {
  const client = new ChromaClient({
    host: config.chromaHost,
    port: config.chromaPort,
  });

  const col = await client.getCollection({ name: config.geminiCollection });
  const count = await col.count();
  if (count === 0) {
    throw new Error(`集合 [${config.geminiCollection}] 为空，请先运行 pnpm step2`);
  }

  const embeddings = createGeminiEmbeddings();
  // 只取简历前 1500 字做检索查询，既覆盖核心信息又避免超出单次 embedding 长度限制
  const queryVector = await embeddings.embedQuery(resumeText.slice(0, 1500));

  const res = await col.query({
    queryEmbeddings: [queryVector],
    nResults: Math.min(k, count),
    include: ['documents', 'metadatas', 'distances'],
  });

  const docs = res.documents[0] ?? [];
  const metas = res.metadatas[0] ?? [];
  const distances = res.distances?.[0] ?? [];

  return docs.map((content, idx) => ({
    filename: String((metas[idx] as Record<string, unknown> | null)?.filename ?? '未知文件'),
    distance: distances[idx] ?? null,
    content: content ?? '',
  }));
}

async function main() {
  const resumePath = path.resolve(process.argv[2] ?? 'sample-resume.txt');
  const resumeText = fs.readFileSync(resumePath, 'utf-8').trim();

  console.log(`\n📄 已读取简历：${resumePath}（${resumeText.length} 字）`);
  console.log(`🔎 正在从 Chroma 集合 [${config.geminiCollection}] 检索相似参考简历...\n`);

  let references: Awaited<ReturnType<typeof searchSimilarResumes>>;
  try {
    references = await searchSimilarResumes(resumeText, 5);
  } catch (err) {
    console.error('❌ RAG 检索失败：请确认 Chroma 已启动且已经运行过 pnpm step2');
    console.error('   错误详情：', err instanceof Error ? err.message : err);
    process.exit(1);
  }

  // 把检索结果打印出来（养成调试可观测性的好习惯！）
  console.log(`================ RAG 检索到 ${references.length} 条参考简历片段 ================`);
  references.forEach((ref, i) => {
    const similarity = ref.distance !== null ? (1 - ref.distance).toFixed(3) : 'N/A';
    const preview = ref.content.replace(/\s+/g, ' ').slice(0, 80);
    console.log(`  [${i + 1}] 来源: ${ref.filename} | 相似度: ${similarity} | 摘要: ${preview}...`);
  });
  console.log('');

  const referenceContext = references
    .map((ref, i) => `【参考简历片段 ${i + 1}（来源：${ref.filename}）】\n${ref.content}`)
    .join('\n\n---\n\n');

  const ragPrompt = `请你参考以下从简历知识库中检索出的同类简历片段作为标杆，对待点评简历进行对比分析和打分。

=== 参考简历标杆（RAG 检索结果） ===
${referenceContext}

=== 待点评简历 ===
${resumeText}
==================

要求：
1. 明确指出该简历与知识库中参考简历相比的优势与差距；
2. 给出具体、可落地的改写示例（用数据量化成果、补充高频技术/ATS 关键词）。`;

  // Phase 1：流式自然语言点评
  console.log('================ Phase 1：RAG 增强流式点评 ================\n');
  console.log('⏳ 正在连接 Gemini API（最长等待 60 秒）...\n');

  const narrativeText = await runWithFallback(async (modelName) => {
    const streamLLM = createGeminiChat(true, modelName);
    const stream = await streamLLM.stream(
      [
        new SystemMessage('你是资深技术面试官和简历顾问。请结合提供的参考简历标杆，用中文给出有对比、有例子的专业点评。'),
        new HumanMessage(ragPrompt),
      ],
      { signal: AbortSignal.timeout(60_000) },
    );

    let text = '';
    let showedThinking = false;
    for await (const chunk of stream) {
      if (!showedThinking && isThinkingChunk(chunk.content)) {
        process.stdout.write('🤔 模型正在思考中...\n\n');
        showedThinking = true;
      }
      const token = extractChunkText(chunk.content);
      if (token) {
        process.stdout.write(token);
        text += token;
      }
    }
    return text;
  });
  console.log('\n');

  // Phase 2：结构化评分卡输出
  console.log('================ Phase 2：RAG 增强结构化评分卡 ================\n');
  console.log('⏳ 正在生成结构化 JSON...\n');

  const structuredResult = await runWithFallback(async (modelName) => {
    const structuredLLM = createGeminiChat(false, modelName).withStructuredOutput(ReviewResultSchema);
    return structuredLLM.invoke(
      [
        new SystemMessage('你是简历评审专家。请严格按 Schema 输出中文结构化评分结果，其中 comparativeInsights 必须体现与参考简历的对比结论。'),
        new HumanMessage(`${ragPrompt}\n\n=== 前期点评要点 ===\n${narrativeText}`),
      ],
      { signal: AbortSignal.timeout(60_000) },
    );
  });

  console.log(JSON.stringify(structuredResult, null, 2));
  console.log(`\n✅ RAG 点评完成！综合评分：${structuredResult.overallScore} / 100`);
  console.log(`💡 对比洞察：${structuredResult.comparativeInsights}\n`);
}

main().catch((err) => {
  console.error('\n❌ 运行失败：', err);
  process.exitCode = 1;
});
