import { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Database,
  FileSearch,
} from 'lucide-react';
import type { SSERetrievedPayload } from '@resume-agent/shared';

interface RagReferencesProps {
  data: SSERetrievedPayload | null;
  loading?: boolean;
}

export function RagReferences({ data, loading = false }: RagReferencesProps) {
  const [expanded, setExpanded] = useState(false);

  if (loading && !data) {
    return (
      <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 px-4 py-3 text-sm text-indigo-700">
        <div className="flex items-center gap-2">
          <FileSearch className="h-4 w-4 animate-pulse" />
          <span>正在通过向量检索匹配 Chroma 知识库中的同岗位参考简历...</span>
        </div>
      </div>
    );
  }

  if (!data) return null;

  if (data.warning && data.references.length === 0) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
        <div className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <p className="font-medium">RAG 知识库暂未连接（已降级运行）</p>
            <p className="mt-0.5 leading-relaxed text-amber-700">{data.warning}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-slate-50/70"
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
            <Database className="h-4 w-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900">
              RAG 已命中 {data.references.length} 份同岗位参考标杆
            </p>
            <p className="text-xs text-slate-500">
              向量集合：{data.collection} · 作为本次对比评分依据
            </p>
          </div>
        </div>
        <span className="flex items-center gap-1 text-xs font-medium text-indigo-600">
          {expanded ? '收起片段' : '查看来源'}
          {expanded ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </span>
      </button>

      {expanded && (
        <div className="space-y-2 border-t border-slate-100 px-4 py-3">
          {data.references.map((ref, idx) => (
            <div
              key={`${ref.filename}-${idx}`}
              className="rounded-xl border border-slate-100 bg-slate-50/70 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-semibold text-slate-800">
                  #{idx + 1} {ref.filename}
                </span>
                {ref.similarity !== undefined && (
                  <span className="shrink-0 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                    余弦相似度 {(ref.similarity * 100).toFixed(1)}%
                  </span>
                )}
              </div>
              <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600">
                {ref.preview}...
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
