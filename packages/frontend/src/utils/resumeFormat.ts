import type { Resume, ResumeLanguage } from '@resume-agent/shared';

/**
 * 匹配中英文防幻觉占位符：[待补充: ...] / [To be added: ...]
 */
export const PLACEHOLDER_PATTERN = /\[(?:待补充|To be added)[:：][^\]]+\]/gi;

/**
 * 判断单个字符串片段是否为占位符
 */
export function isPlaceholderSegment(text: string): boolean {
  return /^\[(?:待补充|To be added)[:：][^\]]+\]$/i.test(text);
}

/**
 * 按中英文逗号、顿号或换行拆分并清洗词条列表（去空白 + 去重）
 */
export function parseTagList(raw: string): string[] {
  const items = raw
    .split(/[,，、\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  return Array.from(new Set(items));
}

/**
 * 统计整份结构化简历中尚未替换的占位符总数
 */
export function countResumePlaceholders(resume: Resume): number {
  const texts: string[] = [resume.summary];

  for (const exp of resume.experience) {
    texts.push(...exp.bullets);
  }
  for (const proj of resume.projects) {
    texts.push(proj.description);
  }

  let total = 0;
  for (const text of texts) {
    const matches = text.match(PLACEHOLDER_PATTERN);
    if (matches) {
      total += matches.length;
    }
  }
  return total;
}

/**
 * 给缺少协议头的 URL（如 github.com/xxx）自动补齐 https://，防止被浏览器当成站内相对路径
 */
export function normalizeExternalUrl(raw?: string): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

/**
 * 格式化时间区间（兼容在职状态与缺失结束时间）
 */
export function formatDateRange(
  startDate?: string,
  endDate?: string,
  isCurrent?: boolean,
  language: ResumeLanguage = 'zh',
): string {
  const start = startDate?.trim() ?? '';
  const presentLabel = language === 'en' ? 'Present' : '至今';
  const end = isCurrent ? presentLabel : endDate?.trim() ?? '';

  if (start && end) return `${start} – ${end}`;
  if (start) return start;
  if (end) return end;
  return '';
}

/**
 * 将结构化 Resume 转为规范 Markdown，用于「复制 Markdown」与「下载 .md」
 */
export function formatResumeToMarkdown(
  resume: Resume,
  language: ResumeLanguage = 'zh',
): string {
  const isEn = language === 'en';
  const lines: string[] = [];

  lines.push(`# ${resume.contact.name}`);

  const contactParts = [
    resume.contact.location,
    resume.contact.phone,
    resume.contact.email,
    resume.contact.github ? `GitHub: ${resume.contact.github}` : null,
    resume.contact.linkedin ? `LinkedIn: ${resume.contact.linkedin}` : null,
    resume.contact.website ? `${isEn ? 'Website' : '个人网站'}: ${resume.contact.website}` : null,
  ].filter(Boolean);

  if (contactParts.length > 0) {
    lines.push('', contactParts.join(' | '));
  }

  if (resume.summary.trim()) {
    lines.push('', `## ${isEn ? 'Professional Summary' : '个人总结'}`, '', resume.summary.trim());
  }

  if (resume.experience.length > 0) {
    lines.push('', `## ${isEn ? 'Work Experience' : '工作经历'}`);
    for (const exp of resume.experience) {
      const range = formatDateRange(exp.startDate, exp.endDate, exp.isCurrent, language);
      const meta = [exp.location, range].filter(Boolean).join(' · ');
      lines.push('', `### ${exp.company} — ${exp.title}${meta ? ` (${meta})` : ''}`);
      for (const bullet of exp.bullets) {
        if (bullet.trim()) {
          lines.push(`- ${bullet.trim()}`);
        }
      }
    }
  }

  if (resume.projects.length > 0) {
    lines.push('', `## ${isEn ? 'Projects' : '项目经历'}`);
    for (const proj of resume.projects) {
      const range = formatDateRange(proj.startDate, proj.endDate, false, language);
      const headerMeta = [proj.role, range].filter(Boolean).join(' · ');
      lines.push('', `### ${proj.name}${headerMeta ? ` (${headerMeta})` : ''}`);
      if (proj.techStack.length > 0) {
        lines.push(`**${isEn ? 'Tech Stack' : '技术栈'}**: ${proj.techStack.join(', ')}`);
      }
      if (proj.description.trim()) {
        lines.push(proj.description.trim());
      }
      if (proj.link?.trim()) {
        lines.push(`**${isEn ? 'Link' : '项目链接'}**: ${proj.link.trim()}`);
      }
    }
  }

  if (
    resume.skills.technical.length > 0 ||
    resume.skills.soft.length > 0 ||
    resume.skills.languages.length > 0
  ) {
    lines.push('', `## ${isEn ? 'Skills' : '专业技能'}`, '');
    if (resume.skills.technical.length > 0) {
      lines.push(
        `- **${isEn ? 'Technical' : '核心技术'}**: ${resume.skills.technical.join(isEn ? ', ' : '、')}`,
      );
    }
    if (resume.skills.soft.length > 0) {
      lines.push(
        `- **${isEn ? 'Soft Skills' : '综合能力'}**: ${resume.skills.soft.join(isEn ? ', ' : '、')}`,
      );
    }
    if (resume.skills.languages.length > 0) {
      lines.push(
        `- **${isEn ? 'Languages' : '语言能力'}**: ${resume.skills.languages.join(isEn ? ', ' : '、')}`,
      );
    }
  }

  if (resume.education.length > 0) {
    lines.push('', `## ${isEn ? 'Education' : '教育背景'}`);
    for (const edu of resume.education) {
      const range = formatDateRange(edu.startDate, edu.endDate, false, language);
      const detailParts = [
        edu.degree,
        edu.major,
        edu.gpa ? `GPA: ${edu.gpa}` : null,
        range || null,
      ].filter(Boolean);
      lines.push('', `- **${edu.school}**${detailParts.length > 0 ? ` — ${detailParts.join(' · ')}` : ''}`);
      if (edu.honors.length > 0) {
        lines.push(`  - ${isEn ? 'Honors' : '荣誉/课程'}: ${edu.honors.join(isEn ? ', ' : '、')}`);
      }
    }
  }

  const certifications = (resume.certifications ?? [])
    .map((certification) => certification.trim())
    .filter(Boolean);
  if (certifications.length > 0) {
    lines.push('', `## ${isEn ? 'Certifications & Honors' : '证书与荣誉'}`, '');
    for (const certification of certifications) {
      lines.push(`- ${certification}`);
    }
  }

  return `${lines.join('\n').trim()}\n`;
}

/**
 * 将结构化 Resume 转为清晰纯文本，便于一键送往「简历点评」或「简历优化」页继续分析
 */
export function formatResumeToPlainText(
  resume: Resume,
  language: ResumeLanguage = 'zh',
): string {
  const isEn = language === 'en';
  const sections: string[] = [];

  const contactLine = [
    resume.contact.name,
    resume.contact.location,
    resume.contact.phone,
    resume.contact.email,
    resume.contact.github ? `GitHub: ${resume.contact.github}` : null,
    resume.contact.linkedin ? `LinkedIn: ${resume.contact.linkedin}` : null,
    resume.contact.website ? `Website: ${resume.contact.website}` : null,
  ]
    .filter(Boolean)
    .join(' | ');
  sections.push(contactLine);

  if (resume.summary.trim()) {
    sections.push(`【${isEn ? 'Summary' : '个人总结'}】\n${resume.summary.trim()}`);
  }

  if (resume.experience.length > 0) {
    const expBlocks = resume.experience.map((exp) => {
      const range = formatDateRange(exp.startDate, exp.endDate, exp.isCurrent, language);
      const header = [exp.company, exp.title, range, exp.location].filter(Boolean).join(' · ');
      const bullets = exp.bullets.filter((b) => b.trim()).map((b) => `- ${b.trim()}`);
      return [header, ...bullets].join('\n');
    });
    sections.push(`【${isEn ? 'Work Experience' : '工作经历'}】\n${expBlocks.join('\n\n')}`);
  }

  if (resume.projects.length > 0) {
    const projBlocks = resume.projects.map((proj) => {
      const range = formatDateRange(proj.startDate, proj.endDate, false, language);
      const header = [proj.name, proj.role, range].filter(Boolean).join(' · ');
      const stack =
        proj.techStack.length > 0
          ? `${isEn ? 'Tech Stack' : '技术栈'}：${proj.techStack.join(', ')}`
          : null;
      return [header, stack, proj.description.trim()].filter(Boolean).join('\n');
    });
    sections.push(`【${isEn ? 'Projects' : '项目经历'}】\n${projBlocks.join('\n\n')}`);
  }

  const skillLines = [
    resume.skills.technical.length > 0
      ? `${isEn ? 'Technical' : '核心技术'}：${resume.skills.technical.join('、')}`
      : null,
    resume.skills.soft.length > 0
      ? `${isEn ? 'Soft Skills' : '综合能力'}：${resume.skills.soft.join('、')}`
      : null,
    resume.skills.languages.length > 0
      ? `${isEn ? 'Languages' : '语言能力'}：${resume.skills.languages.join('、')}`
      : null,
  ].filter(Boolean);
  if (skillLines.length > 0) {
    sections.push(`【${isEn ? 'Skills' : '专业技能'}】\n${skillLines.join('\n')}`);
  }

  if (resume.education.length > 0) {
    const eduLines = resume.education.map((edu) => {
      const range = formatDateRange(edu.startDate, edu.endDate, false, language);
      return [edu.school, edu.degree, edu.major, edu.gpa ? `GPA ${edu.gpa}` : null, range]
        .filter(Boolean)
        .join(' · ');
    });
    sections.push(`【${isEn ? 'Education' : '教育背景'}】\n${eduLines.join('\n')}`);
  }

  const certifications = (resume.certifications ?? [])
    .map((certification) => certification.trim())
    .filter(Boolean);
  if (certifications.length > 0) {
    sections.push(
      `【${isEn ? 'Certifications & Honors' : '证书与荣誉'}】\n${certifications
        .map((certification) => `- ${certification}`)
        .join('\n')}`,
    );
  }

  return sections.join('\n\n');
}
