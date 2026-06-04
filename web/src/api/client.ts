import axios, { type AxiosInstance, type AxiosResponse } from 'axios';
import type { Config, Job, Rejection, UploadResponse } from './types';

const http: AxiosInstance = axios.create({
  baseURL: '/api',
  timeout: 30_000,
});

function unwrap<T>(p: Promise<AxiosResponse<T>>): Promise<T> {
  return p.then((r) => r.data);
}

export const api = {
  health: (): Promise<{ ok: boolean }> => unwrap(http.get('/health')),

  getConfig: (): Promise<Config> => unwrap(http.get('/config')),
  putConfig: (patch: Partial<Config>): Promise<Config> => unwrap(http.put('/config', patch)),
  testConfig: (): Promise<
    | {
        ok: true;
        provider: 'ollama' | 'openai' | 'deepseek';
        elapsedMs: number;
        model: string;
        modelInstalled: boolean;
        models: string[];
      }
    | { ok: false; provider: 'ollama' | 'openai' | 'deepseek'; error: { code: string; message: string } }
  > => unwrap(http.post('/config/test')),

  uploadFiles: (files: File[]): Promise<UploadResponse> => {
    const form = new FormData();
    for (const f of files) form.append('files', f, f.name);
    return unwrap(
      http.post('/files', form, { headers: { 'Content-Type': 'multipart/form-data' } }),
    );
  },

  startJob: (payload: { jobId: string; files: Array<{ id: string; name: string; size: number }> }): Promise<{ id: string }> =>
    unwrap(http.post('/jobs', payload)),

  getJob: (id: string): Promise<Job> => unwrap(http.get(`/jobs/${id}`)),

  applyJob: (
    id: string,
    payload: { applyIds: string[]; rejectIds: string[] },
  ): Promise<{ blob: Blob; filename: string }> =>
    http
      .post(`/jobs/${id}/apply`, payload, { responseType: 'blob' })
      .then((res) => {
        const disp = res.headers['content-disposition'] ?? '';
        const filename = parseFilename(disp) ?? `job-${id}.xml`;
        return { blob: res.data as Blob, filename };
      }),

  listRejections: (): Promise<Rejection[]> => unwrap(http.get('/rejections')),
  clearRejections: (): Promise<void> => unwrap(http.delete('/rejections')),
  deleteRejection: (index: number): Promise<Rejection[]> =>
    unwrap(http.delete(`/rejections/${index}`)),
};

function parseFilename(disposition: string): string | null {
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
  if (!m || !m[1]) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}
