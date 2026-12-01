import { execFile } from 'node:child_process';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// 解析 pdf-parse@1.1.1 的内部入口路径（避开 index.js 无 module.parent 时尝试读取测试文件的老坑）
const pdfParseEntry = require.resolve('pdf-parse/lib/pdf-parse.js');
const workerScript = path.join(__dirname, 'pdf-worker.cjs');

/**
 * 在纯净原生 Node 子进程中执行 pdf-parse@1.1.1：
 * 1. 彻底规避 tsx 的 CJS 转译钩子破坏 pdf-parse 内置 pdf.js 字节流解析（bad XRef entry）；
 * 2. 隔离异常/畸形 PDF 解析风险，并提供 15 秒超时保护。
 */
export async function parsePDF(filePath: string): Promise<string> {
  const resolvedPath = path.resolve(filePath);

  // 移除 NODE_OPTIONS，确保子进程不继承 tsx 的 loader 钩子
  const cleanEnv: NodeJS.ProcessEnv = { ...process.env };
  delete cleanEnv.NODE_OPTIONS;

  try {
    const { stdout } = await execFileAsync(
      process.execPath,
      [workerScript, pdfParseEntry, resolvedPath],
      {
        env: cleanEnv,
        timeout: 15_000,
        maxBuffer: 20 * 1024 * 1024,
      },
    );

    const parsed = JSON.parse(stdout) as { text?: string };
    return (parsed.text ?? '').trim();
  } catch (err) {
    const stderr =
      err && typeof err === 'object' && 'stderr' in err
        ? String((err as { stderr?: unknown }).stderr ?? '').trim()
        : '';
    const message =
      stderr || (err instanceof Error ? err.message : 'PDF 文件解析失败');
    throw new Error(`PDF 解析失败：${message}`);
  }
}
