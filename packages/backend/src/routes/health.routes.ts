import { Router } from 'express';
import { env } from '../config/env.js';
import { checkChromaStatus } from '../rag/vectorstore.js';

export const healthRouter = Router();

healthRouter.get('/', async (_req, res) => {
  const chroma = await checkChromaStatus();
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    defaultModel: env.geminiModel,
    fallbackModel: env.geminiFallbackModel,
    embeddingModel: env.embeddingModel,
    hasApiKey: Boolean(
      env.geminiApiKey && env.geminiApiKey !== 'your_gemini_api_key_here',
    ),
    chroma,
  });
});
