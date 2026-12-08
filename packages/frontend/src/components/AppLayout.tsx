import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  CheckCircle2,
  Database,
  FileCheck2,
  FolderOpen,
  Sparkles,
  Wand2,
  FilePlus2,
} from 'lucide-react';
import type { GeminiModel } from '@resume-agent/shared';
import { useWorkspaceStore } from '../store/useWorkspaceStore';

interface HealthStatus {
  status: string;
  defaultModel: GeminiModel;
  hasApiKey: boolean;
  chroma: {
    connected: boolean;
    collection: string;
    count?: number;
  };
}

const ACTIVE_NAV_LINKS = [
  { to: '/review', label: '简历点评', icon: FileCheck2 },
  { to: '/optimize', label: '简历优化', icon: Wand2 },
  { to: '/generate', label: '简历生成', icon: FilePlus2 },
] as const;

const UPCOMING_NAV_ITEMS = [
  { label: '知识库', icon: FolderOpen },
] as const;

/**
 * 全站公共布局外壳：
 * - 统一顶部导航栏（多页切换 + 即将上线占位）
 * - 顶层统一执行一次 /api/health 探活，避免切页重复请求
 * - 同步后端 .env 默认模型到 Zustand 工作区
 */
export function AppLayout() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const syncDefaultModelOnce = useWorkspaceStore((s) => s.syncDefaultModelOnce);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: HealthStatus | null) => {
        if (!active || !data) return;
        setHealth(data);
        if (data.defaultModel) {
          syncDefaultModelOnce(data.defaultModel);
        }
      })
      .catch(() => {
        if (active) setHealth(null);
      });
    return () => {
      active = false;
    };
  }, [syncDefaultModelOnce]);

  return (
    <div className="min-h-screen bg-slate-50 print:min-h-0 print:bg-white">
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* 左侧品牌 */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900">
                Resume Agent
              </h1>
              <p className="text-xs text-slate-500">
                RAG 知识库增强 · 两阶段 SSE 流式简历工作台
              </p>
            </div>
          </div>

          {/* 中间导航 */}
          <nav
            aria-label="主导航"
            className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100/90 p-1"
          >
            {ACTIVE_NAV_LINKS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                    isActive
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`
                }
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </NavLink>
            ))}

            {UPCOMING_NAV_ITEMS.map(({ label, icon: Icon }) => (
              <span
                key={label}
                title="后续阶段即将上线"
                className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-400"
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
                <span className="rounded bg-slate-200/80 px-1 py-0.5 text-[10px] text-slate-500">
                  待开发
                </span>
              </span>
            ))}
          </nav>

          {/* 右侧实时服务诊断徽章 */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium ${
                health
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-slate-100 text-slate-500'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {health ? '后端在线' : '后端未连接'}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium ${
                health?.chroma.connected
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                  : 'border-amber-200 bg-amber-50 text-amber-700'
              }`}
            >
              <Database className="h-3.5 w-3.5" />
              {health?.chroma.connected
                ? `RAG 就绪 (${health.chroma.count ?? 0} 条)`
                : 'Chroma 未连接'}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 print:max-w-none print:p-0">
        <Outlet />
      </main>
    </div>
  );
}
