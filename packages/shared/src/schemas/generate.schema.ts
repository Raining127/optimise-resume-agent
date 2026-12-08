import { z } from 'zod';
import { GeminiModelSchema } from './api.schema.js';
import { ResumeLanguageSchema } from './resume.schema.js';

/**
 * 生成表单中的联系信息输入 Schema
 */
export const GenerateContactInputSchema = z.object({
  name: z.string().trim().min(1, '请填写姓名'),
  email: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  location: z.string().trim().optional(),
  linkedin: z.string().trim().optional(),
  github: z.string().trim().optional(),
  website: z.string().trim().optional(),
});

export type GenerateContactInput = z.infer<typeof GenerateContactInputSchema>;

/**
 * 生成表单中的单段工作经历输入（用户只需填基础信息 + 大白话草稿，由 AI 拆解成 STAR 要点）
 */
export const GenerateExperienceInputSchema = z.object({
  company: z.string().trim().min(1, '请填写公司或组织名称'),
  title: z.string().trim().min(1, '请填写职位名称'),
  startDate: z.string().trim().min(1, '请填写开始时间'),
  endDate: z.string().trim().optional(),
  isCurrent: z.boolean().optional(),
  location: z.string().trim().optional(),
  description: z.string().trim().min(5, '请简要描述该段工作内容（至少 5 个字）'),
});

export type GenerateExperienceInput = z.infer<typeof GenerateExperienceInputSchema>;

/**
 * 生成表单中的单段教育背景输入
 */
export const GenerateEducationInputSchema = z.object({
  school: z.string().trim().min(1, '请填写学校名称'),
  degree: z.string().trim().min(1, '请填写学历/学位'),
  major: z.string().trim().optional(),
  startDate: z.string().trim().optional(),
  graduationYear: z.string().trim().optional(),
  gpa: z.string().trim().optional(),
});

export type GenerateEducationInput = z.infer<typeof GenerateEducationInputSchema>;

/**
 * 生成表单中的单段项目经历输入
 */
export const GenerateProjectInputSchema = z.object({
  name: z.string().trim().min(1, '请填写项目名称'),
  role: z.string().trim().optional(),
  description: z.string().trim().min(5, '请简要描述项目背景与你的贡献（至少 5 个字）'),
  techStack: z.array(z.string().trim().min(1)).default([]),
  link: z.string().trim().optional(),
  startDate: z.string().trim().optional(),
  endDate: z.string().trim().optional(),
});

export type GenerateProjectInput = z.infer<typeof GenerateProjectInputSchema>;

/**
 * 简历生成请求体 Schema（POST /api/generate/stream）
 *
 * 关键校验：
 * - contact.name、targetRole、education（至少 1 条）、skills（至少 1 项）必填；
 * - experience 与 projects 通过 .refine() 约束「至少填一项」，兼容应届生与转行者。
 */
export const GenerateRequestSchema = z
  .object({
    contact: GenerateContactInputSchema,
    targetRole: z.string().trim().min(1, '请填写目标岗位名称'),
    jobDescription: z.string().trim().optional(),
    experience: z.array(GenerateExperienceInputSchema).default([]),
    education: z
      .array(GenerateEducationInputSchema)
      .min(1, '请至少填写一条教育背景'),
    skills: z
      .array(z.string().trim().min(1))
      .min(1, '请至少填写一项技能'),
    projects: z.array(GenerateProjectInputSchema).default([]),
    language: ResumeLanguageSchema.default('zh'),
    model: GeminiModelSchema.optional(),
    sessionId: z.string().trim().optional(),
    certifications: z.array(z.string().trim().min(1)).default([])
  })
  .refine((data) => data.experience.length > 0 || data.projects.length > 0, {
    message: '工作经历和项目经历请至少填写一项（应届生可只填项目经历）',
  });

export type GenerateRequest = z.infer<typeof GenerateRequestSchema>;
