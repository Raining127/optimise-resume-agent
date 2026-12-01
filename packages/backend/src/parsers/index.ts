import path from 'node:path';
import { parsePDF } from './pdf.parser.js';
import { parseDocx } from './docx.parser.js';

export const SUPPORTED_RESUME_EXTENSIONS = ['.pdf', '.doc', '.docx'] as const;

export function isSupportedResumeExtension(ext: string): boolean {
  return (SUPPORTED_RESUME_EXTENSIONS as readonly string[]).includes(
    ext.toLowerCase(),
  );
}

/**
 * 简历文件统一解析入口：根据文件扩展名自动分发到 PDF / Word 解析器
 */
export async function parseResumeFile(filePath: string): Promise<string> {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.pdf') {
    return parsePDF(filePath);
  }
  if (ext === '.doc' || ext === '.docx') {
    return parseDocx(filePath);
  }
  throw new Error(`暂不支持的文件格式: ${ext}（仅支持 .pdf / .doc / .docx）`);
}
