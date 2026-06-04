import { Router } from 'express';
import { z, ZodError } from 'zod';
import type { Dispatcher } from 'undici';
import { getConfig, resolveConfig } from '../config.js';
import { HttpError } from '../middleware/error.js';
import { createJob, runJob, snapshot } from '../services/jobRunner.js';
import { getJob, putJob } from '../store/jobStore.js';

const StartJobSchema = z.object({
  jobId: z.string().min(1),
  files: z
    .array(z.object({ id: z.string().min(1), name: z.string().min(1), size: z.number().int().nonnegative() }))
    .min(1)
    .max(20),
});

export interface DetectRouterOpts {
  uploadsBase: string;
  dispatcher?: Dispatcher;
}

export function createDetectRouter(opts: DetectRouterOpts): Router {
  const router = Router();

  router.post('/', async (req, res, next) => {
    try {
      const body = StartJobSchema.parse(req.body);
      const config = await getConfig();
      const resolved = resolveConfig(config);
      const job = createJob(body.jobId, body.files);
      putJob(job);
      // 异步运行，不阻塞 HTTP 响应
      void runJob(job, { uploadsBase: opts.uploadsBase, config: resolved, dispatcher: opts.dispatcher });
      res.status(202).json({ id: job.id });
    } catch (err) {
      if (err instanceof ZodError) {
        return next(new HttpError(400, 'INVALID_JOB', 'Invalid job payload', err.issues));
      }
      next(err);
    }
  });

  router.get('/:id', (req, res, next) => {
    try {
      const job = getJob(req.params.id!);
      if (!job) return next(new HttpError(404, 'NOT_FOUND', `Job ${req.params.id} not found`));
      res.json(snapshot(job));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
