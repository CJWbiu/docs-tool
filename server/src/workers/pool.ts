import pLimit from 'p-limit';

export interface FilePool {
  run<T>(task: () => Promise<T>): Promise<T>;
  readonly concurrency: number;
  readonly activeCount: number;
  readonly pendingCount: number;
}

export function createFilePool(concurrency: number): FilePool {
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new Error(`concurrency must be a positive integer, got ${concurrency}`);
  }
  const limit = pLimit(concurrency);
  return {
    run: (task) => limit(task),
    concurrency,
    get activeCount() {
      return limit.activeCount;
    },
    get pendingCount() {
      return limit.pendingCount;
    },
  };
}
