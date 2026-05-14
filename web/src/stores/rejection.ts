import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api } from '@/api/client';
import type { Rejection } from '@/api/types';

export const useRejectionStore = defineStore('rejection', () => {
  const list = ref<Rejection[]>([]);
  const loading = ref(false);
  const error = ref<string | null>(null);

  async function load(): Promise<void> {
    loading.value = true;
    error.value = null;
    try {
      list.value = await api.listRejections();
    } catch (err) {
      error.value = err instanceof Error ? err.message : String(err);
    } finally {
      loading.value = false;
    }
  }

  async function clear(): Promise<void> {
    await api.clearRejections();
    list.value = [];
  }

  async function removeAt(index: number): Promise<void> {
    list.value = await api.deleteRejection(index);
  }

  return { list, loading, error, load, clear, removeAt };
});
