<script setup lang="ts">
import { computed } from 'vue';
import type { Suggestion } from '@/api/types';

export type ItemDecision = 'apply' | 'reject';

const props = defineProps<{
  suggestions: Suggestion[];
  decisions?: Record<string, ItemDecision>;
  readOnly?: boolean;
}>();

const emit = defineEmits<{
  (e: 'set-decision', payload: { id: string; decision: ItemDecision }): void;
}>();

function getDecision(id: string): ItemDecision | undefined {
  return props.decisions?.[id];
}

function setDecision(id: string, decision: ItemDecision): void {
  emit('set-decision', { id, decision });
}

function rowClassName({ row }: { row: Suggestion }): string {
  const d = getDecision(row.id);
  if (d === 'apply') return 'row-apply';
  if (d === 'reject') return 'row-reject';
  return '';
}

const tableMaxHeight = computed(() =>
  props.readOnly ? 'min(50vh, 480px)' : 'min(58vh, 520px)',
);
</script>

<template>
  <el-table
    :data="suggestions"
    stripe
    class="suggestion-table"
    :max-height="tableMaxHeight"
    :row-class-name="readOnly ? undefined : rowClassName"
    empty-text="暂无建议"
  >
    <el-table-column label="文件" prop="fileName" min-width="120" show-overflow-tooltip />

    <el-table-column label="节点路径" prop="path" min-width="160" show-overflow-tooltip />

    <el-table-column label="原文 → 修正" min-width="200">
      <template #default="{ row }">
        <span class="orig">{{ row.original }}</span>
        <span class="arrow">→</span>
        <span class="repl">{{ row.replacement }}</span>
      </template>
    </el-table-column>

    <el-table-column label="上下文" min-width="280">
      <template #default="{ row }">
        <span class="ctx">{{ row.contextBefore }}</span>
        <span class="hi-del">{{ row.original }}</span>
        <span class="hi-ins">{{ row.replacement }}</span>
        <span class="ctx">{{ row.contextAfter }}</span>
      </template>
    </el-table-column>

    <el-table-column label="原因" prop="reason" min-width="120" show-overflow-tooltip />

    <el-table-column v-if="!readOnly" label="处理方式" width="148" align="center" fixed="right">
      <template #default="{ row }">
        <div class="decision-actions">
          <el-button
            size="small"
            :type="getDecision(row.id) === 'apply' ? 'success' : 'default'"
            :plain="getDecision(row.id) !== 'apply'"
            @click="setDecision(row.id, 'apply')"
          >
            应用
          </el-button>
          <el-button
            size="small"
            :type="getDecision(row.id) === 'reject' ? 'danger' : 'default'"
            :plain="getDecision(row.id) !== 'reject'"
            @click="setDecision(row.id, 'reject')"
          >
            拒绝
          </el-button>
        </div>
      </template>
    </el-table-column>
  </el-table>
</template>

<style scoped>
.suggestion-table {
  width: 100%;
  border-radius: var(--radius-md);
}

.suggestion-table :deep(.el-table__header th) {
  background: #f8fafc !important;
}

.suggestion-table :deep(.row-apply) {
  --el-table-tr-bg-color: #f0fdf4;
}

.suggestion-table :deep(.row-reject) {
  --el-table-tr-bg-color: #fef2f2;
}

.decision-actions {
  display: flex;
  justify-content: center;
  gap: 0.35rem;
}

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
