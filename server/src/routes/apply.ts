import { Router } from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z, ZodError } from 'zod';
// archiver@8 是 ESM-only，命名导出 ZipArchive，不再有默认 archiver() 工厂函数。
// @types/archiver@7 的类型已过时，因此用本地最小类型。
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-expect-error archiver@8 ships ESM without types
import { ZipArchive as _ZipArchive } from 'archiver';
import { HttpError } from '../middleware/error.js';
import { applyEdits, EditError } from '../services/xml/editor.js';
import { addRejection } from '../store/rejectionStore.js';
import { getJob } from '../store/jobStore.js';
import type { Suggestion } from '../types.js';

const ApplyBodySchema = z.object({
  applyIds: z.array(z.string()).default([]),
  rejectIds: z.array(z.string()).default([]),
});

export interface ApplyRouterOpts {
  uploadsBase: string;
  /** Cleanup uploads directory after apply (default true). Disable in tests if needed. */
  cleanupAfter?: boolean;
}

interface ZipArchiveLike {
  on(event: 'error', listener: (err: Error) => void): void;
  pipe(stream: NodeJS.WritableStream): void;
  append(source: string | Buffer | NodeJS.ReadableStream, opts: { name: string }): void;
  finalize(): Promise<void>;
}

export function createApplyRouter(opts: ApplyRouterOpts): Router {
  const router = Router();
  const cleanupAfter = opts.cleanupAfter ?? true;

  router.post('/:id/apply', async (req, res, next) => {
    try {
      const body = ApplyBodySchema.parse(req.body);
      const jobId = req.params.id!;
      const job = getJob(jobId);
      if (!job) throw new HttpError(404, 'NOT_FOUND', `Job ${jobId} not found`);

      const intersect = body.applyIds.filter((id) => body.rejectIds.includes(id));
      if (intersect.length > 0) {
        throw new HttpError(
          400,
          'CONFLICTING_IDS',
          `Suggestion ids appear in both applyIds and rejectIds: ${intersect.join(', ')}`,
        );
      }

      const all = [...job.suggestions, ...job.autoSkipped];
      const byId = new Map(all.map((s) => [s.id, s] as const));

      // Validate all ids exist before any side effect.
      for (const id of [...body.applyIds, ...body.rejectIds]) {
        if (!byId.has(id)) {
          throw new HttpError(400, 'UNKNOWN_SUGGESTION', `Suggestion ${id} not in job`);
        }
      }

      const applyByFile = new Map<string, Suggestion[]>();
      for (const id of body.applyIds) {
        const s = byId.get(id)!;
        const arr = applyByFile.get(s.fileId) ?? [];
        arr.push(s);
        applyByFile.set(s.fileId, arr);
      }

      const outputs: Array<{ name: string; content: string }> = [];
      for (const f of job.files) {
        const ext = path.extname(f.name).toLowerCase() || '.xml';
        const sourcePath = path.join(opts.uploadsBase, jobId, `${f.id}${ext}`);
        const source = await fs.readFile(sourcePath, 'utf8');
        const edits = (applyByFile.get(f.id) ?? []).map((s) => ({
          absoluteStart: s.absoluteStart,
          absoluteEnd: s.absoluteEnd,
          replacement: s.replacement,
        }));
        const next = applyEdits(source, edits);
        outputs.push({ name: f.name, content: next });
      }

      for (const id of body.rejectIds) {
        const s = byId.get(id)!;
        await addRejection({ original: s.original, replacement: s.replacement });
      }

      const shouldZip = outputs.length > 1;
      if (shouldZip) {
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="job-${jobId}.zip"`,
        );
        const ZipArchive = _ZipArchive as new (opts?: object) => ZipArchiveLike;
        const archive = new ZipArchive({ zlib: { level: 9 } });
        archive.on('error', (err: Error) => next(err));
        archive.pipe(res);
        for (const o of outputs) {
          archive.append(o.content, { name: o.name });
        }
        await archive.finalize();
      } else {
        const out = outputs[0]!;
        res.setHeader('Content-Type', 'application/xml; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(out.name)}"`);
        res.send(out.content);
      }

      if (cleanupAfter) {
        await fs.rm(path.join(opts.uploadsBase, jobId), { recursive: true, force: true });
      }
    } catch (err) {
      if (err instanceof ZodError) {
        return next(new HttpError(400, 'INVALID_APPLY', 'Invalid apply payload', err.issues));
      }
      if (err instanceof EditError) {
        return next(new HttpError(409, 'EDIT_CONFLICT', err.message));
      }
      next(err);
    }
  });

  return router;
}
