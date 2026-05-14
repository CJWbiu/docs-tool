import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { getConfig, updateConfig, setConfigPath, validateConfigPatch } from './config.js';
import { DEFAULT_CONFIG } from './constants.js';

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'config-'));
  setConfigPath(path.join(tmpDir, 'config.json'));
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('config', () => {
  it('getConfig returns DEFAULT_CONFIG when no file exists', async () => {
    const c = await getConfig();
    expect(c).toEqual(DEFAULT_CONFIG);
  });

  it('updateConfig partial-patches and persists; unspecified fields fall back to defaults', async () => {
    const next = await updateConfig({ model: 'qwen3.5:7b', maxConcurrentFiles: 5 });
    expect(next.model).toBe('qwen3.5:7b');
    expect(next.maxConcurrentFiles).toBe(5);
    expect(next.structuralTags).toEqual(DEFAULT_CONFIG.structuralTags);
    expect(next.ollamaUrl).toBe(DEFAULT_CONFIG.ollamaUrl);

    const fresh = await getConfig();
    expect(fresh).toEqual(next);
  });

  it('updateConfig rejects invalid url', async () => {
    await expect(updateConfig({ ollamaUrl: 'not-a-url' })).rejects.toThrow();
  });

  it('updateConfig rejects empty structuralTags', async () => {
    await expect(updateConfig({ structuralTags: [] })).rejects.toThrow();
  });

  it('validateConfigPatch returns issues without throwing', () => {
    const res = validateConfigPatch({ retries: -1 });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.issues.length).toBeGreaterThan(0);
    }
  });
});
