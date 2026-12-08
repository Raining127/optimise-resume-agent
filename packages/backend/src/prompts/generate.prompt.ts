import type { GenerateRequest, ResumeLanguage } from '@resume-agent/shared';
import type { SearchResumeItem } from '../rag/vectorstore.js';

export interface BuildGeneratePromptInput {
  request: GenerateRequest;
  references: SearchResumeItem[];
}

/**
 * 构造用于 Chroma RAG 检索的查询文本：
 * 融合目标岗位、技能栈、截断后的 JD 与核心经历标题，既精准匹配细分领域，又控制总长度避免超出 Embedding 上限。
 */
export function buildGenerateRagQuery(request: GenerateRequest): string {
  const segments: string[] = [];

  segments.push(`目标岗位：${request.targetRole}`);

  if (request.skills.length > 0) {
    segments.push(`核心技能：${request.skills.join('、')}`);
  }

  if (request.jobDescription && request.jobDescription.trim()) {
    segments.push(`岗位描述：${request.jobDescription.trim().slice(0, 400)}`);
  }

  const expTitles = request.experience
    .map((item) => `${item.title} ${item.description.slice(0, 80)}`)
    .join('；');
  if (expTitles) {
    segments.push(`工作经历：${expTitles.slice(0, 260)}`);
  }

  const projNames = request.projects
    .map((item) => `${item.name} ${item.techStack.join(' ')} ${item.description.slice(0, 60)}`)
    .join('；');
  if (projNames) {
    segments.push(`项目经历：${projNames.slice(0, 220)}`);
  }

  return segments.join('\n').slice(0, 1200);
}

/**
 * Phase 1 系统提示词：流式输出「简历写作策略与 JD 匹配思路」
 * 始终使用中文向用户清晰讲解排版策略，避免与 Phase 2 的结构化成品简历重复。
 */
export function buildGeneratePhase1SystemPrompt(language: ResumeLanguage): string {
  const langNote =
    language === 'en'
      ? '本次目标成品为「专业英文简历」，请在策略中额外列出 3-5 组适合该岗位的英文强动词与核心专业术语（例如 Architected / Engineered / Latency Reduction）。'
      : '本次目标成品为「专业中文简历」，请在策略中点出如何将大白话经历升级为专业技术/业务表达。';

  const placeholderExample =
    language === 'en'
      ? '`[To be added: e.g., 40%]`'
      : '`[待补充: 例如 40%]`';

  return `你是资深技术面试官、招聘负责人与简历撰稿专家。
请根据「求职者原始资料」「目标岗位与 JD（如有）」以及「参考简历标杆（RAG 检索结果）」，用清晰、专业、面向求职者的中文，流式输出一份《简历写作策略与亮点提炼方案》。

输出结构与防幻觉铁律：
1. 使用简洁清晰的 Markdown 分点输出：
   - **一、核心人设与定位**：提炼 1 句最能打动面试官的求职定位；
   - **二、3 个核心竞争卖点**：从用户真实经历中挑出最匹配目标岗位的亮点，说明为什么前置；
   - **三、STAR 升级与 ATS 关键词布局**：借鉴参考简历的高分表达结构，指出应重点植入的岗位关键词；
   - **四、待用户自填的量化数据提醒**：指出哪些经历目前缺少数字支撑，后续成品中会用 ${placeholderExample} 留白提醒；
2. ${langNote}
3. **防幻觉铁律**：所有经历与技能必须严格基于「求职者原始资料」，绝不能把参考简历中的公司、项目或业绩数字张冠李戴过来；
4. 不要直接输出完整的 JSON 代码块，也不要重复抄写整份成品简历，把焦点放在“怎么写、为什么这么写”。`;
}

/**
 * Phase 2 系统提示词：严格按照 ResumeSchema 生成可直接排版导出的结构化成品简历
 */
export function buildGeneratePhase2SystemPrompt(language: ResumeLanguage): string {
  if (language === 'en') {
    return `You are an expert executive resume writer and ATS optimization specialist.
Strictly follow the provided JSON Schema to produce a polished, recruiter-ready ENGLISH resume.

Critical Rules & Anti-Hallucination Guardrails:
1. Align closely with the writing strategy produced in Phase 1 while treating "Candidate Raw Profile" as the ONLY source of truth for facts, companies, schools, dates, and projects.
2. Output ALL resume prose (summary, job titles, experience bullets, project descriptions, degree names, skills categories) in crisp, natural professional English. Start every bullet with a strong past/present action verb (e.g., Architected, Engineered, Led, Reduced, Automated).
3. NEVER fabricate metrics, revenue, traffic, or experiences that the candidate did not provide. Whenever a bullet or project description would strongly benefit from a concrete metric that is missing, insert a clear placeholder such as "[To be added: e.g., 35%]" or "[To be added: e.g., 50k DAU]".
4. NEVER copy any company, project, or metric from the RAG reference resumes — only borrow phrasing structure, granularity, and ATS keyword patterns.
5. Expand each work experience draft into 2-5 concise, high-impact STAR bullets. If the candidate has no work experience, return an empty array [] for experience and make the projects section shine.
6. For optional scalar fields not provided by the candidate (e.g., linkedin, website, gpa), omit them rather than writing "N/A" or "None". For all array fields with no data, return [].
7. Only include certifications/honors that the candidate has explicitly provided; if none, return an empty array [] and do NOT fabricate any.`;
  }

  return `你是资深简历撰稿专家与 ATS 简历筛选优化专家。
请严格按照给定的 JSON Schema 输出一份专业、精炼、可直接投递的中文结构化简历。

关键约束与防幻觉铁律：
1. 充分吸收「前期写作策略（Phase 1 输出）」的定位与关键词布局，但必须以「求职者原始资料」作为唯一事实来源；
2. 严禁虚构用户未提及的公司、学校、时间线、项目经历或任何虚假业绩数字！对于缺少量化指标、但补充数据后会大幅加分的描述，请用规范占位符标注，例如：“将首屏加载耗时缩短 [待补充: 例如 40%]”、“支撑日均 [待补充: 例如 10万+] 请求”；
3. 严禁把「参考简历标杆（RAG）」中的他人经历或数据张冠李戴过来，仅借鉴其表达句式、STAR 颗粒度与专业术语组织方式；
4. 将每段工作经历的大白话草稿拆解润色为 2-5 条动词开头、逻辑紧凑的 STAR 要点（bullets）；如果用户没有工作经历，experience 返回空数组 []，并重点打磨 projects 项目经历；
5. skills 需合理归类到 technical / soft / languages 三个数组（无对应内容则返回空数组 []），技术栈按与目标岗位相关性排序；
6. 未提供的可选标量字段（如 linkedin、website、gpa）请直接省略，不要填写“无”或“N/A”；所有数组字段无数据时一律返回 []；
7. 只能整理用户真实提供的证书/荣誉，未提供则 certifications 必须返回空数组 []，严禁凭空编造。`;
}

/**
 * 拼装包含 RAG 参考标杆、目标岗位 JD 与求职者原始资料的基础 Prompt
 */
export function buildBaseGeneratePrompt(input: BuildGeneratePromptInput): string {
  const { request, references } = input;
  const blocks: string[] = [];

  if (references.length > 0) {
    const referenceContext = references
      .map((ref, i) => {
        const simLabel =
          ref.similarity !== undefined ? `，相似度 ${(ref.similarity * 100).toFixed(1)}%` : '';
        return `【参考简历片段 ${i + 1}（来源：${ref.filename}${simLabel}）】\n${ref.content}`;
      })
      .join('\n\n---\n\n');

    blocks.push(
      `=== 参考简历标杆（RAG 检索结果） ===\n${referenceContext}\n\n请借鉴上述高分参考简历的表达风格、模块结构与关键词组织方式，但严禁照搬其中不属于求职者的任何事实经历。`,
    );
  } else {
    blocks.push(
      '=== 参考简历标杆 ===\n（本次未命中知识库片段，请结合该岗位一线互联网行业标杆简历标准进行撰写）',
    );
  }

  const targetLines = [
    `目标岗位：${request.targetRole}`,
    `成品语言：${request.language === 'en' ? '英文（English）' : '中文（简体中文）'}`,
  ];
  if (request.jobDescription && request.jobDescription.trim()) {
    targetLines.push(`目标岗位描述（JD）：\n${request.jobDescription.trim()}`);
  }
  blocks.push(`=== 目标岗位与要求 ===\n${targetLines.join('\n')}`);

  // 序列化求职者原始资料，清晰隔离事实来源
  const profileLines: string[] = [];

  const contactEntries = [
    `姓名：${request.contact.name}`,
    request.contact.email ? `邮箱：${request.contact.email}` : null,
    request.contact.phone ? `电话：${request.contact.phone}` : null,
    request.contact.location ? `城市：${request.contact.location}` : null,
    request.contact.github ? `GitHub：${request.contact.github}` : null,
    request.contact.linkedin ? `LinkedIn：${request.contact.linkedin}` : null,
    request.contact.website ? `个人网站：${request.contact.website}` : null,
  ].filter(Boolean);
  profileLines.push(`【联系信息】\n${contactEntries.join(' | ')}`);

  if (request.experience.length > 0) {
    const expText = request.experience
      .map((exp, idx) => {
        const timeRange = `${exp.startDate} ~ ${exp.isCurrent ? '至今' : exp.endDate || '至今'}`;
        const loc = exp.location ? `（${exp.location}）` : '';
        return `${idx + 1}. ${exp.company} | ${exp.title} | ${timeRange}${loc}\n   原始工作描述：${exp.description}`;
      })
      .join('\n');
    profileLines.push(`【工作/实习经历】\n${expText}`);
  } else {
    profileLines.push('【工作/实习经历】\n（无全职工作经历，请重点呈现项目经历与学习潜力）');
  }

  if (request.projects.length > 0) {
    const projText = request.projects
      .map((proj, idx) => {
        const rolePart = proj.role ? ` | 角色：${proj.role}` : '';
        const datePart =
          proj.startDate || proj.endDate
            ? ` | 时间：${proj.startDate ?? ''} ~ ${proj.endDate ?? ''}`
            : '';
        const stackPart = proj.techStack.length > 0 ? `\n   技术栈：${proj.techStack.join('、')}` : '';
        const linkPart = proj.link ? `\n   链接：${proj.link}` : '';
        return `${idx + 1}. ${proj.name}${rolePart}${datePart}${stackPart}${linkPart}\n   原始项目描述：${proj.description}`;
      })
      .join('\n');
    profileLines.push(`【项目经历】\n${projText}`);
  }

  const eduText = request.education
    .map((edu, idx) => {
      const parts = [
        edu.school,
        edu.degree,
        edu.major || null,
        edu.startDate || edu.graduationYear
          ? `${edu.startDate ? `${edu.startDate} ~ ` : ''}${edu.graduationYear ?? ''}`
          : null,
        edu.gpa ? `GPA: ${edu.gpa}` : null,
      ].filter(Boolean);
      return `${idx + 1}. ${parts.join(' | ')}`;
    })
    .join('\n');

  if (request.certifications.length > 0) {
    const certificationText = request.certifications
      .map((certification, idx) => `${idx + 1}. ${certification}`)
      .join('\n');
    profileLines.push(`【证书与荣誉】\n${certificationText}`);
  }
  profileLines.push(`【教育背景】\n${eduText}`);

  profileLines.push(`【技能清单】\n${request.skills.join('、')}`);

  blocks.push(`=== 求职者原始资料（唯一事实来源） ===\n${profileLines.join('\n\n')}`);

  return blocks.join('\n\n');
}

export function buildGeneratePhase2Prompt(
  basePrompt: string,
  strategyText: string,
  language: ResumeLanguage,
): string {
  const reminder =
    language === 'en'
      ? 'Based on the Candidate Raw Profile and Phase 1 Writing Strategy above, generate the final structured English resume strictly conforming to the JSON Schema.'
      : '请基于上述「求职者原始资料」与「Phase 1 写作策略」，生成严格符合 JSON Schema 的中文成品简历。';

  return `${basePrompt}

=== 前期写作策略（Phase 1 输出） ===
${strategyText}

${reminder}`;
}
