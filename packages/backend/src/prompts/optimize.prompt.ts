import type { SearchResumeItem } from '../rag/vectorstore.js';

export interface BuildOptimizePromptInput {
  resumeText: string;
  references: SearchResumeItem[];
  jobDescription?: string;
}

export const OPTIMIZE_PHASE1_SYSTEM_PROMPT = `你是资深技术面试官与简历精修专家。
请你用清晰、专业、实操性强的中文，结合「参考简历标杆」和「目标岗位 JD（如有）」，为待优化简历制定逐段改写方案。

输出要求与防幻觉铁律：
1. 使用结构清晰的 Markdown 分点输出（例如：整体提分策略、重点段落「原句 → 改写版 → 为什么改」、建议补充的 ATS 关键词）；
2. 严禁虚构简历中未提及的公司、项目经历或虚假业绩数据！如果原句缺少量化数据，请在改写句中用清晰的占位符提示求职者自行填空（例如：「首屏加载时间缩短约 [待补充: 例如 40%]」、「支撑 [待补充: 例如 10万+] 日活」）；
3. 改写时优先运用 STAR 法则（背景-任务-动作-结果）、强动词开头与同岗位高频专业术语；
4. 不要输出 JSON 代码块，直接输出面向求职者的自然语言精修说明。`;

export const OPTIMIZE_PHASE2_SYSTEM_PROMPT = `你是严谨的简历精修与 ATS 优化专家。
请严格按照给定的 JSON Schema 输出中文结构化改写清单。

关键约束与防幻觉铁律：
1. 输出内容必须与「前期自然语言优化思路（Phase 1 输出）」保持高度一致；
2. items 需输出 4-8 条最具价值的逐段改写，并严格按 high → medium → low 优先级排序；
3. original 必须忠实摘自「待优化简历」中的真实原句或原段落摘要，绝不允许编造不存在的原文；若属于建议新增原本缺失的模块（例如简历没有个人总结），original 统一填写“[当前简历缺失此项]”；
4. suggested 必须是可直接复制到简历中的成品文案；严禁编造虚假数字，需要求职者自填的数据统一标注为“[待补充: 例如 XX%]”；
5. atsKeywords 仅输出 5-10 个精炼的岗位/技术/业务关键词（如 TypeScript、性能优化、CI/CD），不要写一整句长话；若确实无需补充则返回空数组 []。
6. 为每条 items 准确标注 changeType；当 original 为 "[当前简历缺失此项]" 时必须填 add_section，其余按最核心改写目的选择 quantify / keyword / rewrite。`;

export function buildBaseOptimizePrompt(input: BuildOptimizePromptInput): string {
  const blocks: string[] = [];

  if (input.references.length > 0) {
    const referenceContext = input.references
      .map((ref, i) => {
        const simLabel =
          ref.similarity !== undefined ? `，相似度 ${(ref.similarity * 100).toFixed(1)}%` : '';
        return `【参考简历片段 ${i + 1}（来源：${ref.filename}${simLabel}）】\n${ref.content}`;
      })
      .join('\n\n---\n\n');

    blocks.push(
      `=== 参考简历标杆（RAG 检索结果） ===\n${referenceContext}\n\n请借鉴上述高分参考简历的表达方式、量化颗粒度与技术关键词组织形式，但绝不能把参考简历中的经历张冠李戴到待优化简历上。`,
    );
  } else {
    blocks.push(
      '=== 参考简历标杆 ===\n（本次未命中知识库片段，请结合该岗位一线互联网行业标杆标准进行精修）',
    );
  }

  if (input.jobDescription && input.jobDescription.trim()) {
    blocks.push(
      `=== 目标岗位描述（JD） ===\n${input.jobDescription.trim()}\n\n请重点围绕上述 JD 的核心职责、技术栈与高频关键词进行定向改写，显著提升 ATS 简历初筛通过率。`,
    );
  }

  blocks.push(`=== 待优化简历 ===\n${input.resumeText.trim()}`);

  return blocks.join('\n\n');
}

export function buildOptimizePhase2Prompt(
  basePrompt: string,
  narrativeText: string,
): string {
  return `${basePrompt}

=== 前期自然语言优化思路（Phase 1 输出） ===
${narrativeText}

请基于上述完整简历内容与 Phase 1 的精修思路，生成严格符合 Schema 的逐段改写对比清单与 ATS 关键词列表。`;
}
