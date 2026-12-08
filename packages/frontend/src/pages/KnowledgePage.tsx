import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Database,
  FileCheck2,
  FileText,
  FolderOpen,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  KnowledgeDocSummary,
  KnowledgeDocumentDetail,
  KnowledgeListResponse,
  KnowledgeSearchResponse,
  KnowledgeUploadResponse,
} from '@resume-agent/shared';
import { useWorkspaceStore } from '../store/useWorkspaceStore';

type RightTab = 'preview' | 'search';

const MAX_BATCH_FILES = 10;
const ALLOWED_EXTS = ['.pdf', '.doc', '.docx'];

const SAMPLE_QUERIES = [
  {
    label: '前端 / React / TypeScript',
    query: '高级前端开发工程师，精通 React、TypeScript、性能优化、组件库与工程化搭建',
  },
  {
    label: '后端 / Node / 分布式系统',
    query: '后端开发工程师，熟悉 Node.js / Java、微服务架构、高并发缓存与数据库调优',
  },
];

function formatDateTime(iso?: string): string {
  if (!iso) return '历史建库样本';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getExtBadgeStyle(ext: string): string {
  const lower = ext.toLowerCase();
  if (lower === 'pdf') return 'bg-rose-50 text-rose-700 border-rose-200';
  if (lower === 'docx' || lower === 'doc') return 'bg-sky-50 text-sky-700 border-sky-200';
  return 'bg-slate-100 text-slate-600 border-slate-200';
}

function isAllowedResumeFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return ALLOWED_EXTS.some((ext) => lower.endsWith(ext));
}

export function KnowledgePage() {
  const navigate = useNavigate();
  const sendResumeToWorkspace = useWorkspaceStore((s) => s.sendResumeToWorkspace);
  const bumpKbVersion = useWorkspaceStore((s) => s.bumpKbVersion);

  // 左侧列表状态
  const [listData, setListData] = useState<KnowledgeListResponse | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [filterText, setFilterText] = useState('');

  // 批量上传入库状态
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [queuedFiles, setQueuedFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadReport, setUploadReport] = useState<KnowledgeUploadResponse | null>(null);

  // 右侧双 Tab 与文档预览状态
  const [rightTab, setRightTab] = useState<RightTab>('preview');
  const [selectedFilename, setSelectedFilename] = useState<string | null>(null);
  const [docDetail, setDocDetail] = useState<KnowledgeDocumentDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [copiedChunkId, setCopiedChunkId] = useState<string | null>(null);

  // 删除状态
  const [deletingName, setDeletingName] = useState<string | null>(null);

  // 在线 RAG 检索调试台状态
  const [searchQuery, setSearchQuery] = useState('');
  const [topK, setTopK] = useState<number>(5);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResult, setSearchResult] = useState<KnowledgeSearchResponse | null>(null);

  const fetchList = useCallback(async () => {
    setListLoading(true);
    setListError(null);
    try {
      const res = await fetch('/api/knowledge/list');
      const data = (await res.json()) as KnowledgeListResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || `请求失败（HTTP ${res.status}）`);
      }
      setListData(data);
    } catch (err) {
      setListError(err instanceof Error ? err.message : '加载知识库列表失败');
    } finally {
      setListLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchList();
  }, [fetchList]);

  const loadDocumentDetail = useCallback(async (filename: string) => {
    setSelectedFilename(filename);
    setRightTab('preview');
    setDetailLoading(true);
    setDetailError(null);
    try {
      const res = await fetch(`/api/knowledge/document/${encodeURIComponent(filename)}`);
      const data = (await res.json()) as KnowledgeDocumentDetail & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || `加载文档失败（HTTP ${res.status}）`);
      }
      setDocDetail(data);
    } catch (err) {
      setDocDetail(null);
      setDetailError(err instanceof Error ? err.message : '加载文档分块失败');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  // 过滤文档列表
  const filteredDocs = useMemo<KnowledgeDocSummary[]>(() => {
    const docs = listData?.documents ?? [];
    const kw = filterText.trim().toLowerCase();
    if (!kw) return docs;
    return docs.filter(
      (doc) =>
        doc.filename.toLowerCase().includes(kw) ||
        doc.preview.toLowerCase().includes(kw),
    );
  }, [listData, filterText]);

  // 添加待上传文件队列（前端先拦截非法格式与超限）
  const appendFilesToQueue = (incoming: FileList | File[]) => {
    setUploadError(null);
    const arr = Array.from(incoming);
    const invalid = arr.filter((f) => !isAllowedResumeFile(f));
    const valid = arr.filter(isAllowedResumeFile);

    if (invalid.length > 0) {
      setUploadError(
        `已忽略不支持的文件：${invalid.map((f) => f.name).join('、')}（仅支持 PDF / DOC / DOCX）`,
      );
    }

    if (valid.length === 0) return;

    setQueuedFiles((prev) => {
      const map = new Map<string, File>();
      for (const f of prev) map.set(f.name, f);
      for (const f of valid) map.set(f.name, f);
      const merged = [...map.values()];
      if (merged.length > MAX_BATCH_FILES) {
        setUploadError(`单次批量上传最多 ${MAX_BATCH_FILES} 份文件，已自动保留前 ${MAX_BATCH_FILES} 份`);
        return merged.slice(0, MAX_BATCH_FILES);
      }
      return merged;
    });
  };

  const handleBatchUpload = async () => {
    if (queuedFiles.length === 0 || uploading) return;
    setUploading(true);
    setUploadError(null);
    setUploadReport(null);

    try {
      const formData = new FormData();
      for (const file of queuedFiles) {
        formData.append('files', file);
      }

      const res = await fetch('/api/knowledge/upload', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json()) as KnowledgeUploadResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || `入库请求失败（HTTP ${res.status}）`);
      }

      setUploadReport(data);
      setQueuedFiles([]);

      if (data.successCount > 0) {
        bumpKbVersion();
        await fetchList();
        const firstSuccess = data.results.find((r) => r.status !== 'error');
        if (firstSuccess) {
          void loadDocumentDetail(firstSuccess.filename);
        }
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : '批量上传入库失败');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteDocument = async (filename: string) => {
    if (deletingName) return;
    const confirmed = window.confirm(
      `确认从知识库中删除「${filename}」的所有向量块吗？\n（删除后不会影响你本地的原始文件，之后可随时重新上传入库）`,
    );
    if (!confirmed) return;

    setDeletingName(filename);
    try {
      const res = await fetch(`/api/knowledge/document/${encodeURIComponent(filename)}`, {
        method: 'DELETE',
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || `删除失败（HTTP ${res.status}）`);
      }

      if (selectedFilename === filename) {
        setSelectedFilename(null);
        setDocDetail(null);
      }
      bumpKbVersion();
      await fetchList();
    } catch (err) {
      setListError(err instanceof Error ? err.message : '删除文档失败');
    } finally {
      setDeletingName(null);
    }
  };

  const handleCopyChunk = async (chunkId: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedChunkId(chunkId);
      setTimeout(() => setCopiedChunkId((curr) => (curr === chunkId ? null : curr)), 1600);
    } catch {
      // 忽略剪贴板权限异常
    }
  };

  const handleSendToPage = (target: '/review' | '/optimize') => {
    if (!docDetail?.fullText) return;
    sendResumeToWorkspace(docDetail.fullText);
    navigate(target);
  };

  const handleRunSearch = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? searchQuery).trim();
    if (q.length < 2 || searching) return;

    setSearching(true);
    setSearchError(null);
    try {
      const res = await fetch('/api/knowledge/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, topK }),
      });
      const data = (await res.json()) as KnowledgeSearchResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || `检索失败（HTTP ${res.status}）`);
      }
      setSearchResult(data);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : '在线 RAG 检索失败');
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* 顶部标题与 4 项统计卡片 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <FolderOpen className="h-5 w-5 text-indigo-600" />
            RAG 向量知识库管理
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            以 Chroma 集合为唯一事实来源：在线上传 PDF/DOCX 立即切块向量化入库，随时预览分块或测试余弦检索命中效果
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchList()}
          disabled={listLoading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${listLoading ? 'animate-spin' : ''}`} />
          刷新知识库
        </button>
      </div>

      {/* 统计卡 */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Chroma 状态</span>
            <Database className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-sm font-bold text-slate-900">
            {listData?.connected ? (
              <>
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                已连接
              </>
            ) : (
              <>
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                {listLoading ? '检测中...' : '未连接'}
              </>
            )}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>当前向量集合</span>
            <Sparkles className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 truncate font-mono text-sm font-bold text-indigo-700">
            {listData?.collection ?? 'resume-kb-gemini'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>标杆简历份数</span>
            <FileText className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-xl font-bold text-slate-900">
            {listData?.totalDocuments ?? 0}
            <span className="ml-1 text-xs font-normal text-slate-400">份</span>
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>向量文本块总数</span>
            <Layers className="h-4 w-4 text-sky-500" />
          </div>
          <p className="mt-2 text-xl font-bold text-slate-900">
            {listData?.totalChunks ?? 0}
            <span className="ml-1 text-xs font-normal text-slate-400">chunks</span>
          </p>
        </div>
      </div>

      {/* Chroma 未连接告警 */}
      {listData?.warning && (
        <div className="flex flex-wrap items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div className="space-y-1">
            <p className="font-semibold">{listData.warning}</p>
            <p className="text-amber-800">
              请在项目根目录新开终端运行：
              <code className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[11px]">
                chroma run --path ./chroma
              </code>
              ，启动后点击右上角「刷新知识库」。
            </p>
          </div>
        </div>
      )}

      {listError && (
        <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          <XCircle className="h-4 w-4 shrink-0" />
          <span>{listError}</span>
        </div>
      )}

      {/* 主体两栏布局 */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* 左侧（5 列）：批量上传入库 + 文档列表 */}
        <div className="space-y-4 lg:col-span-5">
          {/* 批量上传入库卡片 */}
          <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Upload className="h-4 w-4 text-indigo-600" />
                上传简历直接入库
              </h3>
              <span className="text-[11px] text-slate-400">
                同名自动覆盖 · 单次最多 {MAX_BATCH_FILES} 份
              </span>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files.length > 0) {
                  appendFilesToQueue(e.dataTransfer.files);
                }
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`cursor-pointer rounded-xl border-2 border-dashed p-4 text-center transition ${
                isDragging
                  ? 'border-indigo-500 bg-indigo-50/70'
                  : 'border-slate-200 bg-slate-50/70 hover:border-indigo-300 hover:bg-indigo-50/30'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.doc,.docx"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    appendFilesToQueue(e.target.files);
                  }
                  e.target.value = '';
                }}
              />
              <Upload className="mx-auto h-6 w-6 text-indigo-500" />
              <p className="mt-1.5 text-xs font-semibold text-slate-700">
                拖拽或点击选择 PDF / DOC / DOCX 标杆简历
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                自动按段落智能切块（800 字/块）并调 gemini-embedding-001 向量化写入
              </p>
            </div>

            {/* 待上传文件队列 */}
            {queuedFiles.length > 0 && (
              <div className="mt-3 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span className="font-medium">已选 {queuedFiles.length} 份待入库</span>
                  <button
                    type="button"
                    onClick={() => setQueuedFiles([])}
                    disabled={uploading}
                    className="text-slate-400 hover:text-rose-600 disabled:opacity-50"
                  >
                    清空队列
                  </button>
                </div>

                <ul className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                  {queuedFiles.map((file) => (
                    <li
                      key={file.name}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
                    >
                      <span className="truncate font-medium text-slate-700">{file.name}</span>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-[11px] text-slate-400">
                          {(file.size / 1024).toFixed(0)} KB
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setQueuedFiles((prev) => prev.filter((f) => f.name !== file.name))
                          }
                          disabled={uploading}
                          className="text-slate-400 hover:text-rose-600"
                          aria-label={`移除 ${file.name}`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  onClick={() => void handleBatchUpload()}
                  disabled={uploading || !listData?.connected}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {uploading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      正在解析切块并向量化入库...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      解析并向量化入库（{queuedFiles.length} 份）
                    </>
                  )}
                </button>
              </div>
            )}

            {uploadError && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {uploadError}
              </div>
            )}

            {/* 批量入库逐文件结果明细 */}
            {uploadReport && (
              <div className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-slate-50/90 p-3">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                  <span>
                    本次入库结果：成功 {uploadReport.successCount} 份
                    {uploadReport.errorCount > 0 ? `，失败 ${uploadReport.errorCount} 份` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => setUploadReport(null)}
                    className="text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <ul className="space-y-1.5">
                  {uploadReport.results.map((item) => (
                    <li
                      key={item.filename}
                      className="flex items-start justify-between gap-2 rounded-lg bg-white px-2.5 py-2 text-xs shadow-2xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-800">{item.filename}</p>
                        {item.status === 'error' ? (
                          <p className="mt-0.5 text-[11px] text-rose-600">{item.error}</p>
                        ) : (
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            写入 {item.chunkCount} 块 · {item.chars} 字
                            {item.replacedChunks ? `（替换旧 ${item.replacedChunks} 块）` : ''}
                          </p>
                        )}
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          item.status === 'created'
                            ? 'bg-emerald-50 text-emerald-700'
                            : item.status === 'replaced'
                              ? 'bg-indigo-50 text-indigo-700'
                              : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {item.status === 'created'
                          ? '新建入库'
                          : item.status === 'replaced'
                            ? '已覆盖'
                            : '失败'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* 已入库文档列表 */}
          <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                已入库标杆简历（{filteredDocs.length}）
              </h3>
            </div>

            <div className="relative mb-3">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="按文件名或摘要关键词筛选..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-8 pl-8 text-xs text-slate-800 outline-none transition focus:border-indigo-400 focus:bg-white"
              />
              {filterText && (
                <button
                  type="button"
                  onClick={() => setFilterText('')}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {listLoading ? (
              <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                正在读取 Chroma 向量文档列表...
              </div>
            ) : filteredDocs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-400">
                {filterText ? '未匹配到相关简历，试试更换筛选关键词' : '知识库暂无文档，可在上方上传 PDF/DOCX 入库'}
              </div>
            ) : (
              <ul className="max-h-[520px] space-y-2 overflow-y-auto pr-1">
                {filteredDocs.map((doc) => {
                  const isSelected = selectedFilename === doc.filename;
                  const isDeleting = deletingName === doc.filename;
                  return (
                    <li
                      key={doc.filename}
                      onClick={() => void loadDocumentDetail(doc.filename)}
                      className={`group cursor-pointer rounded-xl border p-3 transition ${
                        isSelected
                          ? 'border-indigo-400 bg-indigo-50/60 shadow-2xs'
                          : 'border-slate-200/80 bg-white hover:border-indigo-200 hover:bg-slate-50/70'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${getExtBadgeStyle(doc.ext)}`}
                            >
                              {doc.ext}
                            </span>
                            <p className="truncate text-xs font-bold text-slate-900">
                              {doc.filename}
                            </p>
                          </div>
                          <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-slate-500">
                            {doc.preview || '（无摘要文本）'}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                            <span>{doc.chunkCount} 块</span>
                            <span>·</span>
                            <span>{doc.totalChars} 字</span>
                            <span>·</span>
                            <span>{formatDateTime(doc.uploadedAt)}</span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteDocument(doc.filename);
                          }}
                          disabled={isDeleting}
                          title={`删除 ${doc.filename}`}
                          className="shrink-0 rounded-lg p-1.5 text-slate-400 opacity-70 transition hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100 disabled:opacity-40"
                        >
                          {isDeleting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        {/* 右侧（7 列）：双 Tab 面板（分块预览 / 在线 RAG 检索调试台） */}
        <div className="lg:col-span-7">
          <section className="rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
            {/* 顶部 Tab 栏 */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 px-4 py-3">
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setRightTab('preview')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    rightTab === 'preview'
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  文档分块预览
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('search')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    rightTab === 'search'
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Search className="h-3.5 w-3.5" />
                  在线 RAG 检索调试台
                </button>
              </div>

              {rightTab === 'preview' && docDetail && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSendToPage('/review')}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                  >
                    <FileCheck2 className="h-3.5 w-3.5" />
                    送去点评
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSendToPage('/optimize')}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    送去优化
                  </button>
                </div>
              )}
            </div>

            {/* Tab 1：文档分块预览 */}
            {rightTab === 'preview' && (
              <div className="p-4">
                {detailLoading ? (
                  <div className="flex items-center justify-center gap-2 py-20 text-xs text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    正在读取分块内容...
                  </div>
                ) : detailError ? (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
                    {detailError}
                  </div>
                ) : !docDetail ? (
                  <div className="flex flex-col items-center justify-center py-20 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-500">
                      <Layers className="h-6 w-6" />
                    </div>
                    <p className="mt-3 text-sm font-semibold text-slate-700">
                      在左侧点击任意简历查看向量分块详情
                    </p>
                    <p className="mt-1 max-w-sm text-xs text-slate-400">
                      你可以检查每段文本的切块边界与字数，也可以一键把知识库里的标杆简历送去「简历点评」或「逐段优化」测试体验。
                    </p>
                    <button
                      type="button"
                      onClick={() => setRightTab('search')}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                    >
                      或切换到在线 RAG 检索调试台
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* 文档头部信息 */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${getExtBadgeStyle(docDetail.ext)}`}
                          >
                            {docDetail.ext}
                          </span>
                          <h4 className="truncate text-sm font-bold text-slate-900">
                            {docDetail.filename}
                          </h4>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">
                          共 {docDetail.chunkCount} 个向量块 · 累计 {docDetail.totalChars} 字 ·{' '}
                          {formatDateTime(docDetail.uploadedAt)}
                        </p>
                      </div>
                    </div>

                    {/* 逐块内容 */}
                    <div className="max-h-[600px] space-y-3 overflow-y-auto pr-1">
                      {docDetail.chunks.map((chunk) => (
                        <div
                          key={chunk.id}
                          className="rounded-xl border border-slate-200/80 bg-white p-3.5 transition hover:border-indigo-200"
                        >
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-700">
                                Chunk #{chunk.chunkIndex + 1}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {chunk.chars} 字
                              </span>
                              <span className="hidden font-mono text-[10px] text-slate-300 sm:inline">
                                {chunk.id}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleCopyChunk(chunk.id, chunk.content)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                            >
                              {copiedChunkId === chunk.id ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-600" />
                                  已复制
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  复制文本
                                </>
                              )}
                            </button>
                          </div>
                          <pre className="whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-slate-700">
                            {chunk.content}
                          </pre>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Tab 2：在线 RAG 检索调试台 */}
            {rightTab === 'search' && (
              <div className="space-y-4 p-4">
                <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3.5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="rag-debug-query"
                      className="text-xs font-bold text-slate-800"
                    >
                      输入目标岗位、技能关键词或一段简历经历
                    </label>
                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="text-slate-500">Top-K：</span>
                      {[3, 5, 8].map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setTopK(k)}
                          className={`rounded-lg px-2 py-0.5 text-xs font-semibold transition ${
                            topK === k
                              ? 'bg-indigo-600 text-white'
                              : 'bg-white text-slate-600 hover:bg-indigo-50'
                          }`}
                        >
                          Top {k}
                        </button>
                      ))}
                    </div>
                  </div>

                  <textarea
                    id="rag-debug-query"
                    rows={3}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="例如：负责 React + TypeScript 大型中后台重构、Vite 构建优化、LLM SSE 流式交互..."
                    className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-800 outline-none transition focus:border-indigo-400"
                  />

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-slate-500">快速试试：</span>
                      {SAMPLE_QUERIES.map((sample) => (
                        <button
                          key={sample.label}
                          type="button"
                          onClick={() => {
                            setSearchQuery(sample.query);
                            void handleRunSearch(sample.query);
                          }}
                          className="rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-medium text-indigo-700 transition hover:bg-indigo-50"
                        >
                          {sample.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleRunSearch()}
                      disabled={searching || searchQuery.trim().length < 2}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {searching ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          向量检索中...
                        </>
                      ) : (
                        <>
                          <Search className="h-3.5 w-3.5" />
                          运行余弦检索
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {searchError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                    {searchError}
                  </div>
                )}

                {searchResult?.warning && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                    {searchResult.warning}
                  </div>
                )}

                {searchResult && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs text-slate-600">
                      <span className="flex items-center gap-1.5 font-semibold text-slate-800">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        从 <code className="font-mono text-indigo-700">{searchResult.collection}</code> 命中{' '}
                        {searchResult.hits.length} 条最相似片段
                      </span>
                    </div>

                    {searchResult.hits.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-400">
                        未检索到相似片段，请确认知识库已入库且 Chroma 正常运行
                      </div>
                    ) : (
                      <div className="max-h-[500px] space-y-3 overflow-y-auto pr-1">
                        {searchResult.hits.map((hit, idx) => {
                          const simPct =
                            typeof hit.similarity === 'number'
                              ? Math.round(hit.similarity * 100)
                              : null;
                          return (
                            <div
                              key={`${hit.filename}-${idx}`}
                              className="rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-2xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="flex h-5 w-5 items-center justify-center rounded-md bg-indigo-600 text-[11px] font-bold text-white">
                                    {idx + 1}
                                  </span>
                                  <span className="text-xs font-bold text-slate-900">
                                    {hit.filename}
                                  </span>
                                  {simPct !== null && (
                                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                                      相似度 {simPct}%
                                    </span>
                                  )}
                                </div>

                                <button
                                  type="button"
                                  onClick={() => void loadDocumentDetail(hit.filename)}
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800"
                                >
                                  查看全部块
                                  <ArrowRight className="h-3 w-3" />
                                </button>
                              </div>

                              {simPct !== null && (
                                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                                  <div
                                    className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-500"
                                    style={{ width: `${Math.max(6, Math.min(100, simPct))}%` }}
                                  />
                                </div>
                              )}

                              <pre className="mt-2.5 whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-slate-700">
                                {hit.content}
                              </pre>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
