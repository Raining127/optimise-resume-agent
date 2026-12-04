import express from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import { ensureUploadDir } from './utils/file.utils.js';
import { healthRouter } from './routes/health.routes.js';
import { uploadRouter } from './routes/upload.routes.js';
import { reviewRouter } from './routes/review.routes.js';
import { optimizeRouter } from './routes/optimize.routes.js';

const app = express();

app.use(cors());
app.use(express.json({ limit: '5mb' }));

// 确保上传目录就绪
ensureUploadDir();

// 挂载核心路由（健康检查 + 文件上传解析 + 流式简历点评 + 流式简历优化）
app.use('/api/health', healthRouter);
app.use('/api/upload', uploadRouter);
app.use('/api/review', reviewRouter);
app.use('/api/optimize', optimizeRouter);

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
