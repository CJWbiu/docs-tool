import { describe, expect, it } from 'vitest';
import { createFilePool } from './pool.js';

describe('createFilePool', () => {
  it('rejects invalid concurrency', () => {
    expect(() => createFilePool(0)).toThrow();
    expect(() => createFilePool(-1)).toThrow();
    expect(() => createFilePool(1.5)).toThrow();
  });

  it('limits parallel tasks to the configured concurrency', async () => {
    const pool = createFilePool(2);
    let maxConcurrent = 0;
    let inFlight = 0;

    const task = async () => {
      inFlight++;
      maxConcurrent = Math.max(maxConcurrent, inFlight);
      await new Promise((r) => setTimeout(r, 20));
      inFlight--;
    };

    await Promise.all(Array.from({ length: 10 }, () => pool.run(task)));
    expect(maxConcurrent).toBeLessThanOrEqual(2);
    expect(maxConcurrent).toBeGreaterThanOrEqual(1);
  });

  it('propagates task results', async () => {
    const pool = createFilePool(3);
    const results = await Promise.all([1, 2, 3].map((i) => pool.run(async () => i * 2)));
    expect(results).toEqual([2, 4, 6]);
  });

  it('propagates task errors', async () => {
    const pool = createFilePool(2);
    await expect(
      pool.run(async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
  });
});
