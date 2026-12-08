import crypto from 'node:crypto';
import path from 'node:path';
import multer from 'multer';
import { ensureUploadDir, decodeUploadFilename } from '../utils/file.utils.js';
import { isSupportedResumeExtension } from '../parsers/index.js';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 单文件上限 10 MB
export const MAX_KNOWLEDGE_BATCH_FILES = 10; // 知识库单次批量上传上限

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, ensureUploadDir());
  },
  filename: (_req, file, cb) => {
    const decoded = decodeUploadFilename(file.originalname);
    const ext = path.extname(decoded).toLowerCase() || '.pdf';
    const fileId = crypto.randomUUID();
    cb(null, `${fileId}${ext}`);
  },
});

const resumeFileFilter: multer.Options['fileFilter'] = (_req, file, cb) => {
  const decoded = decodeUploadFilename(file.originalname);
  const ext = path.extname(decoded).toLowerCase();
  if (!isSupportedResumeExtension(ext)) {
    cb(new Error(`不支持的文件格式 "${ext || '未知'}"，请上传 PDF、DOC 或 DOCX 文件`));
    return;
  }
  cb(null, true);
};

export const uploadSingleResume = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
  },
  fileFilter: resumeFileFilter,
}).single('file');

export const uploadKnowledgeFiles = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: MAX_KNOWLEDGE_BATCH_FILES,
  },
  fileFilter: resumeFileFilter,
}).array('files', MAX_KNOWLEDGE_BATCH_FILES);
