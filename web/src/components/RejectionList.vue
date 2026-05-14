<script setup lang="ts">
import { onMounted } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { useRejectionStore } from '@/stores/rejection';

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
  <el-card shadow="never" class="rejection-card">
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
</template>

<style scoped>
.rejection-card {
  margin-top: 1.5rem;
}
.header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
</style>
