import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { api } from '@/api/client';
import type { Job, UploadResponse } from '@/api/types';

const POLL_INTERVAL_MS = 1000;

export const useJobStore = defineStore('job', () => {
  const uploaded = ref<UploadResponse | null>(null);
  const job = ref<Job | null>(null);
  const loading = ref(false);
  const error = ref<string | null>(null);
  let pollTimer: ReturnType<typeof setInterval> | null = null;

  const isRunning = computed(() => job.value?.status === 'queued' || job.value?.status === 'running');
  const isDone = computed(() => job.value?.status === 'completed' || job.value?.status === 'failed');

  async function upload(files: File[]): Promise<void> {
    loading.value = true;
    error.value = null;
    try {
      uploaded.value = await api.uploadFiles(files);
      job.value = null;
    } catch (err) {
      error.value = explainError(err);
      throw err;
    } finally {
      loading.value = false;
    }
  }

  async function start(): Promise<void> {
    if (!uploaded.value) throw new Error('No uploaded files to start a job on.');
    loading.value = true;
    error.value = null;
    try {
      await api.startJob({
        jobId: uploaded.value.jobId,
        files: uploaded.value.files,
      });
      // Seed empty job snapshot so UI can show "running" state immediately.
      job.value = {
        id: uploaded.value.jobId,
        createdAt: Date.now(),
        files: uploaded.value.files,
        status: 'queued',
        progress: { totalChunks: 0, doneChunks: 0, failedChunks: 0, autoSkippedCount: 0 },
        suggestions: [],
        autoSkipped: [],
        errors: [],
      };
      startPolling();
    } catch (err) {
      error.value = explainError(err);
      throw err;
    } finally {
      loading.value = false;
    }
  }

  function startPolling(): void {
    stopPolling();
    if (!job.value) return;
    pollTimer = setInterval(async () => {
      if (!job.value) return stopPolling();
      try {
        const next = await api.getJob(job.value.id);
        job.value = next;
        if (next.status === 'completed' || next.status === 'failed') stopPolling();
      } catch (err) {
        error.value = explainError(err);
        stopPolling();
      }
    }, POLL_INTERVAL_MS);
  }

  function stopPolling(): void {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function reset(): void {
    stopPolling();
    uploaded.value = null;
    job.value = null;
    error.value = null;
  }

  async function applyChoices(applyIds: string[], rejectIds: string[]): Promise<{ blob: Blob; filename: string }> {
    if (!job.value) throw new Error('No active job to apply.');
    loading.value = true;
    error.value = null;
    try {
      return await api.applyJob(job.value.id, { applyIds, rejectIds });
    } catch (err) {
      error.value = explainError(err);
      throw err;
    } finally {
      loading.value = false;
    }
  }

  return {
    uploaded,
    job,
    loading,
    error,
    isRunning,
    isDone,
    upload,
    start,
    reset,
    applyChoices,
    stopPolling,
  };
});

function explainError(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'response' in err) {
    const r = (err as { response?: { data?: { error?: { message?: string } } } }).response;
    const msg = r?.data?.error?.message;
    if (msg) return msg;
  }
  return err instanceof Error ? err.message : String(err);
}
