import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Filter,
  Lightbulb,
  Loader2,
  Sparkles,
  Tag,
  Wand2,
} from 'lucide-react';
import type { OptimizeItem, OptimizeResult } from '@resume-agent/shared';

interface OptimizeResultViewProps {
  result: OptimizeResult | null;
  loading?: boolean;
}

type PriorityFilter = 'all' | OptimizeItem['priority'];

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

const CHANGE_TYPE_STYLE: Record<
  OptimizeItem['changeType'],
  { label: string; badge: string; border: string }
> = {
  quantify: {
    label: '量化成果',
    badge: 'bg-green-100 text-green-800 border-green-200',
    border: 'border-l-green-500',
  },
  keyword: {
    label: '关键词补充',
    badge: 'bg-blue-100 text-blue-800 border-blue-200',
    border: 'border-l-blue-500',
  },
  rewrite: {
    label: '表达精简',
    badge: 'bg-purple-100 text-purple-800 border-purple-200',
    border: 'border-l-purple-500',
  },
  add_section: {
    label: '补充模块',
    badge: 'bg-yellow-100 text-yellow-800 border-yellow-200',
    border: 'border-l-yellow-500',
  },
} as const;


const MISSING_ORIGINAL_MARKER = '[当前简历缺失此项]';

/**
 * 将改写文本中的 “[待补充: ...]” 占位符高亮渲染，提醒用户替换为真实数据
 */
function renderSuggestedText(text: string) {
  const parts = text.split(/(\[待补充[:：][^\]]+\])/g);
  return parts.map((part, idx) => {
    if (/^\[待补充[:：][^\]]+\]$/.test(part)) {
      return (
        <span
          key={idx}
          className="mx-0.5 inline-block rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800"
        >
          {part}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function OptimizeResultView({
  result,
  loading = false,
}: OptimizeResultViewProps) {
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const sortedItems = useMemo(() => {
    if (!result) return [];
    return [...result.items]
      .filter((item) => item.suggested.trim().length > 0)
      .sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);
  }, [result]);

  const counts = useMemo(() => {
    return {
      all: sortedItems.length,
      high: sortedItems.filter((i) => i.priority === 'high').length,
      medium: sortedItems.filter((i) => i.priority === 'medium').length,
      low: sortedItems.filter((i) => i.priority === 'low').length,
    };
  }, [sortedItems]);

  const visibleItems = useMemo(() => {
    if (priorityFilter === 'all') return sortedItems;
    return sortedItems.filter((item) => item.priority === priorityFilter);
  }, [sortedItems, priorityFilter]);

  const atsKeywords = useMemo(() => {
    if (!result) return [];
    return Array.from(
      new Set(result.atsKeywords.map((kw) => kw.trim()).filter(Boolean)),
    );
  }, [result]);

  const handleCopy = async (key: string, textToCopy: string) => {
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // 忽略剪贴板权限异常
    }
  };

  if (loading && !result) {
    return (
      <div className="rounded-2xl border border-indigo-100 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-3 text-indigo-700">
          <Loader2 className="h-5 w-5 animate-spin" />
          <div>
            <p className="text-sm font-semibold">
              Phase 2 · 正在整理逐段「原文 vs 改写」对比卡片...
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              正在结合 Phase 1 精修思路进行 Zod Schema 严格校验与 ATS 关键词提取
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!result) return null;

  return (
    <div className="space-y-4">
      {/* 1. 整体优化策略总结 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Wand2 className="h-4 w-4 text-indigo-600" />
          <h2 className="text-sm font-semibold text-slate-900">
            Phase 2 · 整体优化策略总结
          </h2>
        </div>
        <p className="mt-2.5 text-sm leading-relaxed text-slate-700">
          {result.overallAdvice}
        </p>
      </section>

      {/* 2. ATS 核心关键词建议面板 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Tag className="h-4 w-4 text-indigo-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              建议强化的 ATS 核心关键词
            </h3>
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
              {atsKeywords.length} 个
            </span>
          </div>

          {atsKeywords.length > 0 && (
            <button
              type="button"
              onClick={() => void handleCopy('all-keywords', atsKeywords.join('、'))}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
            >
              {copiedKey === 'all-keywords' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                  已复制全部
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  一键复制全部
                </>
              )}
            </button>
          )}
        </div>

        {atsKeywords.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            当前简历的岗位核心关键词覆盖已较完整，无需额外堆砌。
          </p>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {atsKeywords.map((kw) => {
              const key = `kw-${kw}`;
              const isCopied = copiedKey === key;
              return (
                <button
                  key={kw}
                  type="button"
                  onClick={() => void handleCopy(key, kw)}
                  title="点击复制该关键词"
                  className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50/70 px-3 py-1 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100"
                >
                  <span>{kw}</span>
                  {isCopied ? (
                    <Check className="h-3 w-3 text-emerald-600" />
                  ) : (
                    <Copy className="h-3 w-3 opacity-60" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. 逐段「原文 vs 改写」Diff 对比卡片列表 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              逐段「原文 vs 改写」对照清单
            </h3>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
              共 {counts.all} 条
            </span>
          </div>

          {/* 优先级筛选栏 */}
          <div className="flex flex-wrap items-center gap-1.5">
            <Filter className="mr-0.5 h-3.5 w-3.5 text-slate-400" />
            {(
              [
                { key: 'all', label: '全部', count: counts.all },
                { key: 'high', label: '高优先', count: counts.high },
                { key: 'medium', label: '中优先', count: counts.medium },
                { key: 'low', label: '低优先', count: counts.low },
              ] as const
            ).map((tab) => {
              const active = priorityFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setPriorityFilter(tab.key)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    active
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 text-[10px] ${
                      active ? 'bg-white/20 text-white' : 'bg-white text-slate-500'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {visibleItems.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            当前筛选条件下暂无优化建议，试试切换到「全部」查看。
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {visibleItems.map((item, idx) => {
              const style = PRIORITY_STYLE[item.priority];
              const changeTypeStyle = CHANGE_TYPE_STYLE[item.changeType];
              const copyKey = `item-${idx}-${item.section}`;
              const isCopied = copiedKey === copyKey;
              const isMissingOriginal =
                item.original.trim() === MISSING_ORIGINAL_MARKER ||
                item.original.includes('缺失此项');

              return (
                <article
                  key={`${item.section}-${idx}`}
                  className={`rounded-xl border border-slate-200 border-l-4 ${style.border} bg-slate-50/40 p-4`}
                >
                  {/* 卡片头部：优先级 + 所属模块 + 一键复制 */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${style.badge}`}
                      >
                        {style.label}
                      </span>
                      <span className="rounded-md bg-white px-2 py-0.5 text-xs font-semibold text-slate-800 ring-1 ring-slate-200">
                        {item.section}
                      </span>
                      {changeTypeStyle && (
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${changeTypeStyle.badge}`}
                        >
                          {changeTypeStyle.label}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleCopy(copyKey, item.suggested)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                        isCopied
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:text-indigo-700'
                      }`}
                    >
                      {isCopied ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          已复制改写稿
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          复制改写稿
                        </>
                      )}
                    </button>
                  </div>

                  {/* 双栏 Diff 对比 */}
                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    {/* 原文 */}
                    <div className="rounded-xl border border-rose-200/70 bg-rose-50/40 p-3">
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-rose-700">
                          原简历表述
                        </span>
                        {isMissingOriginal && (
                          <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-medium text-rose-700">
                            建议新增模块
                          </span>
                        )}
                      </div>
                      <p
                        className={`whitespace-pre-wrap text-xs leading-relaxed ${
                          isMissingOriginal
                            ? 'italic text-rose-600/80'
                            : 'text-slate-700 line-through decoration-rose-300/80'
                        }`}
                      >
                        {item.original}
                      </p>
                    </div>

                    {/* 改写后 */}
                    <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3">
                      <div className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                        <ArrowRight className="h-3 w-3" />
                        <span>优化改写稿（可直接复用）</span>
                      </div>
                      <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-800">
                        {renderSuggestedText(item.suggested)}
                      </p>
                    </div>
                  </div>

                  {/* 改写理由 */}
                  <div className="mt-3 flex items-start gap-2 rounded-lg bg-white px-3 py-2 text-xs leading-relaxed text-slate-600 ring-1 ring-slate-200/70">
                    <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                    <p>
                      <span className="font-semibold text-slate-800">改写理由：</span>
                      {item.reason}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
