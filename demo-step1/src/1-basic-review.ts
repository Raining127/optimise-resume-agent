import fs from 'node:fs';
import path from 'node:path';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import {
  config,
  createGeminiChat,
  extractChunkText,
  isThinkingChunk,
  ReviewResultSchema,
  runWithFallback,
} from './config.js';

/**
 * 第 1 课：最简「两阶段流式」简历点评（不含 RAG）
 *
 * 你将在这 60 行代码里看到 doc/STREAMING.md 的最核心设计：
 * - Phase 1：llm.stream() 逐字输出自然语言分析（以后会通过 SSE 推给浏览器）
 * - Phase 2：llm.withStructuredOutput(ReviewResultSchema) 强制输出合法 JSON（用于前端评分卡）
 */
async function main() {
  // 支持命令行传入自定义简历文本路径，默认读取 sample-resume.txt
  const resumePath = path.resolve(process.argv[2] ?? 'sample-resume.txt');
  const resumeText = fs.readFileSync(resumePath, 'utf-8').trim();

  console.log(`\n📄 已读取简历：${resumePath}（${resumeText.length} 字）`);
  console.log(`🤖 当前模型：${config.geminiModel}\n`);

  const basePrompt = `请对下面这份简历进行专业点评：

=== 待点评简历 ===
${resumeText}
==================`;

  // =========================================================
  // Phase 1：流式输出自然语言点评
  // =========================================================
  console.log('================ Phase 1：流式自然语言点评 ================\n');
  console.log('⏳ 正在连接 Gemini API（最长等待 60 秒）...\n');

  const narrativeText = await runWithFallback(async (modelName) => {
    const streamLLM = createGeminiChat(true, modelName);
    const stream = await streamLLM.stream(
      [
        new SystemMessage(
          '你是一位资深技术面试官和简历优化顾问。请用简洁清晰的中文，从完整性、表达清晰度、成果量化影响力、ATS 关键词四个方面给出点评与改进方向。',
        ),
        new HumanMessage(basePrompt),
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

  // =========================================================
  // Phase 2：结构化 JSON 输出（Zod Schema 强约束）
  // =========================================================
  console.log('================ Phase 2：生成结构化评分卡 ================\n');
  console.log('⏳ 正在生成结构化 JSON...\n');

  const structuredResult = await runWithFallback(async (modelName) => {
    const structuredLLM = createGeminiChat(false, modelName).withStructuredOutput(ReviewResultSchema);
    return structuredLLM.invoke(
      [
        new SystemMessage('你是简历评审专家。请根据简历内容及前期分析，严格按要求输出结构化评分结果（中文）。'),
        new HumanMessage(`${basePrompt}\n\n=== 前期点评要点 ===\n${narrativeText}`),
      ],
      { signal: AbortSignal.timeout(60_000) },
    );
  });

  console.log(JSON.stringify(structuredResult, null, 2));
  console.log(`\n✅ 完成！综合评分：${structuredResult.overallScore} / 100\n`);
}

main().catch((err) => {
  console.error('\n❌ 运行失败：', err);
  process.exitCode = 1;
});
