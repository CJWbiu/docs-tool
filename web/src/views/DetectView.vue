<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import FileDropzone from '@/components/FileDropzone.vue';
import SuggestionList, { type ItemDecision } from '@/components/SuggestionList.vue';
import { useJobStore } from '@/stores/job';

const store = useJobStore();
const stagedFiles = ref<File[]>([]);
const decisions = ref<Record<string, ItemDecision>>({});
const activeTab = ref<'pending' | 'skipped'>('pending');

const JOB_STATUS_LABEL: Record<string, string> = {
  queued: '排队中',
  running: '检测中',
  completed: '已完成',
  failed: '失败',
};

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
    decisions.value = {};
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

const appliedIds = computed(() =>
  pendingSuggestions.value.filter((s) => decisions.value[s.id] === 'apply').map((s) => s.id),
);
const rejectedIds = computed(() =>
  pendingSuggestions.value.filter((s) => decisions.value[s.id] === 'reject').map((s) => s.id),
);
const undecidedCount = computed(
  () => pendingSuggestions.value.filter((s) => !decisions.value[s.id]).length,
);

function setDecision(id: string, decision: ItemDecision): void {
  decisions.value = { ...decisions.value, [id]: decision };
}

function bulkApplyAll(): void {
  const next = { ...decisions.value };
  for (const s of pendingSuggestions.value) next[s.id] = 'apply';
  decisions.value = next;
}

function bulkRejectAll(): void {
  const next = { ...decisions.value };
  for (const s of pendingSuggestions.value) next[s.id] = 'reject';
  decisions.value = next;
}

function bulkClear(): void {
  decisions.value = {};
}

async function applyAndDownload(): Promise<void> {
  if (appliedIds.value.length === 0 && rejectedIds.value.length === 0) {
    ElMessage.warning('请为至少一条建议选择「应用」或「拒绝」');
    return;
  }
  const undecidedHint =
    undecidedCount.value > 0
      ? `\n另有 ${undecidedCount.value} 条未处理，将保持原文不变。`
      : '';
  try {
    await ElMessageBox.confirm(
      `将对 ${appliedIds.value.length} 条建议执行替换、${rejectedIds.value.length} 条加入拒绝记忆。${undecidedHint}\n确认继续？`,
      '确认应用并下载',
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
  decisions.value = {};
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
  <div class="page detect-view">
    <header class="page-header">
      <h2>文档检测</h2>
      <p class="desc">
        上传 XML / DITA 文档，由 LLM 分析错别字并生成修改建议；确认后可打包下载修正后的文件。
      </p>
    </header>

    <!-- 阶段 1：未启动任务 → 上传与开始 -->
    <template v-if="!store.job">
      <el-card class="app-card" shadow="never">
        <template #header><span>上传文档</span></template>
        <FileDropzone @select="onPick" />

        <div v-if="stagedFiles.length > 0" class="staged">
          <div class="staged-summary">
            已选 <strong>{{ stagedFiles.length }}</strong> 个文件
          </div>
          <ul class="staged-list">
            <li v-for="(f, i) in stagedFiles" :key="i" class="staged-row">
              <span class="name" :title="f.name">{{ f.name }}</span>
              <span class="size">{{ formatSize(f.size) }}</span>
              <el-button type="danger" link size="small" @click="removeStaged(i)">移除</el-button>
            </li>
          </ul>
          <div class="actions">
            <el-button type="primary" size="large" :loading="store.loading" @click="startDetection">
              开始检测
            </el-button>
            <el-button size="large" @click="stagedFiles = []">清空列表</el-button>
          </div>
        </div>
      </el-card>
    </template>

    <!-- 阶段 2：任务运行中 / 已完成 → 进度 + 结果 -->
    <template v-else>
      <el-card class="app-card progress-card" shadow="never">
        <div class="progress-head">
          <div class="progress-title">
            <span class="task-label">任务</span>
            <code class="task-id">#{{ store.job.id.slice(0, 8) }}</code>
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
              round
            >
              {{ JOB_STATUS_LABEL[store.job.status] ?? store.job.status }}
            </el-tag>
          </div>
          <el-button v-if="store.isDone" @click="abandon">重新开始</el-button>
        </div>

        <el-progress
          :percentage="progressPercent"
          :stroke-width="10"
          :status="store.job.status === 'failed' ? 'exception' : undefined"
        />

        <div class="meta">
          <span>已处理 {{ store.job.progress.doneChunks }} / {{ store.job.progress.totalChunks }} 块</span>
          <el-tag v-if="store.job.progress.failedChunks > 0" type="danger" size="small" round>
            失败 {{ store.job.progress.failedChunks }}
          </el-tag>
          <el-tag v-if="store.job.progress.autoSkippedCount > 0" type="info" size="small" round>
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

      <el-card class="app-card suggestions-card" shadow="never">
        <el-tabs v-model="activeTab" class="result-tabs">
          <el-tab-pane :label="`待确认 (${pendingSuggestions.length})`" name="pending">
            <p class="tab-hint">
              为每条建议选择「应用」或「拒绝」，完成后点击「应用并下载」。拒绝项将加入拒绝记忆，下次自动跳过。
            </p>
            <SuggestionList
              :suggestions="pendingSuggestions"
              :decisions="decisions"
              @set-decision="({ id, decision }) => setDecision(id, decision)"
            />
            <div class="bottom-bar" :class="{ sticky: store.isDone }">
              <div class="left">
                <el-button size="small" :disabled="pendingSuggestions.length === 0" @click="bulkApplyAll">
                  全部应用
                </el-button>
                <el-button size="small" :disabled="pendingSuggestions.length === 0" @click="bulkRejectAll">
                  全部拒绝
                </el-button>
                <el-button
                  size="small"
                  :disabled="appliedIds.length === 0 && rejectedIds.length === 0"
                  @click="bulkClear"
                >
                  清除选择
                </el-button>
                <span class="muted">
                  应用 <strong>{{ appliedIds.length }}</strong> · 拒绝
                  <strong>{{ rejectedIds.length }}</strong>
                  <template v-if="undecidedCount > 0">
                    · 未处理 <strong>{{ undecidedCount }}</strong>
                  </template>
                </span>
              </div>
              <div class="right">
                <el-button
                  type="primary"
                  size="default"
                  :disabled="!store.isDone || (appliedIds.length === 0 && rejectedIds.length === 0)"
                  :loading="store.loading"
                  @click="applyAndDownload"
                >
                  应用并下载
                </el-button>
              </div>
            </div>
          </el-tab-pane>

          <el-tab-pane :label="`自动跳过 (${autoSkipped.length})`" name="skipped">
            <SuggestionList :suggestions="autoSkipped" read-only />
          </el-tab-pane>
        </el-tabs>
      </el-card>
    </template>
  </div>
</template>

<style scoped>
.detect-view {
  padding-bottom: 1rem;
}

.staged {
  margin-top: 1.25rem;
}

.staged-summary {
  font-size: 0.9rem;
  color: var(--color-muted);
  margin-bottom: 0.5rem;
}

.staged-list {
  list-style: none;
  margin: 0;
  padding: 0;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  overflow: hidden;
  max-height: 240px;
  overflow-y: auto;
}

.staged-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.55rem 0.85rem;
  background: var(--color-surface);
  border-bottom: 1px solid #f1f5f9;
}

.staged-row:last-child {
  border-bottom: none;
}

.staged-row .name {
  flex: 1;
  font-family: ui-monospace, monospace;
  font-size: 0.85rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.staged-row .size {
  color: var(--color-muted);
  font-size: 0.8rem;
  flex-shrink: 0;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-top: 1.25rem;
}

.progress-card .progress-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  margin-bottom: 1rem;
}

.progress-title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.task-label {
  color: var(--color-muted);
  font-size: 0.9rem;
}

.task-id {
  font-size: 0.9rem;
  background: #f1f5f9;
  padding: 0.15rem 0.45rem;
  border-radius: 4px;
}

.meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
  margin-top: 0.75rem;
  color: var(--color-muted);
  font-size: 0.9rem;
}

.errors {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-top: 1rem;
}

.result-tabs :deep(.el-tabs__header) {
  margin-bottom: 0.5rem;
}

.bottom-bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  margin-top: 1rem;
  padding: 0.85rem 1rem;
  background: #f8fafc;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-border);
}

.bottom-bar.sticky {
  position: sticky;
  bottom: 0.75rem;
  z-index: 10;
  background: var(--color-surface);
  box-shadow: var(--shadow-md);
}

.bottom-bar .left,
.bottom-bar .right {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.tab-hint {
  margin: 0 0 0.75rem;
  color: var(--color-muted);
  font-size: 0.875rem;
  line-height: 1.5;
}

.muted {
  color: var(--color-muted);
  font-size: 0.875rem;
}
</style>
