import type { SearchResumeItem } from '../rag/vectorstore.js';

export interface BuildReviewPromptInput {
  resumeText: string;
  references: SearchResumeItem[];
  jobDescription?: string;
}

export const PHASE1_SYSTEM_PROMPT = `你是资深技术面试官与职业简历顾问。
请你用清晰、专业、有温度的中文，结合提供的「参考简历标杆」和「目标岗位 JD（如有）」，对待点评简历进行深入剖析。
输出要求：
- 使用结构清晰的 Markdown 分点排版（例如：整体印象、与同类标杆对比、核心亮点、主要短板、优先修改建议与改写示例）；
- 给出具体、可落地的改写示例（用数据量化成果、补充高频技术/ATS 关键词）；
- 不要输出 JSON 代码块，直接输出面向求职者的自然语言点评报告。`;

export const PHASE2_SYSTEM_PROMPT = `你是严谨的简历评审专家。
请严格按照给定的 JSON Schema 输出中文结构化评分结果。
关键约束：
1. 你的评分和评价必须与「前期自然语言点评要点」保持高度一致，不能出现文字评价很好但分数极低（或反之）的矛盾；
2. comparativeInsights 必须明确体现与知识库中参考简历的对比结论（若未提供参考简历，则基于同岗位行业标杆对比）；
3. suggestions 按 high → medium → low 排序，每条尽量给出可直接参考改写的 example；
4. 结合目标 JD（若无 JD 则对照同类参考简历），在 missingKeywords 中只输出精炼的关键词（如 微前端、CI/CD），不要输出一整句长话。`;

export function buildBaseReviewPrompt(input: BuildReviewPromptInput): string {
  const blocks: string[] = [];

  if (input.references.length > 0) {
    const referenceContext = input.references
      .map((ref, i) => {
        const simLabel =
          ref.similarity !== undefined ? `，相似度 ${(ref.similarity * 100).toFixed(1)}%` : '';
        return `【参考简历片段 ${i + 1}（来源：${ref.filename}${simLabel}）】\n${ref.content}`;
      })
      .join('\n\n---\n\n');

    blocks.push(`=== 参考简历标杆（RAG 检索结果） ===\n${referenceContext}`);
  } else {
    blocks.push(
      '=== 参考简历标杆 ===\n（本次未命中知识库片段，请结合该岗位一线互联网行业标杆标准进行评估）',
    );
  }

  if (input.jobDescription && input.jobDescription.trim()) {
    blocks.push(
      `=== 目标岗位描述（JD） ===\n${input.jobDescription.trim()}\n\n请重点评估简历与上述 JD 的匹配度、核心关键词覆盖率以及缺失技能。`,
    );
  }

  blocks.push(`=== 待点评简历 ===\n${input.resumeText.trim()}`);

  return blocks.join('\n\n');
}

export function buildPhase2Prompt(basePrompt: string, narrativeText: string): string {
  return `${basePrompt}

=== 前期自然语言点评要点（Phase 1 输出） ===
${narrativeText}

请基于上述完整信息与前期点评结论，生成严格符合 Schema 的结构化评分卡。`;
}
