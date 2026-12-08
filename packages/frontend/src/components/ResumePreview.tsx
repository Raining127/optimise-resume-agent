import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  Loader2,
  Plus,
  Printer,
  Trash2,
  Wand2,
} from 'lucide-react';
import type { Resume, ResumeLanguage } from '@resume-agent/shared';
import {
  countResumePlaceholders,
  formatDateRange,
  formatResumeToMarkdown,
  isPlaceholderSegment,
  normalizeExternalUrl,
  parseTagList,
  PLACEHOLDER_PATTERN,
} from '../utils/resumeFormat';

interface ResumePreviewProps {
  resume: Resume | null;
  language: ResumeLanguage;
  loading?: boolean;
  onChange: (next: Resume) => void;
  onSendToReview: () => void;
  onSendToOptimize: () => void;
}

const SECTION_TITLES: Record<
  ResumeLanguage,
  {
    summary: string;
    experience: string;
    projects: string;
    skills: string;
    education: string;
    techSkills: string;
    softSkills: string;
    languages: string;
    techStack: string;
    honors: string;
    certifications: string;
  }
> = {
  zh: {
    summary: '个人总结',
    experience: '工作经历',
    projects: '项目经历',
    skills: '专业技能',
    education: '教育背景',
    techSkills: '核心技术',
    softSkills: '综合能力',
    languages: '语言能力',
    techStack: '技术栈',
    honors: '荣誉 / 课程',
    certifications: '证书与荣誉'
  },
  en: {
    summary: 'Professional Summary',
    experience: 'Work Experience',
    projects: 'Projects',
    skills: 'Skills',
    education: 'Education',
    techSkills: 'Technical',
    softSkills: 'Soft Skills',
    languages: 'Languages',
    techStack: 'Tech Stack',
    honors: 'Honors & Coursework',
    certifications: 'Certifications & Honors'
  },
};

/**
 * 逗号分隔技能输入框：
 * 聚焦期间保留用户正在键入的逗号与空格，防止实时 split/join 吞掉末尾分隔符；失焦时再规范化回显。
 */
function SkillCommaInput({
  label,
  values,
  onChange,
}: {
  label: string;
  values: string[];
  onChange: (next: string[]) => void;
}) {
  const [rawText, setRawText] = useState(() => values.join(', '));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setRawText(values.join(', '));
    }
  }, [values, focused]);

  return (
    <div className="space-y-1">
      <label className="text-xs font-semibold text-slate-700">{label}</label>
      <input
        type="text"
        value={rawText}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setRawText(values.join(', '));
        }}
        onChange={(e) => {
          const nextRaw = e.target.value;
          setRawText(nextRaw);
          onChange(parseTagList(nextRaw));
        }}
        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
      />
    </div>
  );
}

/**
 * 将正文中的 “[待补充: ...]” 或 “[To be added: ...]” 渲染为醒目的黄色提醒块
 */
function renderHighlightedText(text: string) {
  const splitRegex = new RegExp(`(${PLACEHOLDER_PATTERN.source})`, 'gi');
  const parts = text.split(splitRegex);
  return parts.map((part, idx) => {
    if (isPlaceholderSegment(part)) {
      return (
        <span
          key={idx}
          className="mx-0.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800 print:border print:border-amber-400 print:bg-transparent print:text-slate-900"
        >
          {part}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function ResumePreview({
  resume,
  language,
  loading = false,
  onChange,
  onSendToReview,
  onSendToOptimize,
}: ResumePreviewProps) {
  const [mode, setMode] = useState<'preview' | 'edit'>('preview');
  const [copiedMd, setCopiedMd] = useState(false);

  const placeholderCount = useMemo(
    () => (resume ? countResumePlaceholders(resume) : 0),
    [resume],
  );

  const labels = SECTION_TITLES[language] ?? SECTION_TITLES.zh;

  const handleCopyMarkdown = async () => {
    if (!resume) return;
    try {
      const md = formatResumeToMarkdown(resume, language);
      await navigator.clipboard.writeText(md);
      setCopiedMd(true);
      window.setTimeout(() => setCopiedMd(false), 1800);
    } catch {
      // 忽略剪贴板权限异常
    }
  };

  const handleDownloadMarkdown = () => {
    if (!resume) return;
    const md = formatResumeToMarkdown(resume, language);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = (resume.contact.name || 'resume').replace(/[\\/:*?"<>|]/g, '_');
    a.href = url;
    a.download = `${safeName}_简历.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePrintPdf = () => {
    if (!resume) return;

    if (placeholderCount > 0) {
      const proceed = window.confirm(
        `检测到简历中还有 ${placeholderCount} 处“[待补充: ...]”占位符尚未填写。\n\n点击「确定」直接打开打印/导出 PDF；\n点击「取消」返回，可切到「快捷编辑」补齐真实数字后再导出。`,
      );
      if (!proceed) {
        setMode('edit');
        return;
      }
    }

    if (mode !== 'preview') {
      setMode('preview');
      window.setTimeout(() => window.print(), 80);
    } else {
      window.print();
    }
  };

  if (loading && !resume) {
    return (
      <div className="rounded-2xl border border-indigo-100 bg-white p-6 shadow-xs print:hidden">
        <div className="flex items-center gap-3 text-indigo-700">
          <Loader2 className="h-5 w-5 animate-spin" />
          <div>
            <p className="text-sm font-semibold">
              Phase 2 · 正在排版生成结构化成品简历...
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              正在结合写作策略严格按 ResumeSchema 生成可编辑、可打印的 A4 简历数据
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!resume) return null;

  const contactLinks = [
    resume.contact.github
      ? {
          label: `GitHub: ${resume.contact.github}`,
          href: normalizeExternalUrl(resume.contact.github),
        }
      : null,
    resume.contact.linkedin
      ? {
          label: `LinkedIn: ${resume.contact.linkedin}`,
          href: normalizeExternalUrl(resume.contact.linkedin),
        }
      : null,
    resume.contact.website
      ? {
          label: resume.contact.website,
          href: normalizeExternalUrl(resume.contact.website),
        }
      : null,
  ].filter((item): item is { label: string; href: string | undefined } => Boolean(item));

  const contactMeta = [
    resume.contact.location,
    resume.contact.phone,
    resume.contact.email,
  ].filter(Boolean);

  return (
    <div className="space-y-4">
      {/* 顶部控制条：模式切换 + 导出 + 跨页闭环（打印时隐藏） */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* 预览 / 快捷编辑 切换 */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setMode('preview')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                mode === 'preview'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              A4 简历预览
            </button>
            <button
              type="button"
              onClick={() => setMode('edit')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                mode === 'edit'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Edit3 className="h-3.5 w-3.5" />
              快捷微调
              {placeholderCount > 0 && (
                <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                  {placeholderCount}
                </span>
              )}
            </button>
          </div>

          {/* 导出工具按钮组 */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrintPdf}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              <Printer className="h-3.5 w-3.5" />
              打印 / 导出 PDF
            </button>
            <button
              type="button"
              onClick={() => void handleCopyMarkdown()}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                copiedMd
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {copiedMd ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  已复制 Markdown
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  复制 Markdown
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              下载 .md
            </button>
          </div>
        </div>

        {/* 跨页联动区 */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <span className="text-xs text-slate-500">
            想检验这份成品简历的 ATS 得分或进一步逐段精修？一键带入工作区：
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onSendToReview}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              带此简历去点评 →
            </button>
            <button
              type="button"
              onClick={onSendToOptimize}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
            >
              <Wand2 className="h-3.5 w-3.5" />
              带此简历去优化 →
            </button>
          </div>
        </div>
      </section>

      {/* 未填占位符提醒横幅（打印时隐藏） */}
      {placeholderCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 print:hidden">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <p className="leading-relaxed">
              防幻觉护栏已生效：简历中有 <strong>{placeholderCount} 处</strong>{' '}
              黄色高亮的待补充量化指标（AI 严禁替你虚构数据），建议先点「快捷微调」填入真实数字后再导出 PDF。
            </p>
          </div>
          {mode === 'preview' && (
            <button
              type="button"
              onClick={() => setMode('edit')}
              className="shrink-0 rounded-lg bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-amber-700"
            >
              去补充数字
            </button>
          )}
        </div>
      )}

      {/* 视图 A：经典 ATS 友好单栏 A4 简历预览 */}
      {mode === 'preview' ? (
        <article className="resume-print-sheet mx-auto rounded-2xl border border-slate-200 bg-white px-7 py-8 text-slate-900 shadow-sm sm:px-10 sm:py-10 print:rounded-none print:border-0 print:p-0 print:shadow-none">
          {/* 抬头：姓名 + 联系信息 */}
          <header className="border-b-2 border-slate-900 pb-4 text-center">
            <h1 className="text-2xl font-bold tracking-tight text-slate-950">
              {resume.contact.name}
            </h1>
            {contactMeta.length > 0 && (
              <p className="mt-1.5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
                {contactMeta.map((item, idx) => (
                  <span key={idx} className="inline-flex items-center gap-2.5">
                    {idx > 0 && <span className="text-slate-300">|</span>}
                    <span>{item}</span>
                  </span>
                ))}
              </p>
            )}
            {contactLinks.length > 0 && (
              <p className="mt-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-indigo-700 print:text-slate-700">
                {contactLinks.map((link, idx) =>
                  link.href ? (
                    <a
                      key={idx}
                      href={link.href}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:underline"
                    >
                      {link.label}
                    </a>
                  ) : (
                    <span key={idx}>{link.label}</span>
                  ),
                )}
              </p>
            )}
          </header>

          {/* 个人总结 */}
          {resume.summary.trim() && (
            <section className="resume-section mt-5">
              <h2 className="border-b border-slate-300 pb-1 text-xs font-bold tracking-wider text-slate-900 uppercase">
                {labels.summary}
              </h2>
              <p className="mt-2 text-[13px] leading-relaxed text-slate-700">
                {renderHighlightedText(resume.summary)}
              </p>
            </section>
          )}

          {/* 工作经历 */}
          {resume.experience.length > 0 && (
            <section className="resume-section mt-5">
              <h2 className="border-b border-slate-300 pb-1 text-xs font-bold tracking-wider text-slate-900 uppercase">
                {labels.experience}
              </h2>
              <div className="mt-3 space-y-4">
                {resume.experience.map((exp, idx) => {
                  const dateRange = formatDateRange(
                    exp.startDate,
                    exp.endDate,
                    exp.isCurrent,
                    language,
                  );
                  return (
                    <div key={idx} className="resume-block">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="text-sm font-bold text-slate-900">
                          {exp.company}
                          <span className="mx-1.5 font-normal text-slate-400">·</span>
                          <span className="font-semibold text-slate-800">{exp.title}</span>
                        </div>
                        <div className="text-xs font-medium text-slate-500">
                          {[exp.location, dateRange].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                      {exp.bullets.length > 0 && (
                        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[13px] leading-relaxed text-slate-700">
                          {exp.bullets.map((bullet, bIdx) => (
                            <li key={bIdx}>{renderHighlightedText(bullet)}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* 项目经历 */}
          {resume.projects.length > 0 && (
            <section className="resume-section mt-5">
              <h2 className="border-b border-slate-300 pb-1 text-xs font-bold tracking-wider text-slate-900 uppercase">
                {labels.projects}
              </h2>
              <div className="mt-3 space-y-3.5">
                {resume.projects.map((proj, idx) => {
                  const dateRange = formatDateRange(
                    proj.startDate,
                    proj.endDate,
                    false,
                    language,
                  );
                  const projUrl = normalizeExternalUrl(proj.link);
                  return (
                    <div key={idx} className="resume-block">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="text-sm font-bold text-slate-900">
                          {proj.name}
                          {proj.role && (
                            <>
                              <span className="mx-1.5 font-normal text-slate-400">·</span>
                              <span className="text-xs font-semibold text-slate-700">
                                {proj.role}
                              </span>
                            </>
                          )}
                        </div>
                        {dateRange && (
                          <span className="text-xs font-medium text-slate-500">
                            {dateRange}
                          </span>
                        )}
                      </div>

                      {proj.techStack.length > 0 && (
                        <p className="mt-1 text-xs text-slate-600">
                          <span className="font-semibold text-slate-800">
                            {labels.techStack}：
                          </span>
                          {proj.techStack.join(language === 'en' ? ', ' : ' / ')}
                        </p>
                      )}

                      <p className="mt-1 text-[13px] leading-relaxed text-slate-700">
                        {renderHighlightedText(proj.description)}
                      </p>

                      {proj.link && (
                        <p className="mt-1 text-xs text-indigo-700 print:text-slate-600">
                          {projUrl ? (
                            <a
                              href={projUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="hover:underline"
                            >
                              {proj.link}
                            </a>
                          ) : (
                            proj.link
                          )}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* 专业技能 */}
          {(resume.skills.technical.length > 0 ||
            resume.skills.soft.length > 0 ||
            resume.skills.languages.length > 0) && (
            <section className="resume-section mt-5">
              <h2 className="border-b border-slate-300 pb-1 text-xs font-bold tracking-wider text-slate-900 uppercase">
                {labels.skills}
              </h2>
              <div className="mt-2 space-y-1 text-[13px] leading-relaxed text-slate-700">
                {resume.skills.technical.length > 0 && (
                  <p>
                    <span className="font-semibold text-slate-900">
                      {labels.techSkills}：
                    </span>
                    {resume.skills.technical.join(language === 'en' ? ', ' : '、')}
                  </p>
                )}
                {resume.skills.soft.length > 0 && (
                  <p>
                    <span className="font-semibold text-slate-900">
                      {labels.softSkills}：
                    </span>
                    {resume.skills.soft.join(language === 'en' ? ', ' : '、')}
                  </p>
                )}
                {resume.skills.languages.length > 0 && (
                  <p>
                    <span className="font-semibold text-slate-900">
                      {labels.languages}：
                    </span>
                    {resume.skills.languages.join(language === 'en' ? ', ' : '、')}
                  </p>
                )}
              </div>
            </section>
          )}

          {/* 教育背景 */}
          {resume.education.length > 0 && (
            <section className="resume-section mt-5">
              <h2 className="border-b border-slate-300 pb-1 text-xs font-bold tracking-wider text-slate-900 uppercase">
                {labels.education}
              </h2>
              <div className="mt-2.5 space-y-2.5">
                {resume.education.map((edu, idx) => {
                  const dateRange = formatDateRange(
                    edu.startDate,
                    edu.endDate,
                    false,
                    language,
                  );
                  return (
                    <div key={idx} className="resume-block">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="text-sm font-bold text-slate-900">
                          {edu.school}
                          <span className="ml-2 text-xs font-medium text-slate-700">
                            {[edu.degree, edu.major, edu.gpa ? `GPA ${edu.gpa}` : null]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </div>
                        {dateRange && (
                          <span className="text-xs font-medium text-slate-500">
                            {dateRange}
                          </span>
                        )}
                      </div>
                      {edu.honors.length > 0 && (
                        <p className="mt-0.5 text-xs text-slate-600">
                          <span className="font-medium text-slate-800">
                            {labels.honors}：
                          </span>
                          {edu.honors.join(language === 'en' ? ', ' : '、')}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* 证书与荣誉 */}
          {(() => {
            const certifications = (resume.certifications ?? [])
              .map((cert) => cert.trim())
              .filter(Boolean);
            if (certifications.length === 0) return null;
            return (
              <section className="resume-section mt-5">
                <h2 className="border-b border-slate-300 pb-1 text-xs font-bold tracking-wider text-slate-900 uppercase">
                  {labels.certifications}
                </h2>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-[13px] leading-relaxed text-slate-700">
                  {certifications.map((cert, idx) => (
                    <li key={idx} className="resume-block">
                      {renderHighlightedText(cert)}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })()}
        </article>
      ) : (
        /* 视图 B：结构化快捷微调态（标准受控表单，稳定无 contentEditable 坑） */
        <section className="space-y-5 rounded-2xl border border-indigo-200 bg-white p-5 shadow-xs print:hidden">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                快捷微调模式（修改后实时同步到 A4 预览与导出）
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                直接把其中的 [待补充: ...] 替换成你的真实指标，再切回「A4 简历预览」打印导出 PDF。
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMode('preview')}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              完成微调，看 A4 预览
            </button>
          </div>

          {/* 编辑个人总结 */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700">个人总结</label>
            <textarea
              rows={3}
              value={resume.summary}
              onChange={(e) => onChange({ ...resume, summary: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-xs leading-relaxed text-slate-800 outline-none focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          {/* 编辑工作经历要点 */}
          {resume.experience.length > 0 && (
            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-slate-700">工作经历要点</h4>
              {resume.experience.map((exp, expIdx) => (
                <div
                  key={expIdx}
                  className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/40 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      {exp.company} · {exp.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextExp = resume.experience.map((item, idx) =>
                          idx === expIdx
                            ? { ...item, bullets: [...item.bullets, ''] }
                            : item,
                        );
                        onChange({ ...resume, experience: nextExp });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-indigo-700"
                    >
                      <Plus className="h-3 w-3" />
                      新增要点
                    </button>
                  </div>
                  {exp.bullets.map((bullet, bIdx) => (
                    <div key={bIdx} className="flex items-start gap-2">
                      <textarea
                        rows={2}
                        value={bullet}
                        onChange={(e) => {
                          const nextExp = resume.experience.map((item, idx) => {
                            if (idx !== expIdx) return item;
                            const nextBullets = [...item.bullets];
                            nextBullets[bIdx] = e.target.value;
                            return { ...item, bullets: nextBullets };
                          });
                          onChange({ ...resume, experience: nextExp });
                        }}
                        className="flex-1 rounded-lg border border-slate-200 bg-white p-2 text-xs leading-relaxed text-slate-800 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
                      />
                      <button
                        type="button"
                        title="删除该要点"
                        onClick={() => {
                          const nextExp = resume.experience.map((item, idx) => {
                            if (idx !== expIdx) return item;
                            return {
                              ...item,
                              bullets: item.bullets.filter((_, i) => i !== bIdx),
                            };
                          });
                          onChange({ ...resume, experience: nextExp });
                        }}
                        className="mt-1 rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}

          {/* 编辑项目经历 */}
          {resume.projects.length > 0 && (
            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-slate-700">项目经历描述</h4>
              {resume.projects.map((proj, projIdx) => (
                <div
                  key={projIdx}
                  className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/40 p-3.5"
                >
                  <p className="text-xs font-semibold text-slate-900">
                    {proj.name}
                    {proj.role ? ` · ${proj.role}` : ''}
                  </p>
                  <textarea
                    rows={3}
                    value={proj.description}
                    onChange={(e) => {
                      const nextProjects = resume.projects.map((item, idx) =>
                        idx === projIdx
                          ? { ...item, description: e.target.value }
                          : item,
                      );
                      onChange({ ...resume, projects: nextProjects });
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
                  />
                </div>
              ))}
            </div>
          )}

          {/* 编辑专业技能（逗号分隔快捷修改） */}
          <div className="grid gap-3 md:grid-cols-3">
            <SkillCommaInput
              label="核心技术（逗号分隔）"
              values={resume.skills.technical}
              onChange={(technical) =>
                onChange({
                  ...resume,
                  skills: { ...resume.skills, technical },
                })
              }
            />
            <SkillCommaInput
              label="综合能力（逗号分隔）"
              values={resume.skills.soft}
              onChange={(soft) =>
                onChange({
                  ...resume,
                  skills: { ...resume.skills, soft },
                })
              }
            />
            <SkillCommaInput
              label="语言能力（逗号分隔）"
              values={resume.skills.languages}
              onChange={(languages) =>
                onChange({
                  ...resume,
                  skills: { ...resume.skills, languages },
                })
              }
            />
          </div>
          <div className="mt-3 max-w-xl">
            <SkillCommaInput
              label="证书 / 荣誉（逗号分隔）"
              values={resume.certifications ?? []}
              onChange={(certifications) =>
                onChange({ ...resume, certifications })
              }
            />
          </div>
        </section>
      )}
    </div>
  );
}
