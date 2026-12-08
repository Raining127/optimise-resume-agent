import { create } from 'zustand';
import type {
  GeminiModel,
  Resume,
  ResumeLanguage,
  UploadResumeResponse,
} from '@resume-agent/shared';

export type ResumeInputMode = 'upload' | 'paste';

/**
 * 前端生成页表单行类型（带稳定前端 id，避免删行时使用数组下标 key 导致输入框串位）
 */
export interface ExperienceDraftRow {
  id: string;
  company: string;
  title: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  location: string;
  description: string;
}

export interface EducationDraftRow {
  id: string;
  school: string;
  degree: string;
  major: string;
  startDate: string;
  graduationYear: string;
  gpa: string;
}

export interface ProjectDraftRow {
  id: string;
  name: string;
  role: string;
  techStackText: string;
  startDate: string;
  endDate: string;
  link: string;
  description: string;
}

export interface GenerateDraft {
  contact: {
    name: string;
    email: string;
    phone: string;
    location: string;
    github: string;
    linkedin: string;
    website: string;
  };
  targetRole: string;
  language: ResumeLanguage;
  skillsText: string;
  experience: ExperienceDraftRow[];
  education: EducationDraftRow[];
  projects: ProjectDraftRow[];
  certificationsText: string;
}

export function createDraftRowId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createEmptyExperienceRow(): ExperienceDraftRow {
  return {
    id: createDraftRowId('exp'),
    company: '',
    title: '',
    startDate: '',
    endDate: '',
    isCurrent: false,
    location: '',
    description: '',
  };
}

export function createEmptyEducationRow(): EducationDraftRow {
  return {
    id: createDraftRowId('edu'),
    school: '',
    degree: '本科',
    major: '',
    startDate: '',
    graduationYear: '',
    gpa: '',
  };
}

export function createEmptyProjectRow(): ProjectDraftRow {
  return {
    id: createDraftRowId('proj'),
    name: '',
    role: '',
    techStackText: '',
    startDate: '',
    endDate: '',
    link: '',
    description: '',
  };
}

export function createEmptyGenerateDraft(): GenerateDraft {
  return {
    contact: {
      name: '',
      email: '',
      phone: '',
      location: '',
      github: '',
      linkedin: '',
      website: '',
    },
    targetRole: '',
    language: 'zh',
    skillsText: '',
    experience: [createEmptyExperienceRow()],
    education: [createEmptyEducationRow()],
    projects: [],
    certificationsText: '',
  };
}

export const SAMPLE_GENERATE_JD =
  '高级前端 / AI 应用工程师：要求精通 React、TypeScript 与 Node.js 全栈开发，具备 SSE 流式交互、大语言模型（LLM）或 RAG 应用落地经验，注重工程稳定性、组件抽象与性能优化。';

export function createSampleGenerateDraft(): GenerateDraft {
  return {
    contact: {
      name: '林思远',
      email: 'linsiyuan.dev@example.com',
      phone: '138-0013-8000',
      location: '上海',
      github: 'github.com/linsiyuan-dev',
      linkedin: '',
      website: '',
    },
    targetRole: '前端开发工程师（AI 应用方向）',
    language: 'zh',
    skillsText: 'React, TypeScript, Node.js, Express, Tailwind CSS, Zustand, Vite, LangChain, RAG, SSE',
    experience: [
      {
        id: createDraftRowId('exp'),
        company: '星云数科有限公司',
        title: '前端开发工程师',
        startDate: '2023-07',
        endDate: '',
        isCurrent: true,
        location: '上海',
        description:
          '负责企业级 SaaS 数据看板和内部低代码配置台的前端开发，使用 React + TypeScript 重构老旧表格和表单模块，搭建团队公共组件库并接入 Vite 构建优化，提升日常迭代和页面加载效率。',
      },
    ],
    education: [
      {
        id: createDraftRowId('edu'),
        school: '华东理工大学',
        degree: '本科',
        major: '软件工程',
        startDate: '2019-09',
        graduationYear: '2023-06',
        gpa: '3.7/4.0',
      },
    ],
    projects: [
      {
        id: createDraftRowId('proj'),
        name: 'Resume Agent — RAG 驱动的全栈简历优化工作台',
        role: '独立全栈开发者',
        techStackText: 'React, TypeScript, Express, pnpm Monorepo, Zod, ChromaDB, Gemini API, SSE',
        startDate: '2026-03',
        endDate: '2026-04',
        link: 'github.com/linsiyuan-dev/resume-agent',
        description:
          '基于 pnpm Monorepo 搭建前后端共享 Zod Schema 的 AI 简历系统，实现 PDF/DOCX 解析、Chroma 向量检索与两阶段 SSE 流式输出，设计主备模型自动降级和防幻觉占位符机制。',
      },
    ],
    certificationsText: '英语六级（CET-6）, 阿里云 ACA 认证',
  };
}

/**
 * 跨页面共享的工作区状态（Zustand Store）
 *
 * 作用：
 * 1. 让「简历点评」「简历优化」「简历生成」共享当前正在处理的简历、目标 JD 和所选模型；
 * 2. 持久化「简历生成」的表单草稿与最近一次生成的结构化简历，切页不丢失输入；
 * 3. 支持从「简历生成」一键把成品简历转成纯文本送往「点评 / 优化」页验证。
 */
interface WorkspaceState {
  inputMode: ResumeInputMode;
  uploadResult: UploadResumeResponse | null;
  pastedText: string;
  jobDescription: string;
  model: GeminiModel;
  hasSyncedDefaultModel: boolean;

  generateDraft: GenerateDraft;
  generatedResume: Resume | null;
  generatedLanguage: ResumeLanguage;

  /** 知识库变动版本号（上传/删除后自增，触发顶栏重新拉取 /api/health 更新 RAG 条数） */
  kbVersion: number;

  setInputMode: (mode: ResumeInputMode) => void;
  setUploadResult: (result: UploadResumeResponse | null) => void;
  setPastedText: (text: string) => void;
  setJobDescription: (jd: string) => void;
  setModel: (model: GeminiModel) => void;
  syncDefaultModelOnce: (model: GeminiModel) => void;
  resetResumeInputs: () => void;

  setGenerateDraft: (
    updater: GenerateDraft | ((prev: GenerateDraft) => GenerateDraft),
  ) => void;
  setGeneratedResume: (resume: Resume | null, language?: ResumeLanguage) => void;
  resetGenerateDraft: () => void;
  sendResumeToWorkspace: (plainText: string) => void;
  bumpKbVersion: () => void;
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  inputMode: 'upload',
  uploadResult: null,
  pastedText: '',
  jobDescription: '',
  model: 'gemini-3.8-flash',
  hasSyncedDefaultModel: false,

  generateDraft: createEmptyGenerateDraft(),
  generatedResume: null,
  generatedLanguage: 'zh',
  kbVersion: 0,

  setInputMode: (inputMode) => set({ inputMode }),
  setUploadResult: (uploadResult) => set({ uploadResult }),
  setPastedText: (pastedText) => set({ pastedText }),
  setJobDescription: (jobDescription) => set({ jobDescription }),
  setModel: (model) => set({ model }),
  syncDefaultModelOnce: (defaultModel) =>
    set((state) =>
      state.hasSyncedDefaultModel
        ? state
        : { model: defaultModel, hasSyncedDefaultModel: true },
    ),
  resetResumeInputs: () =>
    set({
      uploadResult: null,
      pastedText: '',
      jobDescription: '',
    }),

  setGenerateDraft: (updater) =>
    set((state) => ({
      generateDraft:
        typeof updater === 'function' ? updater(state.generateDraft) : updater,
    })),
  setGeneratedResume: (resume, language) =>
    set((state) => ({
      generatedResume: resume,
      generatedLanguage: language ?? state.generatedLanguage,
    })),
  resetGenerateDraft: () =>
    set({
      generateDraft: createEmptyGenerateDraft(),
      generatedResume: null,
    }),
  sendResumeToWorkspace: (plainText) =>
    set({
      inputMode: 'paste',
      uploadResult: null,
      pastedText: plainText,
    }),
  bumpKbVersion: () =>
    set((state) => ({
      kbVersion: state.kbVersion + 1,
    })),
}));
