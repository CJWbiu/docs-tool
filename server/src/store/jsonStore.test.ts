import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { readJson, writeJson, updateJson } from './jsonStore.js';

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'json-store-'));
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('jsonStore', () => {
  it('readJson returns default when file does not exist', async () => {
    const out = await readJson(path.join(tmpDir, 'missing.json'), { a: 1 });
    expect(out).toEqual({ a: 1 });
  });

  it('readJson returns default when file is malformed', async () => {
    const file = path.join(tmpDir, 'bad.json');
    await fs.writeFile(file, '{not json');
    const out = await readJson(file, { fallback: true });
    expect(out).toEqual({ fallback: true });
  });

  it('writeJson + readJson round-trips data', async () => {
    const file = path.join(tmpDir, 'round.json');
    await writeJson(file, { hello: '世界', n: 42 });
    const back = await readJson<{ hello: string; n: number }>(file, { hello: '', n: 0 });
    expect(back).toEqual({ hello: '世界', n: 42 });
  });

  it('survives concurrent writes without corruption', async () => {
    const file = path.join(tmpDir, 'concurrent.json');
    const N = 100;
    const writes: Promise<void>[] = [];
    for (let i = 0; i < N; i++) {
      writes.push(writeJson(file, { i }));
    }
    await Promise.all(writes);
    const back = await readJson<{ i: number }>(file, { i: -1 });
    expect(typeof back.i).toBe('number');
    expect(back.i).toBeGreaterThanOrEqual(0);
    expect(back.i).toBeLessThan(N);
  });

  it('updateJson applies updater function atomically', async () => {
    const file = path.join(tmpDir, 'counter.json');
    const N = 50;
    const promises: Promise<{ count: number }>[] = [];
    for (let i = 0; i < N; i++) {
      promises.push(updateJson(file, { count: 0 }, (cur) => ({ count: cur.count + 1 })));
    }
    await Promise.all(promises);
    const final = await readJson<{ count: number }>(file, { count: -1 });
    expect(final.count).toBe(N);
  });
});
