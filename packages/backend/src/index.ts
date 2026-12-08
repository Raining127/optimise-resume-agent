import express from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import { ensureUploadDir } from './utils/file.utils.js';
import { healthRouter } from './routes/health.routes.js';
import { uploadRouter } from './routes/upload.routes.js';
import { reviewRouter } from './routes/review.routes.js';
import { optimizeRouter } from './routes/optimize.routes.js';
import { generateRouter } from './routes/generate.routes.js';
import { knowledgeRouter } from './routes/knowledge.routes.js';

/**
 * 兜底拦截 @google/generative-ai@0.24.1 流中止时的上游已知未捕获拒绝：
 * 客户端断开 SSE 触发 AbortSignal 时，SDK 内部 tee 出的后台聚合流会抛出
 * GoogleGenerativeAIAbortError / "Error reading from the stream" 且游离在外层 try/catch 之外。
 * 仅静默放行此类已知流中止异常，防止 Node 进程崩溃；其他异常照常打印排查。
 */
process.on('unhandledRejection', (reason) => {
  const errName = reason instanceof Error ? reason.name : '';
  const errMsg = reason instanceof Error ? reason.message : String(reason);
  const isKnownStreamAbort =
    errName === 'AbortError' ||
    errName === 'GoogleGenerativeAIAbortError' ||
    errMsg.includes('Request aborted when reading from the stream') ||
    errMsg.includes('Error reading from the stream') ||
    errMsg.includes('Failed to parse stream');

  if (isKnownStreamAbort) {
    return;
  }
  console.error('[UnhandledRejection]', reason);
});

const app = express();

app.use(cors());
app.use(express.json({ limit: '5mb' }));

// 确保上传目录就绪
ensureUploadDir();

// 挂载核心路由（健康检查 + 文件上传解析 + 流式点评 + 流式优化 + 流式简历生成 + 知识库管理）
app.use('/api/health', healthRouter);
app.use('/api/upload', uploadRouter);
app.use('/api/review', reviewRouter);
app.use('/api/optimize', optimizeRouter);
app.use('/api/generate', generateRouter);
app.use('/api/knowledge', knowledgeRouter);

// 全局兜底错误处理
app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    console.error('[Express Error]', err);
    if (res.headersSent) return;
    const message = err instanceof Error ? err.message : '服务器内部错误';
    res.status(500).json({ error: message });
  },
);

app.listen(env.port, () => {
  console.log('\n🚀 Resume Agent Backend 已启动');
  console.log(`   地址: http://localhost:${env.port}`);
  console.log(`   环境配置: ${env.loadedEnvSource}`);
  console.log(`   默认模型: ${env.geminiModel}（备选降级: ${env.geminiFallbackModel}）`);
  console.log(`   向量集合: ${env.chromaHost}:${env.chromaPort} / ${env.chromaCollection}`);
  console.log(`   上传目录: ${env.uploadDir}\n`);
});
