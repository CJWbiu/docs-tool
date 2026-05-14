import { Router, type Request } from 'express';
import multer, { MulterError } from 'multer';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { FILE_LIMITS } from '../constants.js';
import { HttpError } from '../middleware/error.js';

export interface FilesRouterOpts {
  uploadsBase: string;
}

type ReqWithJobId = Request & { typoJobId?: string };

export function createFilesRouter(opts: FilesRouterOpts): Router {
  const router = Router();

  const storage = multer.diskStorage({
    destination: (req, _file, cb) => {
      const jobId = ensureJobId(req as ReqWithJobId);
      const dir = path.join(opts.uploadsBase, jobId);
      fs.mkdir(dir, { recursive: true })
        .then(() => cb(null, dir))
        .catch((err) => cb(err as Error, ''));
    },
    filename: (_req, file, cb) => {
      const id = crypto.randomUUID();
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${id}${ext}`);
    },
  });

  const upload = multer({
    storage,
    limits: {
      fileSize: FILE_LIMITS.maxFileBytes,
      files: FILE_LIMITS.maxFilesPerJob,
    },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (!FILE_LIMITS.allowedExtensions.includes(ext as (typeof FILE_LIMITS.allowedExtensions)[number])) {
        cb(new HttpError(400, 'INVALID_FILE_TYPE', `Only ${FILE_LIMITS.allowedExtensions.join(', ')} allowed (got ${file.originalname})`));
        return;
      }
      cb(null, true);
    },
  });

  router.post('/', (req, res, next) => {
    const r = req as ReqWithJobId;
    upload.array('files', FILE_LIMITS.maxFilesPerJob)(req, res, async (err) => {
      if (err) {
        await cleanupJobDir(r, opts.uploadsBase);
        if (err instanceof HttpError) return next(err);
        if (err instanceof MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            return next(
              new HttpError(
                400,
                'FILE_TOO_LARGE',
                `Each file must be ≤ ${FILE_LIMITS.maxFileBytes} bytes`,
              ),
            );
          }
          if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
            return next(
              new HttpError(
                400,
                'TOO_MANY_FILES',
                `At most ${FILE_LIMITS.maxFilesPerJob} files allowed`,
              ),
            );
          }
        }
        return next(err);
      }

      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      if (files.length === 0) {
        await cleanupJobDir(r, opts.uploadsBase);
        return next(new HttpError(400, 'NO_FILES', 'No files provided'));
      }

      const jobId = r.typoJobId!;
      res.status(201).json({
        jobId,
        files: files.map((f) => ({
          id: path.basename(f.filename, path.extname(f.filename)),
          name: f.originalname,
          size: f.size,
        })),
      });
    });
  });

  return router;
}

function ensureJobId(req: ReqWithJobId): string {
  if (!req.typoJobId) req.typoJobId = crypto.randomUUID();
  return req.typoJobId;
}

async function cleanupJobDir(req: ReqWithJobId, base: string): Promise<void> {
  const jobId = req.typoJobId;
  if (!jobId) return;
  const dir = path.join(base, jobId);
  await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
}
