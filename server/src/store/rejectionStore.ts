import path from 'node:path';
import { REJECTIONS_FILE } from '../constants.js';
import { readJson, updateJson } from './jsonStore.js';
import type { Rejection } from '../types.js';

let rejectionPath = path.resolve(REJECTIONS_FILE);

export function setRejectionPath(p: string): void {
  rejectionPath = path.resolve(p);
}

export async function listRejections(): Promise<Rejection[]> {
  return readJson<Rejection[]>(rejectionPath, []);
}

export async function addRejection(r: Omit<Rejection, 'rejectedAt'>): Promise<Rejection[]> {
  return updateJson<Rejection[]>(rejectionPath, [], (current) => {
    if (current.some((c) => c.original === r.original && c.replacement === r.replacement)) {
      return current;
    }
    return [...current, { original: r.original, replacement: r.replacement, rejectedAt: Date.now() }];
  });
}

export async function removeRejectionAt(index: number): Promise<Rejection[]> {
  return updateJson<Rejection[]>(rejectionPath, [], (current) => {
    if (index < 0 || index >= current.length) return current;
    return current.filter((_, i) => i !== index);
  });
}

export async function clearRejections(): Promise<void> {
  await updateJson<Rejection[]>(rejectionPath, [], () => []);
}

export async function containsRejection(original: string, replacement: string): Promise<boolean> {
  const list = await listRejections();
  return list.some((r) => r.original === original && r.replacement === replacement);
}
