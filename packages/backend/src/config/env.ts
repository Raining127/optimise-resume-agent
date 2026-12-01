import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import type { GeminiModel } from '@resume-agent/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// 从 packages/backend/src/config 回溯 4 级得到 Monorepo 根目录
export const PROJECT_ROOT = path.resolve(__dirname, '../../../..');

const rootEnvPath = path.join(PROJECT_ROOT, '.env');
const step1EnvPath = path.join(PROJECT_ROOT, 'demo-step1', '.env');

let loadedEnvSource = '系统环境变量';
if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
  loadedEnvSource = rootEnvPath;
} else if (fs.existsSync(step1EnvPath)) {
  // 学习过渡期友好回退：如果还没建根目录 .env，自动复用阶段 1 配好的 demo-step1/.env
  dotenv.config({ path: step1EnvPath });
  loadedEnvSource = step1EnvPath;
}

const ALLOWED_MODELS: readonly GeminiModel[] = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
];

function resolveModel(value: string | undefined, fallback: GeminiModel): GeminiModel {
  if (value && (ALLOWED_MODELS as readonly string[]).includes(value)) {
    return value as GeminiModel;
  }
  return fallback;
}

function resolveDir(envValue: string | undefined, defaultRelative: string): string {
  if (!envValue || !envValue.trim()) {
    return path.join(PROJECT_ROOT, defaultRelative);
  }
  return path.isAbsolute(envValue) ? envValue : path.resolve(PROJECT_ROOT, envValue);
}

export const env = {
  port: Number(process.env.PORT ?? 3001),
  geminiApiKey: process.env.GEMINI_API_KEY ?? '',
  // 标准默认主模型为 gemini-3.8-flash，备选降级模型为 gemini-3.5-flash-lite（均可通过 .env 覆盖）
  geminiModel: resolveModel(process.env.GEMINI_MODEL, 'gemini-3.8-flash'),
  geminiFallbackModel: resolveModel(process.env.GEMINI_FALLBACK_MODEL, 'gemini-3.5-flash-lite'),
  embeddingModel: process.env.GEMINI_EMBEDDING_MODEL ?? 'gemini-embedding-001',
  chromaHost: process.env.CHROMA_HOST ?? 'localhost',
  chromaPort: Number(process.env.CHROMA_PORT ?? 8000),
  chromaCollection: process.env.CHROMA_COLLECTION ?? 'resume-kb-gemini',
  uploadDir: resolveDir(process.env.UPLOAD_DIR, 'data/uploads'),
  loadedEnvSource,
} as const;

export function assertGeminiApiKey(): string {
  if (!env.geminiApiKey || env.geminiApiKey === 'your_gemini_api_key_here') {
    throw new Error(
      '未配置有效的 GEMINI_API_KEY，请在项目根目录 .env（或 demo-step1/.env）中填入你的 Google AI Studio API Key。',
    );
  }
  return env.geminiApiKey;
}
