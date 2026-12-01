import path from 'node:path';
import { Router } from 'express';
import type { UploadResumeResponse } from '@resume-agent/shared';
import { uploadSingleResume } from '../middleware/upload.middleware.js';
import { parseResumeFile } from '../parsers/index.js';
import {
  decodeUploadFilename,
  saveUploadedFileRecord,
} from '../utils/file.utils.js';

export const uploadRouter = Router();

/**
 * POST /api/upload/resume
 * 上传单个 PDF / DOC / DOCX 简历文件，立即解析纯文本并返回 fileId
 */
uploadRouter.post('/resume', (req, res, next) => {
  uploadSingleResume(req, res, async (uploadErr) => {
    if (uploadErr) {
      const message =
        uploadErr instanceof Error ? uploadErr.message : '文件上传失败';
      res.status(400).json({ error: message });
      return;
    }

    if (!req.file) {
      res.status(400).json({ error: '未收到上传文件，请通过 file 字段上传简历' });
      return;
    }

    try {
      const originalName = decodeUploadFilename(req.file.originalname);
      const fileId = path.basename(req.file.filename, path.extname(req.file.filename));
      const extractedText = await parseResumeFile(req.file.path);

      if (!extractedText || extractedText.length < 10) {
        res.status(400).json({
          error: '未能从该文件中提取到有效文字（可能是扫描件图片型 PDF），请尝试上传文本型 PDF/DOCX 或直接粘贴简历文本。',
        });
        return;
      }

      saveUploadedFileRecord({
        fileId,
        originalName,
        filePath: req.file.path,
        size: req.file.size,
        extractedText,
        createdAt: Date.now(),
      });

      const payload: UploadResumeResponse = {
        fileId,
        filename: originalName,
        size: req.file.size,
        extractedText,
      };
      res.json(payload);
    } catch (err) {
      next(err);
    }
  });
});
