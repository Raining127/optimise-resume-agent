import { create } from 'zustand';
import type { GeminiModel, UploadResumeResponse } from '@resume-agent/shared';

export type ResumeInputMode = 'upload' | 'paste';

/**
 * 跨页面共享的工作区状态（Zustand Store）
 *
 * 作用：
 * 让「简历点评」「简历优化」等页面共享同一份当前正在处理的简历、目标 JD 和所选模型。
 * 例如在点评页上传完 PDF 后，点击「带此简历去优化」切到优化页，无需重复上传。
 */
interface WorkspaceState {
  inputMode: ResumeInputMode;
  uploadResult: UploadResumeResponse | null;
  pastedText: string;
  jobDescription: string;
  model: GeminiModel;
  hasSyncedDefaultModel: boolean;

  setInputMode: (mode: ResumeInputMode) => void;
  setUploadResult: (result: UploadResumeResponse | null) => void;
  setPastedText: (text: string) => void;
  setJobDescription: (jd: string) => void;
  setModel: (model: GeminiModel) => void;
  syncDefaultModelOnce: (model: GeminiModel) => void;
  resetResumeInputs: () => void;
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  inputMode: 'upload',
  uploadResult: null,
  pastedText: '',
  jobDescription: '',
  model: 'gemini-3.8-flash',
  hasSyncedDefaultModel: false,

  setInputMode: (inputMode) => set({ inputMode }),
  setUploadResult: (uploadResult) => set({ uploadResult }),
  setPastedText: (pastedText) => set({ pastedText }),
  setJobDescription: (jobDescription) => set({ jobDescription }),
  setModel: (model) => set({ model }),
  syncDefaultModelOnce: (defaultModel) =>
    set((state) =>
      state.hasSyncedDefaultModel
        ? state
        : { model: defaultModel, hasSyncedDefaultModel: true },
    ),
  resetResumeInputs: () =>
    set({
      uploadResult: null,
      pastedText: '',
      jobDescription: '',
    }),
}));
