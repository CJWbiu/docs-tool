import fs from 'node:fs/promises';
import path from 'node:path';
import type { Dispatcher } from 'undici';
import type { ResolvedConfig, Job, Chunk } from '../types.js';
import { extractTextNodes } from './xml/parser.js';
import { chunkize } from './chunker.js';
import { detectChunk } from './detector.js';
import { containsRejection } from '../store/rejectionStore.js';
import { createFilePool } from '../workers/pool.js';
import { persistLastJob, putJob } from '../store/jobStore.js';

export interface RunJobOpts {
  uploadsBase: string;
  config: ResolvedConfig;
  dispatcher?: Dispatcher;
}

interface FileWork {
  fileId: string;
  fileName: string;
  source: string;
  chunks: Chunk[];
}

/**
 * 异步运行 Job：原地修改 job 对象（前端通过 GET /api/jobs/:id 看到的就是这份）。
 * 完成或失败都不抛错，所有错误都收纳到 job.errors。
 */
export async function runJob(job: Job, opts: RunJobOpts): Promise<void> {
  try {
    job.status = 'running';
    putJob(job);
    await persistLastJob(job);

    const works: FileWork[] = [];
    for (const f of job.files) {
      try {
        const ext = path.extname(f.name).toLowerCase() || '.xml';
        const source = await fs.readFile(
          path.join(opts.uploadsBase, job.id, `${f.id}${ext}`),
          'utf8',
        );
        const nodes = extractTextNodes(source);
        const chunks = chunkize(f.id, nodes, {
          structuralTags: opts.config.structuralTags,
          maxChunkChars: opts.config.maxChunkChars,
        });
        works.push({ fileId: f.id, fileName: f.name, source, chunks });
      } catch (err) {
        job.errors.push({
          fileId: f.id,
          message: err instanceof Error ? err.message : String(err),
        });
      }
    }

    job.progress.totalChunks = works.reduce((s, w) => s + w.chunks.length, 0);
    putJob(job);
    await persistLastJob(job);

    const pool = createFilePool(opts.config.maxConcurrentFiles);
    await Promise.all(
      works.map((w) =>
        pool.run(async () => {
          for (const chunk of w.chunks) {
            const result = await detectChunk(chunk, {
              fileName: w.fileName,
              provider: opts.config.provider,
              ollamaUrl: opts.config.ollamaUrl,
              openaiBaseUrl: opts.config.openaiBaseUrl,
              openaiApiKey: opts.config.openaiApiKey,
              model: opts.config.model,
              timeoutMs: opts.config.requestTimeoutMs,
              retries: opts.config.retries,
              dispatcher: opts.dispatcher,
            });

            for (const s of result.suggestions) {
              if (await containsRejection(s.original, s.replacement)) {
                job.autoSkipped.push({ ...s, status: 'rejected' });
                job.progress.autoSkippedCount++;
              } else {
                job.suggestions.push(s);
              }
            }
            for (const err of result.errors) {
              job.errors.push(err);
              job.progress.failedChunks++;
            }
            job.progress.doneChunks++;
            putJob(job);
            await persistLastJob(job);
          }
        }),
      ),
    );

    if (job.status === 'running') job.status = 'completed';
  } catch (err) {
    job.status = 'failed';
    job.errors.push({ message: err instanceof Error ? err.message : String(err) });
  } finally {
    putJob(job);
    await persistLastJob(job);
  }
}

export function createJob(id: string, files: Job['files']): Job {
  return {
    id,
    createdAt: Date.now(),
    files,
    status: 'queued',
    progress: { totalChunks: 0, doneChunks: 0, failedChunks: 0, autoSkippedCount: 0 },
    suggestions: [],
    autoSkipped: [],
    errors: [],
  };
}

export function snapshot(job: Job): Job {
  return JSON.parse(JSON.stringify(job)) as Job;
}
