import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Briefcase,
  Cpu,
  FilePlus2,
  FolderGit2,
  GraduationCap,
  Languages,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  User,
  Wrench,
} from 'lucide-react';
import {
  GenerateRequestSchema,
  MODEL_OPTIONS,
  type GeminiModel,
  type Resume,
  type ResumeLanguage,
} from '@resume-agent/shared';
import { RagReferences } from '../components/RagReferences';
import { ResumePreview } from '../components/ResumePreview';
import { StreamOutput } from '../components/StreamOutput';
import { useSSE } from '../hooks/useSSE';
import {
  createEmptyEducationRow,
  createEmptyExperienceRow,
  createEmptyProjectRow,
  createSampleGenerateDraft,
  SAMPLE_GENERATE_JD,
  useWorkspaceStore,
} from '../store/useWorkspaceStore';
import { formatResumeToPlainText, parseTagList } from '../utils/resumeFormat';

export function GeneratePage() {
  const navigate = useNavigate();

  const draft = useWorkspaceStore((s) => s.generateDraft);
  const setDraft = useWorkspaceStore((s) => s.setGenerateDraft);
  const generatedResume = useWorkspaceStore((s) => s.generatedResume);
  const generatedLanguage = useWorkspaceStore((s) => s.generatedLanguage);
  const setGeneratedResume = useWorkspaceStore((s) => s.setGeneratedResume);
  const resetGenerateDraft = useWorkspaceStore((s) => s.resetGenerateDraft);
  const sendResumeToWorkspace = useWorkspaceStore((s) => s.sendResumeToWorkspace);

  const jobDescription = useWorkspaceStore((s) => s.jobDescription);
  const setJobDescription = useWorkspaceStore((s) => s.setJobDescription);
  const model = useWorkspaceStore((s) => s.model);
  const setModel = useWorkspaceStore((s) => s.setModel);

  const [validationError, setValidationError] = useState<string | null>(null);
  const [showMoreContact, setShowMoreContact] = useState(false);

  const {
    text,
    phase,
    isStreaming,
    statusMessage,
    retrieved,
    structured,
    modelUsed,
    error: sseError,
    start,
    stop,
    reset: resetSSE,
  } = useSSE<Resume>({
    url: '/api/generate/stream',
  });

  // Phase 2 结构化简历一旦返回，立即写入 Zustand，支持自由微调且切页不丢失
  useEffect(() => {
    if (structured) {
      setGeneratedResume(structured, draft.language);
    }
  }, [structured, draft.language, setGeneratedResume]);

  const parsedSkills = useMemo(() => parseTagList(draft.skillsText), [draft.skillsText]);

  /**
   * 过滤空白行并组装符合 GenerateRequestSchema 的请求体
   */
  const buildGeneratePayload = () => {
    const cleanedExperience = draft.experience
      .filter((row) =>
        Boolean(row.company.trim() || row.title.trim() || row.description.trim()),
      )
      .map((row) => ({
        company: row.company.trim(),
        title: row.title.trim(),
        startDate: row.startDate.trim(),
        endDate: row.isCurrent ? undefined : row.endDate.trim() || undefined,
        isCurrent: row.isCurrent,
        location: row.location.trim() || undefined,
        description: row.description.trim(),
      }));

    const cleanedEducation = draft.education
      .filter((row) => Boolean(row.school.trim() || row.degree.trim()))
      .map((row) => ({
        school: row.school.trim(),
        degree: row.degree.trim(),
        major: row.major.trim() || undefined,
        startDate: row.startDate.trim() || undefined,
        graduationYear: row.graduationYear.trim() || undefined,
        gpa: row.gpa.trim() || undefined,
      }));

    const cleanedProjects = draft.projects
      .filter((row) => Boolean(row.name.trim() || row.description.trim()))
      .map((row) => ({
        name: row.name.trim(),
        role: row.role.trim() || undefined,
        description: row.description.trim(),
        techStack: parseTagList(row.techStackText),
        link: row.link.trim() || undefined,
        startDate: row.startDate.trim() || undefined,
        endDate: row.endDate.trim() || undefined,
      }));

    return {
      contact: {
        name: draft.contact.name.trim(),
        email: draft.contact.email.trim() || undefined,
        phone: draft.contact.phone.trim() || undefined,
        location: draft.contact.location.trim() || undefined,
        github: draft.contact.github.trim() || undefined,
        linkedin: draft.contact.linkedin.trim() || undefined,
        website: draft.contact.website.trim() || undefined,
      },
      targetRole: draft.targetRole.trim(),
      jobDescription: jobDescription.trim() || undefined,
      experience: cleanedExperience,
      education: cleanedEducation,
      skills: parsedSkills,
      projects: cleanedProjects,
      language: draft.language,
      model,
      certifications: parseTagList(draft.certificationsText)
    };
  };

  const handleStartGenerate = () => {
    if (isStreaming) return;

    const payload = buildGeneratePayload();
    const check = GenerateRequestSchema.safeParse(payload);
    if (!check.success) {
      setValidationError(check.error.issues[0]?.message ?? '请检查必填项是否填写完整');
      return;
    }

    setValidationError(null);
    setGeneratedResume(null, draft.language);
    void start(check.data);
  };

  const handleFillSample = () => {
    if (isStreaming) return;
    setValidationError(null);
    setDraft(createSampleGenerateDraft());
    if (!jobDescription.trim()) {
      setJobDescription(SAMPLE_GENERATE_JD);
    }
  };

  const handleResetAll = () => {
    if (isStreaming) return;
    setValidationError(null);
    resetSSE();
    resetGenerateDraft();
  };

  const handleSendToPage = (targetPath: '/review' | '/optimize') => {
    if (!generatedResume) return;
    const plainText = formatResumeToPlainText(generatedResume, generatedLanguage);
    sendResumeToWorkspace(plainText);
    navigate(targetPath);
  };

  const hasResult = Boolean(
    text || retrieved || generatedResume || phase !== 'idle',
  );

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[440px_1fr] print:block">
      {/* 左侧：简历信息填写表单（打印时自动隐藏） */}
      <aside className="space-y-4 print:hidden">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          {/* 头部快捷栏：标题 + 一键示例 + 语言切换 */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <FilePlus2 className="h-4 w-4 text-indigo-600" />
              <h2 className="text-sm font-semibold text-slate-900">
                求职背景资料
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isStreaming}
                onClick={handleFillSample}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
              >
                <Sparkles className="h-3 w-3" />
                填入示例数据
              </button>
            </div>
          </div>

          <div className="mt-4 space-y-5">
            {/* 1. 目标岗位 & 输出语言 */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="gen-target-role"
                  className="text-xs font-semibold text-slate-800"
                >
                  目标岗位 <span className="text-rose-500">*</span>
                </label>
                <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-[11px]">
                  <Languages className="ml-1 h-3 w-3 text-slate-400" />
                  {(
                    [
                      { value: 'zh', label: '中文简历' },
                      { value: 'en', label: 'English' },
                    ] as const satisfies readonly { value: ResumeLanguage; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={isStreaming}
                      onClick={() =>
                        setDraft((prev) => ({ ...prev, language: opt.value }))
                      }
                      className={`rounded-md px-2 py-0.5 font-medium transition ${
                        draft.language === opt.value
                          ? 'bg-white text-indigo-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <input
                id="gen-target-role"
                type="text"
                disabled={isStreaming}
                value={draft.targetRole}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, targetRole: e.target.value }))
                }
                placeholder="例如：前端开发工程师（AI 应用方向）"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 outline-none focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-100 disabled:opacity-60"
              />
            </div>

            {/* 2. 基础联系信息 */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <User className="h-3.5 w-3.5 text-indigo-600" />
                  基础联系信息
                </span>
                <button
                  type="button"
                  onClick={() => setShowMoreContact((prev) => !prev)}
                  className="text-[11px] font-medium text-indigo-600 hover:text-indigo-800"
                >
                  {showMoreContact ? '收起更多链接' : '+ LinkedIn / 个人网站'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  disabled={isStreaming}
                  value={draft.contact.name}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      contact: { ...prev.contact, name: e.target.value },
                    }))
                  }
                  placeholder="姓名 *"
                  className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 outline-none focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-100"
                />
                <input
                  type="text"
                  disabled={isStreaming}
                  value={draft.contact.location}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      contact: { ...prev.contact, location: e.target.value },
                    }))
                  }
                  placeholder="所在城市（如 上海）"
                  className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 outline-none focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-100"
                />
                <input
                  type="email"
                  disabled={isStreaming}
                  value={draft.contact.email}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      contact: { ...prev.contact, email: e.target.value },
                    }))
                  }
                  placeholder="电子邮箱"
                  className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 outline-none focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-100"
                />
                <input
                  type="text"
                  disabled={isStreaming}
                  value={draft.contact.phone}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      contact: { ...prev.contact, phone: e.target.value },
                    }))
                  }
                  placeholder="联系电话"
                  className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 outline-none focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-100"
                />
              </div>

              <input
                type="text"
                disabled={isStreaming}
                value={draft.contact.github}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    contact: { ...prev.contact, github: e.target.value },
                  }))
                }
                placeholder="GitHub 主页（如 github.com/username）"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 outline-none focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-100"
              />

              {showMoreContact && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    disabled={isStreaming}
                    value={draft.contact.linkedin}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        contact: { ...prev.contact, linkedin: e.target.value },
                      }))
                    }
                    placeholder="LinkedIn 地址"
                    className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 outline-none focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-100"
                  />
                  <input
                    type="text"
                    disabled={isStreaming}
                    value={draft.contact.website}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        contact: { ...prev.contact, website: e.target.value },
                      }))
                    }
                    placeholder="个人博客 / 作品集"
                    className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-800 outline-none focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-100"
                  />
                </div>
              )}
            </div>

            {/* 3. 工作/实习经历（与项目经历二选一至少填一项） */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Briefcase className="h-3.5 w-3.5 text-indigo-600" />
                  工作 / 实习经历
                  <span className="font-normal text-slate-400">（与项目至少填一项）</span>
                </span>
                <button
                  type="button"
                  disabled={isStreaming}
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      experience: [...prev.experience, createEmptyExperienceRow()],
                    }))
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  添加一段
                </button>
              </div>

              {draft.experience.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-3 py-2.5 text-xs text-slate-500">
                  无全职工作经历可留空，重点填写下方「项目经历」即可。
                </p>
              ) : (
                <div className="space-y-3">
                  {draft.experience.map((row, idx) => (
                    <div
                      key={row.id}
                      className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/40 p-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-500">
                          经历 #{idx + 1}
                        </span>
                        <button
                          type="button"
                          disabled={isStreaming}
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              experience: prev.experience.filter((item) => item.id !== row.id),
                            }))
                          }
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                          title="删除该段经历"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          disabled={isStreaming}
                          value={row.company}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              experience: prev.experience.map((item) =>
                                item.id === row.id
                                  ? { ...item, company: e.target.value }
                                  : item,
                              ),
                            }))
                          }
                          placeholder="公司名称 *"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400"
                        />
                        <input
                          type="text"
                          disabled={isStreaming}
                          value={row.title}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              experience: prev.experience.map((item) =>
                                item.id === row.id
                                  ? { ...item, title: e.target.value }
                                  : item,
                              ),
                            }))
                          }
                          placeholder="职位名称 *"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400"
                        />
                        <input
                          type="text"
                          disabled={isStreaming}
                          value={row.startDate}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              experience: prev.experience.map((item) =>
                                item.id === row.id
                                  ? { ...item, startDate: e.target.value }
                                  : item,
                              ),
                            }))
                          }
                          placeholder="开始时间（如 2023-07）*"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400"
                        />
                        <input
                          type="text"
                          disabled={isStreaming || row.isCurrent}
                          value={row.isCurrent ? '至今' : row.endDate}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              experience: prev.experience.map((item) =>
                                item.id === row.id
                                  ? { ...item, endDate: e.target.value }
                                  : item,
                              ),
                            }))
                          }
                          placeholder="结束时间（如 2025-12）"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400 disabled:bg-slate-100 disabled:text-slate-400"
                        />
                      </div>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600">
                        <input
                          type="checkbox"
                          disabled={isStreaming}
                          checked={row.isCurrent}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              experience: prev.experience.map((item) =>
                                item.id === row.id
                                  ? { ...item, isCurrent: e.target.checked }
                                  : item,
                              ),
                            }))
                          }
                          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        目前在职
                      </label>
                      <textarea
                        rows={3}
                        disabled={isStreaming}
                        value={row.description}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            experience: prev.experience.map((item) =>
                              item.id === row.id
                                ? { ...item, description: e.target.value }
                                : item,
                            ),
                          }))
                        }
                        placeholder="用大白话描述你负责了什么、用了什么技术、做了哪些改进（AI 会帮你拆解成专业 STAR 要点，不造假数字）*"
                        className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs leading-relaxed outline-none focus:border-indigo-400"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 4. 项目经历 */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <FolderGit2 className="h-3.5 w-3.5 text-indigo-600" />
                  代表性项目经历
                </span>
                <button
                  type="button"
                  disabled={isStreaming}
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      projects: [...prev.projects, createEmptyProjectRow()],
                    }))
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  添加项目
                </button>
              </div>

              {draft.projects.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-3 py-2.5 text-xs text-slate-500">
                  点击右上角「添加项目」，突出你的个人全栈项目或核心业务项目。
                </p>
              ) : (
                <div className="space-y-3">
                  {draft.projects.map((row, idx) => (
                    <div
                      key={row.id}
                      className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/40 p-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-slate-500">
                          项目 #{idx + 1}
                        </span>
                        <button
                          type="button"
                          disabled={isStreaming}
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              projects: prev.projects.filter((item) => item.id !== row.id),
                            }))
                          }
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                          title="删除该项目"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          disabled={isStreaming}
                          value={row.name}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              projects: prev.projects.map((item) =>
                                item.id === row.id ? { ...item, name: e.target.value } : item,
                              ),
                            }))
                          }
                          placeholder="项目名称 *"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400"
                        />
                        <input
                          type="text"
                          disabled={isStreaming}
                          value={row.role}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              projects: prev.projects.map((item) =>
                                item.id === row.id ? { ...item, role: e.target.value } : item,
                              ),
                            }))
                          }
                          placeholder="担任角色（如 独立开发者）"
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400"
                        />
                      </div>
                      <input
                        type="text"
                        disabled={isStreaming}
                        value={row.techStackText}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            projects: prev.projects.map((item) =>
                              item.id === row.id
                                ? { ...item, techStackText: e.target.value }
                                : item,
                            ),
                          }))
                        }
                        placeholder="技术栈（逗号分隔，如 React, TypeScript, Express）"
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400"
                      />
                      <textarea
                        rows={3}
                        disabled={isStreaming}
                        value={row.description}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            projects: prev.projects.map((item) =>
                              item.id === row.id
                                ? { ...item, description: e.target.value }
                                : item,
                            ),
                          }))
                        }
                        placeholder="描述项目解决的问题、架构设计与你的核心贡献 *"
                        className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs leading-relaxed outline-none focus:border-indigo-400"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 5. 教育背景 */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <GraduationCap className="h-3.5 w-3.5 text-indigo-600" />
                  教育背景 <span className="text-rose-500">*</span>
                </span>
                <button
                  type="button"
                  disabled={isStreaming}
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      education: [...prev.education, createEmptyEducationRow()],
                    }))
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  添加学历
                </button>
              </div>

              <div className="space-y-2.5">
                {draft.education.map((row) => (
                  <div
                    key={row.id}
                    className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/40 p-3"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        disabled={isStreaming}
                        value={row.school}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            education: prev.education.map((item) =>
                              item.id === row.id ? { ...item, school: e.target.value } : item,
                            ),
                          }))
                        }
                        placeholder="学校名称 *"
                        className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400"
                      />
                      {draft.education.length > 1 && (
                        <button
                          type="button"
                          disabled={isStreaming}
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              education: prev.education.filter((item) => item.id !== row.id),
                            }))
                          }
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        type="text"
                        disabled={isStreaming}
                        value={row.degree}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            education: prev.education.map((item) =>
                              item.id === row.id ? { ...item, degree: e.target.value } : item,
                            ),
                          }))
                        }
                        placeholder="学历 *"
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400"
                      />
                      <input
                        type="text"
                        disabled={isStreaming}
                        value={row.major}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            education: prev.education.map((item) =>
                              item.id === row.id ? { ...item, major: e.target.value } : item,
                            ),
                          }))
                        }
                        placeholder="专业"
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400"
                      />
                      <input
                        type="text"
                        disabled={isStreaming}
                        value={row.graduationYear}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            education: prev.education.map((item) =>
                              item.id === row.id
                                ? { ...item, graduationYear: e.target.value }
                                : item,
                            ),
                          }))
                        }
                        placeholder="毕业年份"
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 6. 技能清单 */}
            <div className="space-y-1.5">
              <label
                htmlFor="gen-skills-input"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800"
              >
                <Wrench className="h-3.5 w-3.5 text-indigo-600" />
                核心技能清单 <span className="text-rose-500">*</span>
              </label>
              <textarea
                id="gen-skills-input"
                rows={2}
                disabled={isStreaming}
                value={draft.skillsText}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, skillsText: e.target.value }))
                }
                placeholder="用逗号或顿号分隔，例如：React, TypeScript, Node.js, Tailwind CSS, RAG"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 p-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-100"
              />
              {parsedSkills.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {parsedSkills.slice(0, 12).map((skill) => (
                    <span
                      key={skill}
                      className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700"
                    >
                      {skill}
                    </span>
                  ))}
                  {parsedSkills.length > 12 && (
                    <span className="text-[11px] text-slate-400">
                      +{parsedSkills.length - 12}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* 7. 证书与荣誉 */}
            <div className="space-y-1.5">
              <label
                htmlFor="gen-certifications-input"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800"
              >
                <GraduationCap className="h-3.5 w-3.5 text-indigo-600" />
                证书 / 荣誉（可选）
              </label>
              <textarea
                id="gen-certifications-input"
                rows={2}
                disabled={isStreaming}
                value={draft.certificationsText}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    certificationsText: e.target.value,
                  }))
                }
                placeholder="用逗号或顿号分隔，例如：英语六级（CET-6）, 阿里云 ACA 认证"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 p-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            {/* 8. 目标 JD（跨页共享） */}
            <div className="space-y-1.5">
              <label
                htmlFor="gen-jd-input"
                className="flex items-center justify-between text-xs font-semibold text-slate-800"
              >
                <span>目标岗位 JD（可选，跨页共享）</span>
                <span className="font-normal text-slate-400">定向对齐关键词</span>
              </label>
              <textarea
                id="gen-jd-input"
                rows={3}
                disabled={isStreaming}
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                placeholder="粘贴目标岗位 JD，AI 会优先放大与该 JD 匹配的经历亮点与技能词..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 p-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            {/* 9. 模型选择 */}
            <div className="space-y-1.5">
              <label
                htmlFor="gen-model-select"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-800"
              >
                <Cpu className="h-3.5 w-3.5 text-indigo-600" />
                <span>Gemini 推理模型</span>
              </label>
              <select
                id="gen-model-select"
                value={model}
                onChange={(e) => setModel(e.target.value as GeminiModel)}
                disabled={isStreaming}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 disabled:opacity-60"
              >
                {MODEL_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}（{opt.id}）
                  </option>
                ))}
              </select>
            </div>

            {/* 表单校验报错提示 */}
            {validationError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{validationError}</span>
              </div>
            )}

            {/* 提交与重置按钮 */}
            <div className="flex items-center gap-2 pt-1">
              {isStreaming ? (
                <button
                  type="button"
                  onClick={stop}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-rose-700"
                >
                  <Square className="h-4 w-4 fill-current" />
                  停止生成
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStartGenerate}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
                >
                  <Play className="h-4 w-4 fill-current" />
                  开始 AI 生成简历
                </button>
              )}

              <button
                type="button"
                disabled={isStreaming}
                onClick={handleResetAll}
                className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 transition hover:bg-slate-100 disabled:opacity-50"
                title="清空当前表单草稿与生成结果"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* 右侧：RAG 参考 + Phase 1 写作策略 + Phase 2 A4 成品简历与编辑导出 */}
      <div className="space-y-4">
        {sseError && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 print:hidden">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">简历生成过程出现错误</p>
              <p className="mt-0.5 text-xs leading-relaxed">{sseError}</p>
            </div>
          </div>
        )}

        {!hasResult ? (
          <div className="flex min-h-[460px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/70 p-8 text-center print:hidden">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <FilePlus2 className="h-7 w-7" />
            </div>
            <h2 className="text-base font-semibold text-slate-900">
              从大白话背景一键生成 ATS 友好 A4 简历
            </h2>
            <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-500">
              左侧填完基础经历（或直接点「填入示例数据」体验），AI 会先检索同岗位高分标杆，流式讲透写作策略，再生成可直接微调、导出
              PDF/Markdown 并一键送去「点评/优化」的成品简历。
            </p>
          </div>
        ) : (
          <>
            <div className="print:hidden">
              <RagReferences data={retrieved} loading={phase === 'retrieving'} />
            </div>
            {(text || isStreaming) && (
              <div className="print:hidden">
                <StreamOutput
                  title="Phase 1 · AI 写作策略与 JD 匹配思路（SSE 流式输出）"
                  text={text}
                  phase={phase}
                  statusMessage={statusMessage}
                  modelUsed={modelUsed}
                />
              </div>
            )}
            <ResumePreview
              resume={generatedResume}
              language={generatedLanguage}
              loading={phase === 'structuring'}
              onChange={(next) => setGeneratedResume(next, generatedLanguage)}
              onSendToReview={() => handleSendToPage('/review')}
              onSendToOptimize={() => handleSendToPage('/optimize')}
            />
          </>
        )}
      </div>
    </div>
  );
}
