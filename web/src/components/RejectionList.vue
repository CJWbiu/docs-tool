<script setup lang="ts">
import { onMounted } from 'vue';
import { useRejectionStore } from '@/stores/rejection';

defineProps<{
  embedded?: boolean;
}>();

const store = useRejectionStore();

onMounted(() => {
  void store.load();
});

function formatTime(ts: number): string {
  return new Date(ts).toLocaleString('zh-CN');
}

async function removeOne(index: number): Promise<void> {
  try {
    await store.removeAt(index);
    ElMessage.success('已删除');
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : String(err));
  }
}

async function clearAll(): Promise<void> {
  try {
    await ElMessageBox.confirm('确认清空所有"已跳过的建议"？此操作不可撤销。', '确认', {
      type: 'warning',
    });
  } catch {
    return;
  }
  try {
    await store.clear();
    ElMessage.success('已全部清空');
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : String(err));
  }
}
</script>

<template>
  <el-card v-if="!embedded" shadow="never" class="app-card rejection-card">
    <template #header>
      <div class="header">
        <span>已自动跳过的建议（拒绝记忆）</span>
        <el-button :disabled="store.list.length === 0" size="small" type="danger" plain @click="clearAll">
          全部清空
        </el-button>
      </div>
    </template>

    <el-table :data="store.list" empty-text="暂无记忆" stripe>
      <el-table-column label="原文" prop="original" min-width="120" />
      <el-table-column label="建议替换" prop="replacement" min-width="120" />
      <el-table-column label="拒绝时间" min-width="160">
        <template #default="{ row }">
          {{ formatTime(row.rejectedAt) }}
        </template>
      </el-table-column>
      <el-table-column label="操作" width="100" align="center">
        <template #default="{ $index }">
          <el-button type="danger" link size="small" @click="removeOne($index as number)">
            删除
          </el-button>
        </template>
      </el-table-column>
    </el-table>
  </el-card>

  <div v-else class="rejection-embedded">
    <div class="header">
      <p class="hint">检测时将自动跳过与以下记录相同的建议。</p>
      <el-button :disabled="store.list.length === 0" size="small" type="danger" plain @click="clearAll">
        全部清空
      </el-button>
    </div>

    <el-table :data="store.list" empty-text="暂无记忆" stripe>
      <el-table-column label="原文" prop="original" min-width="120" />
      <el-table-column label="建议替换" prop="replacement" min-width="120" />
      <el-table-column label="拒绝时间" min-width="160">
        <template #default="{ row }">
          {{ formatTime(row.rejectedAt) }}
        </template>
      </el-table-column>
      <el-table-column label="操作" width="100" align="center">
        <template #default="{ $index }">
          <el-button type="danger" link size="small" @click="removeOne($index as number)">
            删除
          </el-button>
        </template>
      </el-table-column>
    </el-table>
  </div>
</template>

<style scoped>
.rejection-card {
  margin-top: 0;
}

.header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
}

.rejection-embedded .header {
  margin-bottom: 1rem;
}

.hint {
  margin: 0;
  color: var(--color-muted);
  font-size: 0.85rem;
  line-height: 1.5;
}
</style>
