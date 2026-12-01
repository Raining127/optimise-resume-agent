import fs from 'node:fs';
import path from 'node:path';
import { env } from '../config/env.js';
import { parseResumeFile } from '../parsers/index.js';

export interface UploadedFileRecord {
  fileId: string;
  originalName: string;
  filePath: string;
  size: number;
  extractedText: string;
  createdAt: number;
}

// 轻量内存缓存：上传时已经解析过文本，后续点「开始点评」直接命中，不必重复解析 PDF
const uploadedFileStore = new Map<string, UploadedFileRecord>();

export function ensureUploadDir(): string {
  if (!fs.existsSync(env.uploadDir)) {
    fs.mkdirSync(env.uploadDir, { recursive: true });
  }
  return env.uploadDir;
}

/**
 * 修复 multer 在部分客户端下把 UTF-8 中文文件名按 latin1 解码导致的乱码问题
 */
export function decodeUploadFilename(rawName: string): string {
  try {
    // 如果本身已经包含非 latin1 字符（如中文），直接返回
    if (/[^\u0000-\u00ff]/.test(rawName)) {
      return rawName;
    }
    const decoded = Buffer.from(rawName, 'latin1').toString('utf8');
    // 解码后若出现替换字符 ，说明原文件名不是 UTF-8 误解码，回退原值
    return decoded.includes('\ufffd') ? rawName : decoded;
  } catch {
    return rawName;
  }
}

export function saveUploadedFileRecord(record: UploadedFileRecord): void {
  uploadedFileStore.set(record.fileId, record);
}

/**
 * 根据 fileId 读取已上传简历的纯文本：
 * 1. 先查内存缓存（最快）
 * 2. 若服务重启过导致内存清空，则回退到 UPLOAD_DIR 磁盘目录按 `${fileId}.*` 找回文件并重新解析
 */
export async function readUploadedResumeText(fileId: string): Promise<string> {
  // 防止路径穿越：只允许 UUID/字母数字与连字符
  if (!/^[a-zA-Z0-9-]+$/.test(fileId)) {
    throw new Error('非法的 fileId 参数');
  }

  const cached = uploadedFileStore.get(fileId);
  if (cached) {
    return cached.extractedText;
  }

  ensureUploadDir();
  const files = fs.readdirSync(env.uploadDir);
  const matched = files.find((name) => name.startsWith(`${fileId}.`));
  if (!matched) {
    throw new Error('未找到对应的简历文件，请重新上传后再试');
  }

  const filePath = path.join(env.uploadDir, matched);
  const text = await parseResumeFile(filePath);
  const stat = fs.statSync(filePath);
  uploadedFileStore.set(fileId, {
    fileId,
    originalName: matched,
    filePath,
    size: stat.size,
    extractedText: text,
    createdAt: Date.now(),
  });
  return text;
}
