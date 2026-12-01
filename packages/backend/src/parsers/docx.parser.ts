import path from 'node:path';
import mammoth from 'mammoth';

export async function parseDocx(filePath: string): Promise<string> {
  const result = await mammoth.extractRawText({ path: path.resolve(filePath) });
  return result.value.trim();
}
