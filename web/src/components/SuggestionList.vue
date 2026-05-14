<script setup lang="ts">
import { computed } from 'vue';
import type { Suggestion } from '@/api/types';

const props = defineProps<{
  suggestions: Suggestion[];
  selectedIds: string[];
  readOnly?: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:selectedIds', ids: string[]): void;
}>();

const selectionMap = computed({
  get: () => new Set(props.selectedIds),
  set: (s: Set<string>) => emit('update:selectedIds', Array.from(s)),
});

function isChecked(id: string): boolean {
  return selectionMap.value.has(id);
}

function toggle(id: string, checked: boolean): void {
  const next = new Set(selectionMap.value);
  if (checked) next.add(id);
  else next.delete(id);
  selectionMap.value = next;
}

function checkAll(checked: boolean): void {
  selectionMap.value = checked ? new Set(props.suggestions.map((s) => s.id)) : new Set();
}

const allChecked = computed({
  get: () => props.suggestions.length > 0 && props.suggestions.every((s) => isChecked(s.id)),
  set: (v: boolean) => checkAll(v),
});

const someChecked = computed(() => props.suggestions.some((s) => isChecked(s.id)) && !allChecked.value);
</script>

<template>
  <el-table :data="suggestions" stripe height="60vh" empty-text="暂无建议">
    <el-table-column v-if="!readOnly" width="55" align="center">
      <template #header>
        <el-checkbox v-model="allChecked" :indeterminate="someChecked" />
      </template>
      <template #default="{ row }">
        <el-checkbox
          :model-value="isChecked(row.id)"
          @update:model-value="(v: string | number | boolean) => toggle(row.id, Boolean(v))"
        />
      </template>
    </el-table-column>

    <el-table-column label="文件" prop="fileName" min-width="140" show-overflow-tooltip />

    <el-table-column label="节点路径" prop="path" min-width="200" show-overflow-tooltip />

    <el-table-column label="原文 → 修正" min-width="220">
      <template #default="{ row }">
        <span class="orig">{{ row.original }}</span>
        <span class="arrow">→</span>
        <span class="repl">{{ row.replacement }}</span>
      </template>
    </el-table-column>

    <el-table-column label="上下文" min-width="320">
      <template #default="{ row }">
        <span class="ctx">{{ row.contextBefore }}</span>
        <span class="hi-del">{{ row.original }}</span>
        <span class="hi-ins">{{ row.replacement }}</span>
        <span class="ctx">{{ row.contextAfter }}</span>
      </template>
    </el-table-column>

    <el-table-column label="原因" prop="reason" min-width="140" show-overflow-tooltip />
  </el-table>
</template>

<style scoped>
.orig {
  color: #b91c1c;
  text-decoration: line-through;
}
.arrow {
  margin: 0 0.4rem;
  color: #6b7280;
}
.repl {
  color: #15803d;
  font-weight: 500;
}
.ctx {
  color: #6b7280;
}
.hi-del {
  color: #b91c1c;
  text-decoration: line-through;
  background: #fee2e2;
  padding: 0 2px;
  margin: 0 2px;
}
.hi-ins {
  color: #166534;
  background: #dcfce7;
  padding: 0 2px;
  margin: 0 2px;
}
</style>
