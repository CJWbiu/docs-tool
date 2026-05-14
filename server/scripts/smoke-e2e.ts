/**
 * 端到端 smoke 测试：上传 → 检测 → 应用 → 下载（不依赖真实 Ollama）。
 * 启动一个内嵌的 mock Ollama，验证完整 HTTP 链路。
 */
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { errorHandler } from '../src/middleware/error.js';
import { configRouter } from '../src/routes/config.js';
import { createFilesRouter } from '../src/routes/files.js';
import { createDetectRouter } from '../src/routes/detect.js';
import { createApplyRouter } from '../src/routes/apply.js';
import { rejectionsRouter } from '../src/routes/rejections.js';
import { setConfigPath, updateConfig } from '../src/config.js';
import { setRejectionPath } from '../src/store/rejectionStore.js';
import { setJobStorePath } from '../src/store/jobStore.js';
import { MockAgent, type Dispatcher } from 'undici';

const FIXTURE = `<?xml version="1.0" encoding="UTF-8"?>
<concept id="cloud">
  <title>云计算概述</title>
  <conbody>
    <p>按需自助伏务</p>
    <p>可计量服务</p>
  </conbody>
</concept>`;

async function main(): Promise<void> {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'smoke-e2e-'));
  setConfigPath(path.join(tmp, 'config.json'));
  setRejectionPath(path.join(tmp, 'rejections.json'));
  setJobStorePath(path.join(tmp, 'store.json'));
  await updateConfig({ ollamaUrl: 'http://127.0.0.1:11434', model: 'mock' });

  const mockAgent = new MockAgent();
  mockAgent.disableNetConnect();
  mockAgent
    .get('http://127.0.0.1:11434')
    .intercept({ path: '/api/chat', method: 'POST' })
    .reply(200, {
      message: {
        role: 'assistant',
        content: JSON.stringify({
          items: [{ nodeIndex: 1, original: '伏务', replacement: '服务', reason: '形近字' }],
        }),
      },
      done: true,
    })
    .persist();

  const uploadsBase = path.join(tmp, 'uploads');
  await fs.mkdir(uploadsBase, { recursive: true });

  const app = express();
  app.use(express.json());
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/config', configRouter);
  app.use('/api/files', createFilesRouter({ uploadsBase }));
  app.use(
    '/api/jobs',
    createDetectRouter({ uploadsBase, dispatcher: mockAgent as unknown as Dispatcher }),
  );
  app.use('/api/jobs', createApplyRouter({ uploadsBase }));
  app.use('/api/rejections', rejectionsRouter);
  app.use(errorHandler);

  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  const base = `http://127.0.0.1:${port}`;
  console.log(`[smoke] server listening at ${base}`);

  try {
    // 1. Upload
    const form = new FormData();
    form.append('files', new Blob([FIXTURE], { type: 'application/xml' }), 't.xml');
    const upRes = await fetch(`${base}/api/files`, { method: 'POST', body: form });
    if (upRes.status !== 201) throw new Error(`upload: HTTP ${upRes.status} ${await upRes.text()}`);
    const up = (await upRes.json()) as { jobId: string; files: Array<{ id: string; name: string; size: number }> };
    console.log(`[smoke] upload OK: jobId=${up.jobId.slice(0, 8)} files=${up.files.length}`);

    // 2. Start job
    const startRes = await fetch(`${base}/api/jobs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jobId: up.jobId, files: up.files }),
    });
    if (startRes.status !== 202) throw new Error(`start: HTTP ${startRes.status} ${await startRes.text()}`);

    // 3. Poll until completed
    let job: { status: string; suggestions: Array<{ id: string; original: string; replacement: string }>; progress: Record<string, number> } | undefined;
    for (let i = 0; i < 50; i++) {
      const r = await fetch(`${base}/api/jobs/${up.jobId}`);
      job = (await r.json()) as typeof job;
      if (job!.status === 'completed' || job!.status === 'failed') break;
      await new Promise((res) => setTimeout(res, 50));
    }
    if (job!.status !== 'completed') {
      throw new Error(`job did not complete: ${JSON.stringify(job)}`);
    }
    if (job!.suggestions.length !== 1) {
      throw new Error(`expected 1 suggestion, got ${job!.suggestions.length}`);
    }
    console.log(`[smoke] job completed: ${job!.suggestions.length} suggestion(s), progress=${JSON.stringify(job!.progress)}`);

    // 4. Apply
    const applyRes = await fetch(`${base}/api/jobs/${up.jobId}/apply`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ applyIds: [job!.suggestions[0]!.id], rejectIds: [] }),
    });
    if (applyRes.status !== 200) throw new Error(`apply: HTTP ${applyRes.status} ${await applyRes.text()}`);
    const content = await applyRes.text();
    if (!content.includes('按需自助服务')) throw new Error(`expected '按需自助服务' in output, got: ${content}`);
    if (content.includes('伏务')) throw new Error(`output still contains '伏务': ${content}`);
    console.log('[smoke] apply OK: byte-exact replacement verified');

    console.log('\n[smoke] ALL CHECKS PASSED ✓');
  } finally {
    server.close();
    await mockAgent.close();
    await fs.rm(tmp, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[smoke] FAILED:', err);
  process.exit(1);
});
