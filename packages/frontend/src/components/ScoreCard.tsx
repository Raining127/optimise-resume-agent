import {
  AlertCircle,
  Award,
  CheckCircle2,
  Compass,
  Lightbulb,
  Loader2,
  Sparkles,
} from 'lucide-react';
import type { ReviewResult } from '@resume-agent/shared';

interface ScoreCardProps {
  result: ReviewResult | null;
  loading?: boolean;
}

const SECTION_META: Array<{
  key: keyof ReviewResult['sections'];
  label: string;
  hint: string;
}> = [
  { key: 'completeness', label: '完整性', hint: '模块结构与核心信息齐全度' },
  { key: 'clarity', label: '清晰度', hint: '表达逻辑与快速扫读体验' },
  { key: 'impact', label: '影响力', hint: '量化成果与个人价值突出度' },
  { key: 'atsCompatibility', label: 'ATS 兼容性', hint: '岗位关键词密度与规范度' },
];

const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 } as const;

const PRIORITY_STYLE = {
  high: {
    label: '高优先级',
    badge: 'bg-rose-100 text-rose-700 border-rose-200',
    border: 'border-l-rose-500',
  },
  medium: {
    label: '中优先级',
    badge: 'bg-amber-100 text-amber-800 border-amber-200',
    border: 'border-l-amber-500',
  },
  low: {
    label: '低优先级',
    badge: 'bg-sky-100 text-sky-700 border-sky-200',
    border: 'border-l-sky-500',
  },
} as const;

function getScoreColor(score: number) {
  if (score >= 85) {
    return {
      stroke: '#10b981',
      bar: 'bg-emerald-500',
      text: 'text-emerald-700',
      badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      grade: '优秀 · 极具竞争力',
    };
  }
  if (score >= 70) {
    return {
      stroke: '#6366f1',
      bar: 'bg-indigo-500',
      text: 'text-indigo-700',
      badge: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      grade: '良好 · 局部提分空间大',
    };
  }
  if (score >= 55) {
    return {
      stroke: '#f59e0b',
      bar: 'bg-amber-500',
      text: 'text-amber-700',
      badge: 'bg-amber-50 text-amber-700 border-amber-200',
      grade: '中等 · 建议重点优化',
    };
  }
  return {
    stroke: '#f43f5e',
    bar: 'bg-rose-500',
    text: 'text-rose-700',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
    grade: '待重构 · 亟需完善亮点',
  };
}

export function ScoreCard({ result, loading = false }: ScoreCardProps) {
  if (loading && !result) {
    return (
      <div className="rounded-2xl border border-indigo-100 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-3 text-indigo-700">
          <Loader2 className="h-5 w-5 animate-spin" />
          <div>
            <p className="text-sm font-semibold">
              Phase 2 · 正在生成结构化多维评分卡...
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              正在结合 Phase 1 点评结论进行 Zod Schema 严格校验与结构化打分
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!result) return null;

  const score = Math.round(result.overallScore);
  const color = getScoreColor(score);
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (Math.min(100, Math.max(0, score)) / 100) * circumference;

  const sortedSuggestions = [...result.suggestions].sort(
    (a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority],
  );

  const missingKeywords = Array.from(
  new Set(result.missingKeywords.map((k) => k.trim()).filter(Boolean)),
);

  return (
    <section className="space-y-4">
      {/* 顶部总分与四维度雷达卡片 */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex items-center gap-2">
          <Award className="h-4 w-4 text-indigo-600" />
          <h2 className="text-sm font-semibold text-slate-900">
            Phase 2 · 结构化多维评分卡
          </h2>
        </div>

        <div className="grid gap-6 md:grid-cols-[200px_1fr]">
          {/* 环形综合评分 */}
          <div className="flex flex-col items-center justify-center rounded-xl bg-slate-50/80 p-4">
            <div className="relative h-28 w-28">
              <svg className="h-full w-full -rotate-90" viewBox="0 0 100 100">
                <circle
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="8"
                />
                <circle
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="none"
                  stroke={color.stroke}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className={`text-3xl font-bold tracking-tight ${color.text}`}>
                  {score}
                </span>
                <span className="text-[11px] text-slate-400">/ 100</span>
              </div>
            </div>
            <span
              className={`mt-3 rounded-full border px-2.5 py-0.5 text-xs font-medium ${color.badge}`}
            >
              {color.grade}
            </span>
          </div>

          {/* 四个细分维度进度条 + 总体评语 */}
          <div className="flex flex-col justify-between space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {SECTION_META.map(({ key, label, hint }) => {
                const value = Math.round(result.sections[key]);
                const barStyle = getScoreColor(value);
                return (
                  <div
                    key={key}
                    className="rounded-xl border border-slate-100 bg-slate-50/60 p-3"
                  >
                    <div className="flex items-baseline justify-between">
                      <span className="text-xs font-semibold text-slate-800">
                        {label}
                      </span>
                      <span className={`text-sm font-bold ${barStyle.text}`}>
                        {value}
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${barStyle.bar}`}
                        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] text-slate-500">{hint}</p>
                  </div>
                );
              })}
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-4 py-3 text-sm leading-relaxed text-slate-700">
              <span className="mr-1.5 font-semibold text-slate-900">总体评价：</span>
              {result.summary}
            </div>
          </div>
        </div>
      </div>

      {/* RAG 对比洞察卡片 */}
      <div className="rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50/80 to-violet-50/60 p-4">
        <div className="flex items-start gap-2.5">
          <Compass className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
          <div>
            <h3 className="text-sm font-semibold text-indigo-950">
              同类简历对比洞察（RAG 标杆对照）
            </h3>
            <p className="mt-1 text-sm leading-relaxed text-indigo-900/90">
              {result.comparativeInsights}
            </p>
          </div>
        </div>

        <div className="mt-3 flex items-start gap-2.5 border-t border-indigo-200/70 pt-3">
          <Lightbulb className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
          <div>
            <h3 className="text-sm font-semibold text-indigo-950">缺失关键词</h3>
            <div className="mt-1 flex flex-wrap gap-2">
              {
                missingKeywords.length > 0 ? missingKeywords.map((kw, idx) => (
                  <span
                    key={idx}
                    className="rounded-full border border-indigo-200 bg-white/80 px-2.5 py-0.5 text-xs font-medium text-indigo-800"
                  >
                    {kw}
                  </span>
                )) : (
                  <span className="text-sm text-slate-500">
                    未发现明显缺失的岗位关键词
                  </span>
                )
              }
            </div>
          </div>
        </div>
      </div>

      {/* 核心优势 & 主要不足双栏 */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-emerald-200/80 bg-white p-4 shadow-xs">
          <div className="mb-3 flex items-center gap-2 text-emerald-700">
            <CheckCircle2 className="h-4 w-4" />
            <h3 className="text-sm font-semibold">核心优势（{result.strengths.length}）</h3>
          </div>
          <ul className="space-y-2">
            {result.strengths.map((item, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2 text-sm leading-relaxed text-slate-700"
              >
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-amber-200/80 bg-white p-4 shadow-xs">
          <div className="mb-3 flex items-center gap-2 text-amber-700">
            <AlertCircle className="h-4 w-4" />
            <h3 className="text-sm font-semibold">主要不足（{result.weaknesses.length}）</h3>
          </div>
          <ul className="space-y-2">
            {result.weaknesses.map((item, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2 text-sm leading-relaxed text-slate-700"
              >
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* 优先级修改建议列表 */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex items-center gap-2">
          <Lightbulb className="h-4 w-4 text-indigo-600" />
          <h3 className="text-sm font-semibold text-slate-900">
            可落地修改建议（按优先级排序）
          </h3>
        </div>

        <div className="space-y-3">
          {sortedSuggestions.map((item, idx) => {
            const p = PRIORITY_STYLE[item.priority];
            return (
              <div
                key={idx}
                className={`rounded-xl border border-slate-200 border-l-4 ${p.border} bg-slate-50/40 p-4`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${p.badge}`}
                  >
                    {p.label}
                  </span>
                  <span className="rounded-md bg-slate-200/70 px-2 py-0.5 text-xs font-medium text-slate-700">
                    {item.section}
                  </span>
                </div>

                <p className="mt-2 text-sm leading-relaxed text-slate-800">
                  {item.suggestion}
                </p>

                {item.example && (
                  <div className="mt-2.5 rounded-lg border border-indigo-100 bg-indigo-50/50 px-3 py-2 text-xs leading-relaxed text-indigo-950">
                    <span className="mb-0.5 inline-flex items-center gap-1 font-semibold text-indigo-700">
                      <Sparkles className="h-3 w-3" />
                      参考改写示例：
                    </span>
                    <p className="mt-0.5">{item.example}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
