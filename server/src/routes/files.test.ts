import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import express from 'express';
import request from 'supertest';
import { createFilesRouter } from './files.js';
import { errorHandler } from '../middleware/error.js';

let tmpDir: string;
let app: express.Express;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'files-route-'));
  app = express();
  app.use('/api/files', createFilesRouter({ uploadsBase: tmpDir }));
  app.use(errorHandler);
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('POST /api/files', () => {
  it('accepts multiple .xml files and returns jobId + descriptors', async () => {
    const res = await request(app)
      .post('/api/files')
      .attach('files', Buffer.from('<a/>'), 'a.xml')
      .attach('files', Buffer.from('<b/>'), 'b.xml');

    expect(res.status).toBe(201);
    expect(res.body.jobId).toMatch(/[0-9a-f-]{36}/);
    expect(res.body.files).toHaveLength(2);
    expect(res.body.files.map((f: { name: string }) => f.name).sort()).toEqual([
      'a.xml',
      'b.xml',
    ]);

    const stored = await fs.readdir(path.join(tmpDir, res.body.jobId));
    expect(stored).toHaveLength(2);
  });

  it('rejects non-xml files and does not leave a job directory behind', async () => {
    const res = await request(app)
      .post('/api/files')
      .attach('files', Buffer.from('not xml'), 'image.png');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_FILE_TYPE');

    const stillThere = await fs.readdir(tmpDir);
    expect(stillThere).toEqual([]);
  });

  it('accepts DITA-family extensions (.dita / .ditamap / .bookmap / .ditaval / .xhtml)', async () => {
    const res = await request(app)
      .post('/api/files')
      .attach('files', Buffer.from('<concept/>'), 'a.dita')
      .attach('files', Buffer.from('<map/>'), 'b.ditamap')
      .attach('files', Buffer.from('<bookmap/>'), 'c.bookmap')
      .attach('files', Buffer.from('<val/>'), 'd.ditaval')
      .attach('files', Buffer.from('<html/>'), 'e.xhtml');

    expect(res.status).toBe(201);
    expect(res.body.files).toHaveLength(5);
    const stored = await fs.readdir(path.join(tmpDir, res.body.jobId));
    expect(stored.map((n) => path.extname(n)).sort()).toEqual([
      '.bookmap',
      '.dita',
      '.ditamap',
      '.ditaval',
      '.xhtml',
    ]);
  });

  it('rejects files exceeding the size limit', async () => {
    const big = Buffer.alloc(6 * 1024 * 1024);
    const res = await request(app)
      .post('/api/files')
      .attach('files', big, 'big.xml');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('FILE_TOO_LARGE');
  });

  it('rejects empty submission with NO_FILES', async () => {
    const res = await request(app).post('/api/files');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('NO_FILES');
  });
});
