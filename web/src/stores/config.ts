import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api } from '@/api/client';
import type { Config } from '@/api/types';

export const useConfigStore = defineStore('config', () => {
  const config = ref<Config | null>(null);
  const loading = ref(false);
  const error = ref<string | null>(null);

  async function load(): Promise<void> {
    loading.value = true;
    error.value = null;
    try {
      config.value = await api.getConfig();
    } catch (err) {
      error.value = err instanceof Error ? err.message : String(err);
    } finally {
      loading.value = false;
    }
  }

  async function save(patch: Partial<Config>): Promise<void> {
    loading.value = true;
    error.value = null;
    try {
      config.value = await api.putConfig(patch);
    } catch (err) {
      error.value = err instanceof Error ? err.message : String(err);
      throw err;
    } finally {
      loading.value = false;
    }
  }

  return { config, loading, error, load, save };
});
