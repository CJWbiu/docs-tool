import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {
  addRejection,
  clearRejections,
  containsRejection,
  listRejections,
  removeRejectionAt,
  setRejectionPath,
} from './rejectionStore.js';

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rej-'));
  setRejectionPath(path.join(tmpDir, 'rejections.json'));
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('rejectionStore', () => {
  it('starts empty', async () => {
    expect(await listRejections()).toEqual([]);
  });

  it('adds and persists entries; add is idempotent on the same pair', async () => {
    await addRejection({ original: '伏务', replacement: '服务' });
    await addRejection({ original: '伏务', replacement: '服务' });
    const list = await listRejections();
    expect(list).toHaveLength(1);
    expect(list[0]!.original).toBe('伏务');
    expect(list[0]!.replacement).toBe('服务');
    expect(typeof list[0]!.rejectedAt).toBe('number');
  });

  it('different (original, replacement) pairs coexist', async () => {
    await addRejection({ original: '伏务', replacement: '服务' });
    await addRejection({ original: '伏务', replacement: '付出' });
    const list = await listRejections();
    expect(list).toHaveLength(2);
  });

  it('contains reflects current state', async () => {
    expect(await containsRejection('伏务', '服务')).toBe(false);
    await addRejection({ original: '伏务', replacement: '服务' });
    expect(await containsRejection('伏务', '服务')).toBe(true);
    expect(await containsRejection('伏务', 'OTHER')).toBe(false);
  });

  it('removeRejectionAt removes by index and ignores out-of-range', async () => {
    await addRejection({ original: 'a', replacement: 'A' });
    await addRejection({ original: 'b', replacement: 'B' });
    await removeRejectionAt(0);
    let list = await listRejections();
    expect(list).toHaveLength(1);
    expect(list[0]!.original).toBe('b');

    await removeRejectionAt(99);
    list = await listRejections();
    expect(list).toHaveLength(1);
  });

  it('clear empties the store', async () => {
    await addRejection({ original: 'a', replacement: 'A' });
    await clearRejections();
    expect(await listRejections()).toEqual([]);
  });

  it('survives "restart" (data persists across reads)', async () => {
    await addRejection({ original: 'x', replacement: 'y' });
    // Re-reading from the same path gives back the data
    const list = await listRejections();
    expect(list[0]).toMatchObject({ original: 'x', replacement: 'y' });
  });
});
