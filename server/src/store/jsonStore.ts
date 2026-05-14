import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { Mutex } from 'async-mutex';

/**
 * 基于文件的轻量 JSON 存储：每个 path 独立 mutex，写入采用 tmp + rename 原子化，
 * 读取容错（文件缺失或解析失败时返回 defaultValue）。
 */

const mutexes = new Map<string, Mutex>();
function lockOf(filePath: string): Mutex {
  const key = path.resolve(filePath);
  let m = mutexes.get(key);
  if (!m) {
    m = new Mutex();
    mutexes.set(key, m);
  }
  return m;
}

export async function readJson<T>(filePath: string, defaultValue: T): Promise<T> {
  const lock = lockOf(filePath);
  return lock.runExclusive(async () => {
    try {
      const buf = await fs.readFile(filePath, 'utf8');
      return JSON.parse(buf) as T;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') return defaultValue;
      if (err instanceof SyntaxError) return defaultValue;
      throw err;
    }
  });
}

export async function writeJson<T>(filePath: string, data: T): Promise<void> {
  const lock = lockOf(filePath);
  await lock.runExclusive(async () => {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(tmp, filePath);
  });
}

export async function updateJson<T>(
  filePath: string,
  defaultValue: T,
  updater: (current: T) => T | Promise<T>,
): Promise<T> {
  const lock = lockOf(filePath);
  return lock.runExclusive(async () => {
    let current: T;
    try {
      const buf = await fs.readFile(filePath, 'utf8');
      current = JSON.parse(buf) as T;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'ENOENT' || err instanceof SyntaxError) {
        current = defaultValue;
      } else {
        throw err;
      }
    }
    const next = await updater(current);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(next, null, 2), 'utf8');
    await fs.rename(tmp, filePath);
    return next;
  });
}
