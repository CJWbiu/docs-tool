import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { getConfig, updateConfig, setConfigPath, validateConfigPatch, resolveConfig } from './config.js';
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
    const next = await updateConfig({
      providers: { ollama: { model: 'qwen3.5:7b' } },
      maxConcurrentFiles: 5,
    });
    expect(next.providers.ollama.model).toBe('qwen3.5:7b');
    expect(next.maxConcurrentFiles).toBe(5);
    expect(next.structuralTags).toEqual(DEFAULT_CONFIG.structuralTags);
    // deepseek 配置未修改，保持默认
    expect(next.providers.deepseek.model).toBe(DEFAULT_CONFIG.providers.deepseek.model);

    const fresh = await getConfig();
    expect(fresh).toEqual(next);
  });

  it('updateConfig supports nested provider updates via deep merge', async () => {
    // 修改 ollama 的 model 并同时修改 deepseek 的 apiKey
    const next = await updateConfig({
      providers: {
        ollama: { model: 'codellama:7b' },
        deepseek: { apiKey: 'sk-test' },
      },
    });
    expect(next.providers.ollama.model).toBe('codellama:7b');
    // ollama url 应保持默认（deep merge）
    expect(next.providers.ollama.url).toBe(DEFAULT_CONFIG.providers.ollama.url);
    expect(next.providers.deepseek.apiKey).toBe('sk-test');
    // deepseek model 保持默认
    expect(next.providers.deepseek.model).toBe(DEFAULT_CONFIG.providers.deepseek.model);
  });

  it('updateConfig rejects empty structuralTags', async () => {
    await expect(updateConfig({ structuralTags: [] })).rejects.toThrow();
  });

  it('updateConfig rejects invalid retries', async () => {
    await expect(updateConfig({ retries: -1 })).rejects.toThrow();
  });

  it('validateConfigPatch returns issues without throwing', () => {
    const res = validateConfigPatch({ retries: -1 });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.issues.length).toBeGreaterThan(0);
    }
  });

  describe('resolveConfig', () => {
    it('resolves ollama provider to flat config', async () => {
      const cfg = await updateConfig({
        currentProvider: 'ollama',
        providers: { ollama: { model: 'qwen3.5:7b', url: 'http://127.0.0.1:11434' } },
      });
      const resolved = resolveConfig(cfg);
      expect(resolved.provider).toBe('ollama');
      expect(resolved.ollamaUrl).toBe('http://127.0.0.1:11434');
      expect(resolved.model).toBe('qwen3.5:7b');
    });

    it('resolves deepseek provider to flat config', async () => {
      const cfg = await updateConfig({
        currentProvider: 'deepseek',
        providers: { deepseek: { model: 'deepseek-v4-flash', baseUrl: 'https://api.deepseek.com', apiKey: 'sk-test' } },
      });
      const resolved = resolveConfig(cfg);
      expect(resolved.provider).toBe('deepseek');
      expect(resolved.openaiBaseUrl).toBe('https://api.deepseek.com');
      expect(resolved.openaiApiKey).toBe('sk-test');
      expect(resolved.model).toBe('deepseek-v4-flash');
    });

    it('resolves openai provider to flat config', async () => {
      const cfg = await updateConfig({
        currentProvider: 'openai',
        providers: { openai: { model: 'gpt-4o', baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-openai' } },
      });
      const resolved = resolveConfig(cfg);
      expect(resolved.provider).toBe('openai');
      expect(resolved.openaiBaseUrl).toBe('https://api.openai.com/v1');
      expect(resolved.openaiApiKey).toBe('sk-openai');
      expect(resolved.model).toBe('gpt-4o');
    });
  });
});
