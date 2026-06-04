import { Router } from 'express';
import { request as undiciRequest } from 'undici';
import { getConfig, updateConfig, resolveConfig } from '../config.js';
import { HttpError } from '../middleware/error.js';
import { ZodError } from 'zod';
import type { ResolvedConfig } from '../types.js';

export const configRouter = Router();

configRouter.get('/', async (_req, res, next) => {
  try {
    res.json(await getConfig());
  } catch (err) {
    next(err);
  }
});

configRouter.put('/', async (req, res, next) => {
  try {
    const next_ = await updateConfig(req.body);
    res.json(next_);
  } catch (err) {
    if (err instanceof ZodError) {
      return next(new HttpError(400, 'INVALID_CONFIG', 'Invalid config payload', err.issues));
    }
    next(err);
  }
});

configRouter.post('/test', async (_req, res) => {
  const cfg = await getConfig();
  const resolved = resolveConfig(cfg);
  try {
    const result =
      resolved.provider === 'ollama'
        ? await testOllama(resolved)
        : await testOpenAICompatible(resolved, resolved.provider);
    res.json(result);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: {
        code:
          resolved.provider === 'ollama'
            ? 'OLLAMA_UNREACHABLE'
            : resolved.provider === 'deepseek'
              ? 'DEEPSEEK_UNREACHABLE'
              : 'OPENAI_UNREACHABLE',
        message: err instanceof Error ? err.message : String(err),
      },
    });
  }
});

interface TestSuccess {
  ok: true;
  elapsedMs: number;
  model: string;
  modelInstalled: boolean;
  models: string[];
  provider: 'ollama' | 'openai' | 'deepseek';
}

interface TestFailure {
  ok: false;
  error: { code: string; message: string };
  provider: 'ollama' | 'openai' | 'deepseek';
}

async function testOllama(cfg: ResolvedConfig): Promise<TestSuccess | TestFailure> {
  const url = trimSlash(cfg.ollamaUrl);
  const t0 = Date.now();
  const { statusCode, body } = await undiciRequest(`${url}/api/tags`, { method: 'GET' });
  const elapsedMs = Date.now() - t0;
  const raw = await body.text();
  if (statusCode < 200 || statusCode >= 300) {
    return {
      ok: false,
      provider: 'ollama',
      error: { code: 'OLLAMA_HTTP', message: `HTTP ${statusCode}: ${raw.slice(0, 200)}` },
    };
  }
  let models: string[] = [];
  try {
    const parsed = JSON.parse(raw) as { models?: Array<{ name?: string }> };
    models = (parsed.models ?? []).map((m) => m.name ?? '').filter(Boolean);
  } catch {
    // tolerate non-standard responses
  }
  return {
    ok: true,
    provider: 'ollama',
    elapsedMs,
    model: cfg.model,
    modelInstalled: models.includes(cfg.model),
    models,
  };
}

async function testOpenAICompatible(
  cfg: ResolvedConfig,
  provider: 'openai' | 'deepseek',
): Promise<TestSuccess | TestFailure> {
  const url = trimSlash(cfg.openaiBaseUrl);
  const t0 = Date.now();
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (cfg.openaiApiKey) headers['authorization'] = `Bearer ${cfg.openaiApiKey}`;
  const { statusCode, body } = await undiciRequest(`${url}/models`, { method: 'GET', headers });
  const elapsedMs = Date.now() - t0;
  const raw = await body.text();
  const httpCode = provider === 'deepseek' ? 'DEEPSEEK_HTTP' : 'OPENAI_HTTP';
  if (statusCode < 200 || statusCode >= 300) {
    return {
      ok: false,
      provider,
      error: { code: httpCode, message: `HTTP ${statusCode}: ${raw.slice(0, 200)}` },
    };
  }
  let models: string[] = [];
  try {
    const parsed = JSON.parse(raw) as { data?: Array<{ id?: string }> };
    models = (parsed.data ?? []).map((m) => m.id ?? '').filter(Boolean);
  } catch {
    // tolerate non-standard responses
  }
  return {
    ok: true,
    provider,
    elapsedMs,
    model: cfg.model,
    modelInstalled: models.length === 0 ? true : models.includes(cfg.model),
    models,
  };
}

function trimSlash(s: string): string {
  return s.endsWith('/') ? s.slice(0, -1) : s;
}
