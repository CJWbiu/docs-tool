<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import FileDropzone from '@/components/FileDropzone.vue';
import SuggestionList from '@/components/SuggestionList.vue';
import { useJobStore } from '@/stores/job';

const store = useJobStore();
const stagedFiles = ref<File[]>([]);
const appliedIds = ref<string[]>([]);
const rejectedIds = ref<string[]>([]);
const activeTab = ref<'pending' | 'skipped'>('pending');

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_FILES = 20;
const ALLOWED_EXTS = ['.xml', '.dita', '.ditamap', '.bookmap', '.ditaval', '.xhtml'];

function onPick(files: File[]): void {
  const errors: string[] = [];
  const accepted: File[] = [];
  for (const f of files) {
    const lower = f.name.toLowerCase();
    if (!ALLOWED_EXTS.some((ext) => lower.endsWith(ext))) {
      errors.push(`${f.name}：仅支持 ${ALLOWED_EXTS.join(' / ')}`);
      continue;
    }
    if (f.size > MAX_BYTES) {
      errors.push(`${f.name}：超过 5MB 限制`);
      continue;
    }
    accepted.push(f);
  }
  if (errors.length > 0) ElMessage.warning(errors.join('；'));
  if (accepted.length + stagedFiles.value.length > MAX_FILES) {
    ElMessage.warning(`最多 ${MAX_FILES} 个文件`);
    return;
  }
  stagedFiles.value = [...stagedFiles.value, ...accepted];
}

function removeStaged(i: number): void {
  stagedFiles.value = stagedFiles.value.filter((_, idx) => idx !== i);
}

async function startDetection(): Promise<void> {
  if (stagedFiles.value.length === 0) return;
  try {
    await store.upload(stagedFiles.value);
    await store.start();
    stagedFiles.value = [];
    appliedIds.value = [];
    rejectedIds.value = [];
    activeTab.value = 'pending';
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : String(err));
  }
}

const progressPercent = computed(() => {
  const j = store.job;
  if (!j || j.progress.totalChunks === 0) return 0;
  return Math.round((j.progress.doneChunks / j.progress.totalChunks) * 100);
});

const pendingSuggestions = computed(() => store.job?.suggestions ?? []);
const autoSkipped = computed(() => store.job?.autoSkipped ?? []);

const selectionConflict = computed(() => {
  const set = new Set(appliedIds.value);
  return rejectedIds.value.filter((id) => set.has(id));
});

function bulkApplyAll(): void {
  appliedIds.value = pendingSuggestions.value.map((s) => s.id);
  rejectedIds.value = rejectedIds.value.filter((id) => !appliedIds.value.includes(id));
}

function bulkRejectAll(): void {
  rejectedIds.value = pendingSuggestions.value.map((s) => s.id);
  appliedIds.value = appliedIds.value.filter((id) => !rejectedIds.value.includes(id));
}

async function applyAndDownload(): Promise<void> {
  if (selectionConflict.value.length > 0) {
    ElMessage.error('同一条建议不能既应用又拒绝');
    return;
  }
  if (appliedIds.value.length === 0 && rejectedIds.value.length === 0) {
    ElMessage.warning('请先选择要应用或拒绝的建议');
    return;
  }
  try {
    await ElMessageBox.confirm(
      `将对 ${appliedIds.value.length} 条建议执行替换、${rejectedIds.value.length} 条加入拒绝记忆，确认继续？`,
      '确认应用',
      { type: 'info' },
    );
  } catch {
    return;
  }
  try {
    const { blob, filename } = await store.applyChoices(appliedIds.value, rejectedIds.value);
    triggerDownload(blob, filename);
    ElMessage.success('已下载');
    store.reset();
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : String(err));
  }
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function abandon(): void {
  store.reset();
  appliedIds.value = [];
  rejectedIds.value = [];
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

onUnmounted(() => {
  store.stopPolling();
});
</script>

<template>
  <div class="detect-view">
    <!-- 阶段 1：未启动任务 → 上传与开始 -->
    <template v-if="!store.job">
      <el-card shadow="never">
        <template #header><span>上传 XML / DITA 文档</span></template>
        <FileDropzone @select="onPick" />

        <div v-if="stagedFiles.length > 0" class="staged">
          <div v-for="(f, i) in stagedFiles" :key="i" class="staged-row">
            <span class="name">{{ f.name }}</span>
            <span class="size">{{ formatSize(f.size) }}</span>
            <el-button type="danger" link size="small" @click="removeStaged(i)">移除</el-button>
          </div>
          <div class="actions">
            <el-button type="primary" :loading="store.loading" @click="startDetection">
              开始检测（{{ stagedFiles.length }} 个文件）
            </el-button>
            <el-button @click="stagedFiles = []">清空</el-button>
          </div>
        </div>
      </el-card>
    </template>

    <!-- 阶段 2：任务运行中 / 已完成 → 进度 + 结果 -->
    <template v-else>
      <el-card shadow="never" class="progress-card">
        <div class="progress-head">
          <div>
            <strong>任务 #{{ store.job.id.slice(0, 8) }}</strong>
            <el-tag
              :type="store.job.status === 'completed'
                ? 'success'
                : store.job.status === 'failed'
                  ? 'danger'
                  : store.job.status === 'running'
                    ? 'warning'
                    : 'info'"
              size="small"
              effect="light"
              class="status-tag"
            >
              {{ store.job.status }}
            </el-tag>
          </div>
          <div>
            <el-button v-if="store.isDone" @click="abandon">放弃，重新开始</el-button>
          </div>
        </div>

        <el-progress
          :percentage="progressPercent"
          :status="store.job.status === 'failed' ? 'exception' : undefined"
        />

        <div class="meta">
          <span>已处理 {{ store.job.progress.doneChunks }} / {{ store.job.progress.totalChunks }} 块</span>
          <el-tag v-if="store.job.progress.failedChunks > 0" type="danger" size="small">
            失败 {{ store.job.progress.failedChunks }}
          </el-tag>
          <el-tag v-if="store.job.progress.autoSkippedCount > 0" type="info" size="small">
            自动跳过 {{ store.job.progress.autoSkippedCount }}
          </el-tag>
        </div>

        <div v-if="store.job.errors.length > 0" class="errors">
          <el-alert
            v-for="(e, i) in store.job.errors.slice(0, 5)"
            :key="i"
            type="warning"
            :title="e.message"
            :closable="false"
            show-icon
          />
          <div v-if="store.job.errors.length > 5" class="muted">
            ...还有 {{ store.job.errors.length - 5 }} 条错误
          </div>
        </div>
      </el-card>

      <el-card shadow="never" class="suggestions-card">
        <el-tabs v-model="activeTab">
          <el-tab-pane :label="`待确认 (${pendingSuggestions.length})`" name="pending">
            <SuggestionList
              :suggestions="pendingSuggestions"
              :selected-ids="appliedIds"
              @update:selected-ids="(v) => (appliedIds = v)"
            />
            <div class="bottom-bar">
              <div class="left">
                <el-button size="small" :disabled="pendingSuggestions.length === 0" @click="bulkApplyAll">
                  全部勾选应用
                </el-button>
                <el-button size="small" :disabled="pendingSuggestions.length === 0" @click="bulkRejectAll">
                  全部勾选拒绝
                </el-button>
                <span class="muted">
                  应用 {{ appliedIds.length }} · 拒绝 {{ rejectedIds.length }}
                </span>
              </div>
              <div class="right">
                <el-button
                  type="primary"
                  :disabled="!store.isDone || (appliedIds.length === 0 && rejectedIds.length === 0)"
                  :loading="store.loading"
                  @click="applyAndDownload"
                >
                  应用所选并下载
                </el-button>
              </div>
            </div>

            <el-divider />
            <div class="reject-section">
              <div class="muted">已勾选"拒绝"的建议（执行时将加入拒绝记忆，下次自动跳过）：</div>
              <SuggestionList
                :suggestions="pendingSuggestions.filter((s) => rejectedIds.includes(s.id))"
                :selected-ids="rejectedIds"
                @update:selected-ids="(v) => (rejectedIds = v)"
              />
            </div>
          </el-tab-pane>

          <el-tab-pane :label="`自动跳过 (${autoSkipped.length})`" name="skipped">
            <SuggestionList
              :suggestions="autoSkipped"
              :selected-ids="[]"
              read-only
            />
          </el-tab-pane>
        </el-tabs>
      </el-card>
    </template>
  </div>
</template>

<style scoped>
.detect-view {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.staged {
  margin-top: 1rem;
}
.staged-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.4rem 0;
  border-bottom: 1px solid #f3f4f6;
}
.staged-row .name {
  flex: 1;
  font-family: monospace;
}
.staged-row .size {
  color: #6b7280;
}
.actions {
  display: flex;
  gap: 0.5rem;
  margin-top: 1rem;
}

.progress-card .progress-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 0.75rem;
}
.status-tag {
  margin-left: 0.5rem;
}
.meta {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  margin-top: 0.5rem;
  color: #6b7280;
  font-size: 0.9rem;
}

.errors {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin-top: 0.75rem;
}

.bottom-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 0.75rem;
}
.bottom-bar .left,
.bottom-bar .right {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.reject-section {
  margin-top: 0.5rem;
}

.muted {
  color: #6b7280;
  font-size: 0.9rem;
}
</style>
