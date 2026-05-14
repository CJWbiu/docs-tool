import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import express from 'express';
import request from 'supertest';
import { rejectionsRouter } from './rejections.js';
import { errorHandler } from '../middleware/error.js';
import { addRejection, setRejectionPath } from '../store/rejectionStore.js';

let tmpDir: string;
let app: express.Express;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rej-route-'));
  setRejectionPath(path.join(tmpDir, 'rejections.json'));
  app = express();
  app.use('/api/rejections', rejectionsRouter);
  app.use(errorHandler);
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('rejections routes', () => {
  it('GET returns current list', async () => {
    await addRejection({ original: 'a', replacement: 'A' });
    const res = await request(app).get('/api/rejections');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({ original: 'a', replacement: 'A' });
  });

  it('DELETE / clears all and returns 204', async () => {
    await addRejection({ original: 'a', replacement: 'A' });
    const del = await request(app).delete('/api/rejections');
    expect(del.status).toBe(204);
    const list = await request(app).get('/api/rejections');
    expect(list.body).toEqual([]);
  });

  it('DELETE /:index removes one and returns remaining list', async () => {
    await addRejection({ original: 'a', replacement: 'A' });
    await addRejection({ original: 'b', replacement: 'B' });
    const res = await request(app).delete('/api/rejections/0');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].original).toBe('b');
  });

  it('DELETE /:index returns 400 for invalid index', async () => {
    const res = await request(app).delete('/api/rejections/-5');
    expect(res.status).toBe(400);
  });
});
