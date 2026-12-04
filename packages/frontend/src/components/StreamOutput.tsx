import ReactMarkdown from 'react-markdown';
import { Loader2, Sparkles } from 'lucide-react';
import type { StreamPhase } from '../hooks/useSSE';

interface StreamOutputProps {
  text: string;
  phase: StreamPhase;
  statusMessage: string;
  modelUsed: string | null;
  title?: string;
}

export function StreamOutput({
  text,
  phase,
  statusMessage,
  modelUsed,
  title = 'Phase 1 · AI 深度文字点评（SSE 流式输出）',
}: StreamOutputProps) {
  if (!text && phase === 'idle') return null;

  const isStreamingText = phase === 'streaming';
  const isGeneratingCard = phase === 'structuring';

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-indigo-600" />
          <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        </div>

        <div className="flex items-center gap-2">
          {modelUsed && (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
              {modelUsed}
            </span>
          )}
          {(isStreamingText || isGeneratingCard || phase === 'retrieving') && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
              <Loader2 className="h-3 w-3 animate-spin" />
              {statusMessage || '生成中...'}
            </span>
          )}
          {phase === 'done' && (
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
              已完成
            </span>
          )}
        </div>
      </div>

      <div className="px-5 py-4">
        {!text ? (
          <div className="flex items-center gap-2 py-6 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
            <span>{statusMessage || '正在等待大模型输出首个 token...'}</span>
          </div>
        ) : (
          <div className="markdown-body text-sm">
            <ReactMarkdown>{text}</ReactMarkdown>
            {isStreamingText && (
              <span className="ml-1 inline-block h-4 w-2 animate-pulse rounded-xs bg-indigo-500 align-middle" />
            )}
          </div>
        )}
      </div>
    </section>
  );
}
