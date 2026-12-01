import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import type { UploadResumeResponse } from '@resume-agent/shared';

interface FileUploadProps {
  uploading: boolean;
  uploadResult: UploadResumeResponse | null;
  error: string | null;
  onSelectFile: (file: File) => void;
  onClear: () => void;
  disabled?: boolean;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function FileUpload({
  uploading,
  uploadResult,
  error,
  onSelectFile,
  onClear,
  disabled = false,
}: FileUploadProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onSelectFile(file);
    }
    // 重置 input 值，允许重新选择同名文件
    e.target.value = '';
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!disabled && !uploading) setDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (disabled || uploading) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onSelectFile(file);
    }
  };

  return (
    <div className="space-y-3">
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.doc,.docx"
        className="hidden"
        onChange={handleFileChange}
        disabled={disabled || uploading}
      />

      {!uploadResult ? (
        <div
          role="button"
          tabIndex={0}
          onClick={() => !disabled && !uploading && inputRef.current?.click()}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !disabled && !uploading) {
              inputRef.current?.click();
            }
          }}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-5 py-8 text-center transition-all ${
            disabled || uploading
              ? 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-75'
              : dragging
                ? 'cursor-pointer border-indigo-500 bg-indigo-50/70'
                : 'cursor-pointer border-slate-300 bg-slate-50/60 hover:border-indigo-400 hover:bg-indigo-50/30'
          }`}
        >
          {uploading ? (
            <>
              <Loader2 className="mb-3 h-9 w-9 animate-spin text-indigo-600" />
              <p className="text-sm font-medium text-slate-800">
                正在上传并解析简历文本...
              </p>
              <p className="mt-1 text-xs text-slate-500">
                支持 PDF / DOCX 自动提取纯文本
              </p>
            </>
          ) : (
            <>
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-indigo-100 text-indigo-600">
                <UploadCloud className="h-6 w-6" />
              </div>
              <p className="text-sm font-medium text-slate-800">
                点击选择或拖拽简历文件到此处
              </p>
              <p className="mt-1 text-xs text-slate-500">
                支持 <span className="font-medium text-slate-700">.pdf</span> /{' '}
                <span className="font-medium text-slate-700">.docx</span> /{' '}
                <span className="font-medium text-slate-700">.doc</span>，单文件最大 10MB
              </p>
            </>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                <FileText className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {uploadResult.filename}
                  </p>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  大小 {formatFileSize(uploadResult.size)} · 已提取{' '}
                  <span className="font-medium text-emerald-700">
                    {uploadResult.extractedText.length}
                  </span>{' '}
                  字纯文本
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                disabled={disabled}
                onClick={() => inputRef.current?.click()}
                className="rounded-lg px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100/70 disabled:opacity-50"
              >
                重选
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  setShowPreview(false);
                  onClear();
                }}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-100 hover:text-rose-600 disabled:opacity-50"
                title="移除文件"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mt-3 border-t border-emerald-200/70 pt-2.5">
            <button
              type="button"
              onClick={() => setShowPreview((prev) => !prev)}
              className="flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              {showPreview ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  收起解析文本预览
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  查看解析出的纯文本预览
                </>
              )}
            </button>
            {showPreview && (
              <pre className="mt-2 max-h-48 overflow-auto rounded-lg border border-slate-200 bg-white p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-slate-700">
                {uploadResult.extractedText}
              </pre>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}
    </div>
  );
}
