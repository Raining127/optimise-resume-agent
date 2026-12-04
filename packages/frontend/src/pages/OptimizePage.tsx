import {
  AlertTriangle,
  Cpu,
  FileText,
  Play,
  RotateCcw,
  Square,
  Upload,
  Wand2,
} from 'lucide-react';
import {
  MODEL_OPTIONS,
  type GeminiModel,
  type OptimizeResult,
} from '@resume-agent/shared';
import { FileUpload } from '../components/FileUpload';
import { OptimizeResultView } from '../components/OptimizeResultView';
import { RagReferences } from '../components/RagReferences';
import { StreamOutput } from '../components/StreamOutput';
import { useResumeUpload } from '../hooks/useResumeUpload';
import { useSSE } from '../hooks/useSSE';
import { useWorkspaceStore } from '../store/useWorkspaceStore';

const SAMPLE_RESUME_PLACEHOLDER = `张三 | 前端开发工程师 | 3年经验
邮箱：zhangsan@example.com | GitHub：github.com/zhangsan

【工作经历】
某互联网公司 · 前端开发工程师（2023.06 - 至今）
- 负责公司后台管理系统的页面开发和接口联调
- 参与组件库维护和日常 Bug 修复

【技能清单】
熟悉 HTML、CSS、JavaScript、React、Vue、TypeScript、Git`;

export function OptimizePage() {
  const inputMode = useWorkspaceStore((s) => s.inputMode);
  const setInputMode = useWorkspaceStore((s) => s.setInputMode);
  const pastedText = useWorkspaceStore((s) => s.pastedText);
  const setPastedText = useWorkspaceStore((s) => s.setPastedText);
  const jobDescription = useWorkspaceStore((s) => s.jobDescription);
  const setJobDescription = useWorkspaceStore((s) => s.setJobDescription);
  const model = useWorkspaceStore((s) => s.model);
  const setModel = useWorkspaceStore((s) => s.setModel);
  const resetResumeInputs = useWorkspaceStore((s) => s.resetResumeInputs);

  const {
    uploading,
    uploadResult,
    error: uploadError,
    upload,
    reset: resetUpload,
  } = useResumeUpload();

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
  } = useSSE<OptimizeResult>({
    url: '/api/optimize/stream',
  });

  const canSubmit =
    !uploading &&
    !isStreaming &&
    (inputMode === 'upload'
      ? Boolean(uploadResult?.fileId)
      : pastedText.trim().length >= 10);

  const handleStartOptimize = () => {
    if (!canSubmit) return;

    const payload: Record<string, unknown> = {
      model,
      jobDescription: jobDescription.trim() || undefined,
    };

    if (inputMode === 'upload' && uploadResult) {
      payload.fileId = uploadResult.fileId;
    } else {
      payload.resumeText = pastedText.trim();
    }

    void start(payload);
  };

  const handleResetAll = () => {
    resetSSE();
    resetUpload();
    resetResumeInputs();
  };

  const hasResult = Boolean(text || retrieved || structured || phase !== 'idle');

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[410px_1fr]">
      {/* 左侧：输入控制面板（自动复用 Zustand 工作区简历与 JD） */}
      <aside className="space-y-4 lg:sticky lg:top-20">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          {/* 跨页复用提示 */}
          {canSubmit && !hasResult && (
            <div className="mb-4 rounded-xl border border-indigo-100 bg-indigo-50/70 px-3 py-2 text-xs text-indigo-700">
              已同步当前工作区简历{jobDescription.trim() ? '与目标 JD' : ''}，直接点击下方按钮即可开始逐段优化。
            </div>
          )}

          {/* 模式切换：上传文件 / 直接粘贴 */}
          <div className="mb-4 flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              disabled={isStreaming}
              onClick={() => setInputMode('upload')}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all ${
                inputMode === 'upload'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              上传 PDF / DOCX
            </button>
            <button
              type="button"
              disabled={isStreaming}
              onClick={() => setInputMode('paste')}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all ${
                inputMode === 'paste'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              粘贴简历文本
            </button>
          </div>

          {inputMode === 'upload' ? (
            <FileUpload
              uploading={uploading}
              uploadResult={uploadResult}
              error={uploadError}
              onSelectFile={(file) => {
                void upload(file);
              }}
              onClear={resetUpload}
              disabled={isStreaming}
            />
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="optimize-resume-text-input"
                  className="text-xs font-medium text-slate-700"
                >
                  简历纯文本内容
                </label>
                <button
                  type="button"
                  disabled={isStreaming}
                  onClick={() => setPastedText(SAMPLE_RESUME_PLACEHOLDER)}
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-800 disabled:opacity-50"
                >
                  填入示例简历
                </button>
              </div>
              <textarea
                id="optimize-resume-text-input"
                rows={8}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                disabled={isStreaming}
                placeholder="请在此粘贴你的完整简历文本（至少 10 个字）..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-xs leading-relaxed text-slate-800 outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-100 disabled:opacity-60"
              />
            </div>
          )}

          {/* 目标岗位 JD（可选） */}
          <div className="mt-4 space-y-1.5">
            <label
              htmlFor="optimize-jd-input"
              className="flex items-center justify-between text-xs font-medium text-slate-700"
            >
              <span>目标岗位描述 JD（可选，强烈建议填写）</span>
              <span className="font-normal text-slate-400">
                定向补充 ATS 关键词
              </span>
            </label>
            <textarea
              id="optimize-jd-input"
              rows={3}
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              disabled={isStreaming}
              placeholder="例如：高级前端工程师，要求精通 React / TypeScript、性能优化、微前端架构..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-xs leading-relaxed text-slate-800 outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-100 disabled:opacity-60"
            />
          </div>

          {/* 模型选择器 */}
          <div className="mt-4 space-y-1.5">
            <label
              htmlFor="optimize-model-select"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-700"
            >
              <Cpu className="h-3.5 w-3.5 text-indigo-600" />
              <span>Gemini 推理模型</span>
            </label>
            <select
              id="optimize-model-select"
              value={model}
              onChange={(e) => setModel(e.target.value as GeminiModel)}
              disabled={isStreaming}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 disabled:opacity-60"
            >
              {MODEL_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}（{opt.id}）
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500">
              {MODEL_OPTIONS.find((opt) => opt.id === model)?.description}
            </p>
          </div>

          {/* 主操作按钮 */}
          <div className="mt-5 flex items-center gap-2">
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
                disabled={!canSubmit}
                onClick={handleStartOptimize}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                <Play className="h-4 w-4 fill-current" />
                开始 AI 简历优化
              </button>
            )}

            <button
              type="button"
              disabled={isStreaming}
              onClick={handleResetAll}
              className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 transition hover:bg-slate-100 disabled:opacity-50"
              title="清空工作区与当前结果"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 流程架构与防幻觉小提示 */}
        <div className="rounded-2xl border border-slate-200/80 bg-white/70 px-4 py-3 text-xs text-slate-600">
          <p className="font-semibold text-slate-800">优化执行链路 & 护栏</p>
          <ol className="mt-1.5 list-decimal space-y-1 pl-4 leading-relaxed">
            <li>复用已解析简历文本与目标岗位 JD</li>
            <li>向 Chroma 检索 Top-5 高分参考标杆（RAG）</li>
            <li>Phase 1：SSE 逐字流式输出整体精修思路</li>
            <li>Phase 2：生成逐段「原文 vs 改写」Diff 清单（严禁造假，缺失数据标为黄色占位符）</li>
          </ol>
        </div>
      </aside>

      {/* 右侧：流式结果与 Diff 改写卡片展示区 */}
      <div className="space-y-4">
        {sseError && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">优化过程出现错误</p>
              <p className="mt-0.5 text-xs leading-relaxed">{sseError}</p>
            </div>
          </div>
        )}

        {!hasResult ? (
          <div className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/70 p-8 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <Wand2 className="h-7 w-7" />
            </div>
            <h2 className="text-base font-semibold text-slate-900">
              逐段「原文 vs 改写」精修，直接拿到可复制的成品文案
            </h2>
            <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-500">
              AI 会参考同类高分简历的 STAR 结构与量化表达，给出按高/中/低优先级排序的逐段改写建议与
              ATS 核心关键词，且严禁虚构经历与虚假数字。
            </p>
          </div>
        ) : (
          <>
            <RagReferences
              data={retrieved}
              loading={phase === 'retrieving'}
            />
            <StreamOutput
              title="Phase 1 · AI 精修思路（SSE 流式输出）"
              text={text}
              phase={phase}
              statusMessage={statusMessage}
              modelUsed={modelUsed}
            />
            <OptimizeResultView
              result={structured}
              loading={phase === 'structuring'}
            />
          </>
        )}
      </div>
    </div>
  );
}
