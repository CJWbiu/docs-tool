import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import express from 'express';
import request from 'supertest';
import { MockAgent, type Dispatcher } from 'undici';
import { createDetectRouter } from './detect.js';
import { errorHandler } from '../middleware/error.js';
import { setConfigPath } from '../config.js';
import { setRejectionPath, addRejection } from '../store/rejectionStore.js';
import { setJobStorePath, clearJobs } from '../store/jobStore.js';
import crypto from 'node:crypto';

const HOST = 'http://127.0.0.1:11434';
const ENDPOINT_PATH = '/api/chat';

const FIXTURE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<concept id="t">
  <title>测试</title>
  <conbody>
    <p>按需自助伏务</p>
    <p>可计量服务</p>
  </conbody>
</concept>`;

let tmpDir: string;
let mockAgent: MockAgent;
let app: express.Express;
let jobId: string;
let fileId: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'detect-route-'));
  setConfigPath(path.join(tmpDir, 'config.json'));
  setRejectionPath(path.join(tmpDir, 'rejections.json'));
  setJobStorePath(path.join(tmpDir, 'store.json'));
  clearJobs();

  jobId = `job-${crypto.randomUUID()}`;
  fileId = `file-${crypto.randomUUID()}`;
  await fs.mkdir(path.join(tmpDir, 'uploads', jobId), { recursive: true });
  await fs.writeFile(path.join(tmpDir, 'uploads', jobId, `${fileId}.xml`), FIXTURE_XML, 'utf8');

  mockAgent = new MockAgent();
  mockAgent.disableNetConnect();

  app = express();
  app.use(express.json());
  app.use(
    '/api/jobs',
    createDetectRouter({
      uploadsBase: path.join(tmpDir, 'uploads'),
      dispatcher: mockAgent as unknown as Dispatcher,
    }),
  );
  app.use(errorHandler);
});

afterEach(async () => {
  await mockAgent.close();
  // 短暂等待，避免 jobRunner 的 in-flight 写入与 rm 竞态
  await new Promise((r) => setTimeout(r, 50));
  await fs.rm(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

function mockOllamaItems(items: object[]): void {
  mockAgent
    .get(HOST)
    .intercept({ path: ENDPOINT_PATH, method: 'POST' })
    .reply(200, {
      message: { role: 'assistant', content: JSON.stringify({ items }) },
      done: true,
    })
    .persist();
}

async function waitFor(predicate: () => boolean | Promise<boolean>, ms = 5000): Promise<void> {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await predicate()) return;
    await new Promise((r) => setTimeout(r, 30));
  }
  throw new Error(`waitFor timed out after ${ms}ms`);
}

describe('POST /api/jobs', () => {
  it('starts a job and reports completed status with suggestions', async () => {
    // chunk.nodes for this fixture: [0]="测试", [1]="按需自助伏务", [2]="可计量服务"
    mockOllamaItems([{ nodeIndex: 1, original: '伏务', replacement: '服务', reason: '形近字' }]);

    const start = await request(app)
      .post('/api/jobs')
      .send({ jobId, files: [{ id: fileId, name: 't.xml', size: FIXTURE_XML.length }] });
    expect(start.status).toBe(202);
    expect(start.body.id).toBe(jobId);

    await waitFor(async () => {
      const r = await request(app).get(`/api/jobs/${jobId}`);
      return r.body.status === 'completed';
    });

    const r = await request(app).get(`/api/jobs/${jobId}`);
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('completed');
    expect(r.body.suggestions).toHaveLength(1);
    const s = r.body.suggestions[0];
    expect(s.original).toBe('伏务');
    expect(s.replacement).toBe('服务');
    expect(s.absoluteStart).toBeGreaterThan(0);
    expect(s.fileName).toBe('t.xml');
  });

  it('moves rejected pairs to autoSkipped[]', async () => {
    await addRejection({ original: '伏务', replacement: '服务' });
    mockOllamaItems([{ nodeIndex: 1, original: '伏务', replacement: '服务', reason: '形近字' }]);

    await request(app)
      .post('/api/jobs')
      .send({ jobId, files: [{ id: fileId, name: 't.xml', size: FIXTURE_XML.length }] });

    await waitFor(async () => {
      const r = await request(app).get(`/api/jobs/${jobId}`);
      return r.body.status === 'completed';
    });

    const r = await request(app).get(`/api/jobs/${jobId}`);
    expect(r.body.suggestions).toHaveLength(0);
    expect(r.body.autoSkipped).toHaveLength(1);
    expect(r.body.progress.autoSkippedCount).toBe(1);
  });

  it('returns 400 on invalid payload', async () => {
    const res = await request(app).post('/api/jobs').send({ files: [] });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JOB');
  });

  it('GET unknown id returns 404', async () => {
    const res = await request(app).get('/api/jobs/nope');
    expect(res.status).toBe(404);
  });
});
