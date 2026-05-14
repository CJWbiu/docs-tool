import path from 'node:path';
import { STORE_FILE } from '../constants.js';
import { readJson, writeJson } from './jsonStore.js';
import type { Job } from '../types.js';

let storePath = path.resolve(STORE_FILE);
const memory = new Map<string, Job>();

export function setJobStorePath(p: string): void {
  storePath = path.resolve(p);
}

export function getJob(id: string): Job | undefined {
  return memory.get(id);
}

export function putJob(job: Job): void {
  memory.set(job.id, job);
}

export function deleteJob(id: string): void {
  memory.delete(id);
}

export function clearJobs(): void {
  memory.clear();
}

export async function persistLastJob(job: Job): Promise<void> {
  await writeJson(storePath, job);
}

export async function loadLastJob(): Promise<Job | null> {
  const j = await readJson<Job | null>(storePath, null);
  return j;
}
