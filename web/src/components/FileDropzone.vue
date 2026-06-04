<script setup lang="ts">
import { ref } from 'vue';

const emit = defineEmits<{ (e: 'select', files: File[]): void }>();

const dragging = ref(false);
const input = ref<HTMLInputElement | null>(null);

const ACCEPT_EXTS = '.xml,.dita,.ditamap,.bookmap,.ditaval,.xhtml';

function onDrop(ev: DragEvent): void {
  ev.preventDefault();
  dragging.value = false;
  const files = Array.from(ev.dataTransfer?.files ?? []);
  if (files.length > 0) emit('select', files);
}

function onPick(ev: Event): void {
  const files = Array.from((ev.target as HTMLInputElement).files ?? []);
  if (files.length > 0) emit('select', files);
  (ev.target as HTMLInputElement).value = '';
}

function trigger(): void {
  input.value?.click();
}
</script>

<template>
  <div
    class="dropzone"
    :class="{ active: dragging }"
    role="button"
    tabindex="0"
    @keydown.enter.prevent="trigger"
    @keydown.space.prevent="trigger"
    @dragover.prevent="dragging = true"
    @dragleave.prevent="dragging = false"
    @drop="onDrop"
    @click="trigger"
  >
    <div class="inner">
      <div class="icon-wrap" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M12 16V4m0 0l-4 4m4-4l4 4M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </div>
      <p class="title">拖入文件，或点击选择</p>
      <p class="limit">单文件 ≤ 5MB，最多 20 个</p>
      <p class="exts">.xml · .dita · .ditamap · .bookmap · .ditaval · .xhtml</p>
    </div>
    <input ref="input" type="file" :accept="ACCEPT_EXTS" multiple hidden @change="onPick" />
  </div>
</template>

<style scoped>
.dropzone {
  border: 2px dashed #cbd5e1;
  border-radius: var(--radius-lg);
  padding: 2.25rem 1.5rem;
  text-align: center;
  cursor: pointer;
  background: linear-gradient(180deg, #f8fafc 0%, #fff 100%);
  transition:
    border-color 0.15s,
    background 0.15s,
    box-shadow 0.15s;
}

.dropzone:hover,
.dropzone.active {
  border-color: var(--color-primary);
  background: var(--color-primary-soft);
  box-shadow: 0 0 0 3px rgb(37 99 235 / 8%);
}

.dropzone:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.icon-wrap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  margin-bottom: 0.75rem;
  border-radius: 50%;
  background: #fff;
  color: var(--color-primary);
  box-shadow: var(--shadow-sm);
}

.title {
  margin: 0 0 0.35rem;
  font-size: 1rem;
  font-weight: 600;
  color: var(--color-text);
}

.limit {
  margin: 0 0 0.5rem;
  font-size: 0.875rem;
  color: var(--color-muted);
}

.exts {
  margin: 0;
  font-size: 0.78rem;
  color: #94a3b8;
}
</style>
