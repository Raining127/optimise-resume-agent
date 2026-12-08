import { z } from 'zod';

/**
 * 简历语言枚举（中 / 英文简历生成）
 */
export const ResumeLanguageSchema = z.enum(['zh', 'en']);
export type ResumeLanguage = z.infer<typeof ResumeLanguageSchema>;

/**
 * 联系信息 Schema（注意：链接字段不强加 .url()，避免省略 https:// 触发解析崩溃）
 */
export const ResumeContactSchema = z.object({
  name: z.string().describe('求职者姓名'),
  email: z.string().optional().describe('电子邮箱，未提供可省略'),
  phone: z.string().optional().describe('联系电话，未提供可省略'),
  location: z.string().optional().describe('所在城市/意向工作地，未提供可省略'),
  linkedin: z.string().optional().describe('LinkedIn 主页地址，未提供可省略'),
  github: z.string().optional().describe('GitHub 主页地址，未提供可省略'),
  website: z.string().optional().describe('个人博客或作品集网站地址，未提供可省略'),
});

export type ResumeContact = z.infer<typeof ResumeContactSchema>;

/**
 * 单段工作经历 Schema
 */
export const ResumeExperienceSchema = z.object({
  company: z.string().describe('公司或组织名称'),
  title: z.string().describe('担任职位名称'),
  startDate: z.string().describe('开始时间，如 2022-06 或 2022.06'),
  endDate: z.string().optional().describe('结束时间；若在职可填“至今”/“Present”或省略'),
  isCurrent: z.boolean().optional().describe('是否为当前在职工作'),
  location: z.string().optional().describe('工作城市，未提供可省略'),
  bullets: z
    .array(z.string())
    .describe(
      '2-5 条 STAR 法则（背景-任务-动作-结果）精炼业绩要点；严禁虚构不存在的数字，缺失量化指标处统一用“[待补充: 例如 XX%]”（英文用“[To be added: e.g., XX%]”）标注',
    ),
});

export type ResumeExperience = z.infer<typeof ResumeExperienceSchema>;

/**
 * 单段教育背景 Schema
 */
export const ResumeEducationSchema = z.object({
  school: z.string().describe('毕业或就读院校名称'),
  degree: z.string().describe('学历学位，如 本科、硕士、Bachelor of Science'),
  major: z.string().optional().describe('专业名称，未提供可省略'),
  gpa: z.string().optional().describe('绩点或专业排名，未提供可省略'),
  startDate: z.string().optional().describe('入学年份/时间，未提供可省略'),
  endDate: z.string().optional().describe('毕业年份/时间，如 2024 或 2024-06'),
  honors: z
    .array(z.string())
    .describe('奖学金、荣誉或核心课程列表（无则返回空数组 []，切勿编造）'),
});

export type ResumeEducation = z.infer<typeof ResumeEducationSchema>;

/**
 * 技能分组 Schema（三组均为必填数组，无数据时返回空数组 []，降低前端判空心智）
 */
export const ResumeSkillsSchema = z.object({
  technical: z
    .array(z.string())
    .describe('核心专业/技术技能列表（按与目标岗位相关性排序，无则返回空数组 []）'),
  soft: z
    .array(z.string())
    .describe('软技能/协作与方法论列表（如跨团队协作、技术方案评审，无则返回空数组 []）'),
  languages: z
    .array(z.string())
    .describe('语言能力列表（如 中文（母语）、英语（CET-6），未提及则返回空数组 []）'),
});

export type ResumeSkills = z.infer<typeof ResumeSkillsSchema>;

/**
 * 单段项目经历 Schema
 */
export const ResumeProjectSchema = z.object({
  name: z.string().describe('项目名称'),
  role: z.string().optional().describe('在项目中担任的角色，未提供可省略'),
  description: z
    .string()
    .describe(
      '项目背景、核心职责与量化成果精炼描述（可包含 2-3 个清晰句子）；严禁虚构数字，缺失量化指标处统一用“[待补充: 例如 XX%]”（英文用“[To be added: e.g., XX%]”）标注',
    ),
  techStack: z
    .array(z.string())
    .describe('项目使用的关键技术栈词条列表（无则返回空数组 []）'),
  link: z.string().optional().describe('项目演示或仓库链接，未提供可省略'),
  startDate: z.string().optional().describe('项目开始时间，未提供可省略'),
  endDate: z.string().optional().describe('项目结束时间，未提供可省略'),
});

export type ResumeProject = z.infer<typeof ResumeProjectSchema>;

/**
 * 结构化成品简历 Schema（Phase 2：传给 Gemini withStructuredOutput）
 *
 * 工程规范：
 * 1. Gemini Structured Output 不支持 .nullable() 叠加，可选字段只写 .optional()；
 * 2. 数组字段全部设为必填（无数据时返回空数组 []），保持前端渲染零判空崩溃；
 * 3. 纯净只存简历正文数据，方便 A4 渲染、快捷编辑、Markdown 导出及跨页送去点评/优化。
 */
export const ResumeSchema = z.object({
  contact: ResumeContactSchema.describe('求职者基础联系信息'),
  summary: z
    .string()
    .describe('3-4 句面向目标岗位的专业个人总结，凝练年限、核心技术优势与业务价值'),
  experience: z
    .array(ResumeExperienceSchema)
    .describe('工作/实习经历列表，按时间倒序排列（无工作经历则返回空数组 []）'),
  education: z
    .array(ResumeEducationSchema)
    .describe('教育背景列表，按时间倒序排列（无则返回空数组 []）'),
  skills: ResumeSkillsSchema.describe('分类整理后的技能清单'),
  projects: z
    .array(ResumeProjectSchema)
    .describe('代表性项目经历列表（无项目经历则返回空数组 []）'),
  certifications: z
    .array(z.string())
    .describe('专业证书或资格认证列表（无则返回空数组 []，切勿编造）'),
});

export type Resume = z.infer<typeof ResumeSchema>;
