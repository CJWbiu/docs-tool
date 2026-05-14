import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import express from 'express';
import request from 'supertest';
import { createApplyRouter } from './apply.js';
import { errorHandler } from '../middleware/error.js';
import { setRejectionPath, listRejections } from '../store/rejectionStore.js';
import { clearJobs, putJob } from '../store/jobStore.js';
import { extractTextNodes } from '../services/xml/parser.js';
import type { Job, Suggestion } from '../types.js';

const FIXTURE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<concept id="t">
  <title>测试</title>
  <conbody><p>按需自助伏务</p></conbody>
</concept>`;

let tmpDir: string;
let app: express.Express;

function buildSuggestion(source: string, fileId: string, fileName: string): Suggestion {
  const nodes = extractTextNodes(source).filter((n) => !n.isWhitespaceOnly);
  const target = nodes.find((n) => n.text.includes('伏务'))!;
  const local = target.text.indexOf('伏务');
  return {
    id: `${fileId}:0:${local}`,
    fileId,
    fileName,
    path: target.path,
    original: '伏务',
    replacement: '服务',
    reason: '形近字',
    contextBefore: target.text.slice(0, local),
    contextAfter: target.text.slice(local + 2),
    absoluteStart: target.start + local,
    absoluteEnd: target.start + local + 2,
    status: 'pending',
  };
}

function seedJob(jobId: string, files: Array<{ id: string; name: string; source: string }>): Job {
  const job: Job = {
    id: jobId,
    createdAt: Date.now(),
    files: files.map((f) => ({ id: f.id, name: f.name, size: f.source.length })),
    status: 'completed',
    progress: { totalChunks: files.length, doneChunks: files.length, failedChunks: 0, autoSkippedCount: 0 },
    suggestions: files.map((f) => buildSuggestion(f.source, f.id, f.name)),
    autoSkipped: [],
    errors: [],
  };
  putJob(job);
  return job;
}

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'apply-route-'));
  setRejectionPath(path.join(tmpDir, 'rejections.json'));
  clearJobs();
  app = express();
  app.use(express.json());
  app.use(
    '/api/jobs',
    createApplyRouter({ uploadsBase: path.join(tmpDir, 'uploads') }),
  );
  app.use(errorHandler);
});

afterEach(async () => {
  await new Promise((r) => setTimeout(r, 30));
  await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe('POST /api/jobs/:id/apply', () => {
  it('applies a single suggestion and streams modified XML', async () => {
    const jobId = 'j1';
    const fileId = 'f1';
    await fs.mkdir(path.join(tmpDir, 'uploads', jobId), { recursive: true });
    await fs.writeFile(path.join(tmpDir, 'uploads', jobId, `${fileId}.xml`), FIXTURE_XML, 'utf8');
    const job = seedJob(jobId, [{ id: fileId, name: 'a.xml', source: FIXTURE_XML }]);

    const res = await request(app)
      .post(`/api/jobs/${jobId}/apply`)
      .send({ applyIds: [job.suggestions[0]!.id] });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/xml/);
    expect(res.headers['content-disposition']).toContain('a.xml');
    expect(res.text).toContain('<p>按需自助服务</p>');
    expect(res.text).not.toContain('伏务');

    // Outside the replaced bytes, content matches source.
    const idx = FIXTURE_XML.indexOf('伏务');
    expect(res.text.slice(0, idx)).toBe(FIXTURE_XML.slice(0, idx));
  });

  it('records rejected suggestions and returns 200', async () => {
    const jobId = 'j2';
    const fileId = 'f2';
    await fs.mkdir(path.join(tmpDir, 'uploads', jobId), { recursive: true });
    await fs.writeFile(path.join(tmpDir, 'uploads', jobId, `${fileId}.xml`), FIXTURE_XML, 'utf8');
    const job = seedJob(jobId, [{ id: fileId, name: 'a.xml', source: FIXTURE_XML }]);

    const res = await request(app)
      .post(`/api/jobs/${jobId}/apply`)
      .send({ applyIds: [], rejectIds: [job.suggestions[0]!.id] });

    expect(res.status).toBe(200);
    // Source unchanged because no applyIds
    expect(res.text).toBe(FIXTURE_XML);
    const rejList = await listRejections();
    expect(rejList).toHaveLength(1);
    expect(rejList[0]).toMatchObject({ original: '伏务', replacement: '服务' });
  });

  it('packs multiple files into a zip and streams it', async () => {
    const jobId = 'jZ';
    const files = [
      { id: 'a', name: 'one.xml', source: FIXTURE_XML },
      { id: 'b', name: 'two.xml', source: FIXTURE_XML },
    ];
    await fs.mkdir(path.join(tmpDir, 'uploads', jobId), { recursive: true });
    for (const f of files) {
      await fs.writeFile(path.join(tmpDir, 'uploads', jobId, `${f.id}.xml`), f.source, 'utf8');
    }
    const job = seedJob(jobId, files);

    const res = await request(app)
      .post(`/api/jobs/${jobId}/apply`)
      .send({ applyIds: job.suggestions.map((s) => s.id) })
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c) => chunks.push(c as Buffer));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/zip');
    expect(res.headers['content-disposition']).toContain('.zip');
    expect((res.body as Buffer).length).toBeGreaterThan(0);
  });

  it('rejects when an id appears in both apply and reject lists', async () => {
    const jobId = 'jX';
    const fileId = 'fX';
    await fs.mkdir(path.join(tmpDir, 'uploads', jobId), { recursive: true });
    await fs.writeFile(path.join(tmpDir, 'uploads', jobId, `${fileId}.xml`), FIXTURE_XML, 'utf8');
    const job = seedJob(jobId, [{ id: fileId, name: 'a.xml', source: FIXTURE_XML }]);

    const res = await request(app)
      .post(`/api/jobs/${jobId}/apply`)
      .send({ applyIds: [job.suggestions[0]!.id], rejectIds: [job.suggestions[0]!.id] });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('CONFLICTING_IDS');
  });

  it('returns 404 for unknown job', async () => {
    const res = await request(app).post('/api/jobs/none/apply').send({ applyIds: [], rejectIds: [] });
    expect(res.status).toBe(404);
  });

  it('reads source files by their original extension (e.g. .dita) and keeps it on download', async () => {
    const jobId = 'jDita';
    const fileId = 'fDita';
    await fs.mkdir(path.join(tmpDir, 'uploads', jobId), { recursive: true });
    await fs.writeFile(path.join(tmpDir, 'uploads', jobId, `${fileId}.dita`), FIXTURE_XML, 'utf8');
    const job = seedJob(jobId, [{ id: fileId, name: 'guide.dita', source: FIXTURE_XML }]);

    const res = await request(app)
      .post(`/api/jobs/${jobId}/apply`)
      .send({ applyIds: [job.suggestions[0]!.id] });

    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain('guide.dita');
    expect(res.text).toContain('<p>按需自助服务</p>');
    expect(res.text).not.toContain('伏务');
  });
});
