import { useCallback, useState } from 'react';
import type { UploadResumeResponse } from '@resume-agent/shared';

interface UseResumeUploadReturn {
  uploading: boolean;
  uploadResult: UploadResumeResponse | null;
  error: string | null;
  upload: (file: File) => Promise<UploadResumeResponse | null>;
  reset: () => void;
}

/**
 * 简历文件上传 Hook（POST /api/upload/resume）
 */
export function useResumeUpload(): UseResumeUploadReturn {
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<UploadResumeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const upload = useCallback(async (file: File) => {
    setUploading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const response = await fetch('/api/upload/resume', {
        method: 'POST',
        body: formData,
      });

      const data = (await response.json()) as UploadResumeResponse & { error?: string };
      if (!response.ok) {
        throw new Error(data.error ?? `上传失败（HTTP ${response.status}）`);
      }

      setUploadResult(data);
      return data;
    } catch (err) {
      const message = err instanceof Error ? err.message : '上传解析失败，请稍后重试';
      setError(message);
      setUploadResult(null);
      return null;
    } finally {
      setUploading(false);
    }
  }, []);

  const reset = useCallback(() => {
    setUploadResult(null);
    setError(null);
  }, []);

  return { uploading, uploadResult, error, upload, reset };
}
