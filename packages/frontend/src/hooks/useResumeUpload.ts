import { useCallback, useState } from 'react';
import type { UploadResumeResponse } from '@resume-agent/shared';
import { useWorkspaceStore } from '../store/useWorkspaceStore';

interface UseResumeUploadReturn {
  uploading: boolean;
  uploadResult: UploadResumeResponse | null;
  error: string | null;
  upload: (file: File) => Promise<UploadResumeResponse | null>;
  reset: () => void;
}

/**
 * 简历文件上传 Hook（POST /api/upload/resume）
 * 上传成功后自动写入 Zustand 工作区，供点评页与优化页共享同一份 fileId。
 */
export function useResumeUpload(): UseResumeUploadReturn {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const uploadResult = useWorkspaceStore((s) => s.uploadResult);
  const setUploadResult = useWorkspaceStore((s) => s.setUploadResult);

  const upload = useCallback(
    async (file: File) => {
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
    },
    [setUploadResult],
  );

  const reset = useCallback(() => {
    setUploadResult(null);
    setError(null);
  }, [setUploadResult]);

  return { uploading, uploadResult, error, upload, reset };
}
