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
  // Reset value so picking the same file again works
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
    @dragover.prevent="dragging = true"
    @dragleave.prevent="dragging = false"
    @drop="onDrop"
    @click="trigger"
  >
    <div class="hint">
      <div class="icon">📄</div>
      <div>
        拖入 XML / DITA 文件或点击选择（≤ 5MB / 文件，最多 20 个）
      </div>
      <div class="exts">支持 .xml · .dita · .ditamap · .bookmap · .ditaval · .xhtml</div>
    </div>
    <input ref="input" type="file" :accept="ACCEPT_EXTS" multiple hidden @change="onPick" />
  </div>
</template>

<style scoped>
.dropzone {
  border: 2px dashed #93c5fd;
  border-radius: 8px;
  padding: 2rem;
  text-align: center;
  cursor: pointer;
  background: #f8fafc;
  transition: all 0.15s ease;
}
.dropzone:hover,
.dropzone.active {
  background: #eff6ff;
  border-color: #2563eb;
}
.icon {
  font-size: 2rem;
  margin-bottom: 0.5rem;
}
.hint {
  color: #4b5563;
}
.exts {
  margin-top: 0.35rem;
  font-size: 0.8rem;
  color: #6b7280;
}
</style>
