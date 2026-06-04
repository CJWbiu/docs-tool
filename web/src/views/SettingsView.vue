<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue';
import { useConfigStore } from '@/stores/config';
import { api } from '@/api/client';
import type { Config, LlmProvider, LlmProviderConfig } from '@/api/types';
import RejectionList from '@/components/RejectionList.vue';

const store = useConfigStore();
const testing = ref(false);
const activeTab = ref<'llm' | 'rejections'>('llm');

const currentProvider = ref<LlmProvider>('ollama');

// 每个提供方的独立配置
const ollamaForm = reactive<LlmProviderConfig>({
  model: 'qwen2.5-coder:1.5b',
  url: 'http://127.0.0.1:11434',
});

const deepseekForm = reactive<LlmProviderConfig>({
  model: 'deepseek-v4-flash',
  baseUrl: 'https://api.deepseek.com',
  apiKey: '',
});

const openaiForm = reactive<LlmProviderConfig>({
  model: 'gpt-4o-mini',
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
});

// 共享检测参数
const sharedForm = reactive({
  structuralTags: [] as string[],
  maxChunkChars: 4000,
  maxConcurrentFiles: 3,
  requestTimeoutMs: 60_000,
  retries: 2,
});

/** 将表单数据组装为完整的 Config。 */
function buildConfig(): Config {
  return {
    currentProvider: currentProvider.value,
    providers: {
      ollama: { model: ollamaForm.model, url: ollamaForm.url },
      deepseek: { model: deepseekForm.model, baseUrl: deepseekForm.baseUrl, apiKey: deepseekForm.apiKey },
      openai: { model: openaiForm.model, baseUrl: openaiForm.baseUrl, apiKey: openaiForm.apiKey },
    },
    structuralTags: [...sharedForm.structuralTags],
    maxChunkChars: sharedForm.maxChunkChars,
    maxConcurrentFiles: sharedForm.maxConcurrentFiles,
    requestTimeoutMs: sharedForm.requestTimeoutMs,
    retries: sharedForm.retries,
  };
}

onMounted(async () => {
  await store.load();
});

// 从服务端加载配置后回填所有表单
watch(
  () => store.config,
  (c) => {
    if (!c) return;
    currentProvider.value = c.currentProvider;

    const os = c.providers.ollama;
    ollamaForm.model = os.model;
    ollamaForm.url = os.url ?? 'http://127.0.0.1:11434';

    const ds = c.providers.deepseek;
    deepseekForm.model = ds.model;
    deepseekForm.baseUrl = ds.baseUrl ?? 'https://api.deepseek.com';
    deepseekForm.apiKey = ds.apiKey ?? '';

    const oi = c.providers.openai;
    openaiForm.model = oi.model;
    openaiForm.baseUrl = oi.baseUrl ?? 'https://api.openai.com/v1';
    openaiForm.apiKey = oi.apiKey ?? '';

    sharedForm.structuralTags = [...c.structuralTags];
    sharedForm.maxChunkChars = c.maxChunkChars;
    sharedForm.maxConcurrentFiles = c.maxConcurrentFiles;
    sharedForm.requestTimeoutMs = c.requestTimeoutMs;
    sharedForm.retries = c.retries;
  },
  { immediate: true },
);

async function save(): Promise<void> {
  try {
    await store.save(buildConfig());
    ElMessage.success('已保存');
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : String(err));
  }
}

async function testConnection(): Promise<void> {
  testing.value = true;
  try {
    // 先保存当前配置，确保测试的是最新设置
    await store.save(buildConfig());
    const result = await api.testConfig();
    if (result.ok) {
      const providerName =
        result.provider === 'deepseek'
          ? 'DeepSeek'
          : result.provider === 'openai'
            ? 'OpenAI'
            : 'Ollama';
      const installHint =
        result.provider === 'ollama'
          ? `请运行 ollama pull ${result.model}`
          : `请确认账号可访问模型 ${result.model}`;
      const hint = result.modelInstalled
        ? `${providerName} 连接成功（${result.elapsedMs}ms），模型可用`
        : `${providerName} 连接成功（${result.elapsedMs}ms），但模型 ${result.model} 未列出，${installHint}`;
      if (result.modelInstalled) ElMessage.success(hint);
      else ElMessage.warning(hint);
    } else {
      ElMessage.error(`${result.error.code}: ${result.error.message}`);
    }
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : String(err));
  } finally {
    testing.value = false;
  }
}
</script>

<template>
  <div class="page settings-view">
    <header class="page-header">
      <h2>系统设置</h2>
      <p class="desc">各提供方配置独立保存，切换后无需重新填写。修改后请保存并测试连接。</p>
    </header>

    <el-card v-loading="store.loading" class="app-card settings-card" shadow="never">
      <el-tabs v-model="activeTab" class="settings-tabs">
        <el-tab-pane label="LLM 与检测参数" name="llm">
          <el-form class="settings-form" label-position="top" @submit.prevent="save">
            <el-divider content-position="left">当前提供方</el-divider>

            <el-form-item label="Provider">
              <el-radio-group v-model="currentProvider" size="default">
                <el-radio-button value="ollama">Ollama</el-radio-button>
                <el-radio-button value="deepseek">DeepSeek</el-radio-button>
                <el-radio-button value="openai">OpenAI</el-radio-button>
              </el-radio-group>
              <div class="hint">选择当前使用的 LLM 提供方；各提供方配置独立保存</div>
            </el-form-item>

            <!-- Ollama 配置 -->
            <template v-if="currentProvider === 'ollama'">
              <el-form-item label="Ollama URL">
                <el-input v-model="ollamaForm.url" placeholder="http://127.0.0.1:11434" />
                <div class="hint">本地或远端 Ollama 服务地址，包含协议与端口</div>
              </el-form-item>
              <el-form-item label="模型">
                <el-input v-model="ollamaForm.model" placeholder="qwen2.5-coder:1.5b" />
                <div class="hint">需先通过 <code>ollama pull &lt;model&gt;</code> 拉取</div>
              </el-form-item>
            </template>

            <!-- DeepSeek 配置 -->
            <template v-else-if="currentProvider === 'deepseek'">
              <el-form-item label="DeepSeek Base URL">
                <el-input v-model="deepseekForm.baseUrl" placeholder="https://api.deepseek.com" />
                <div class="hint">官方为 <code>https://api.deepseek.com</code>（无需 <code>/v1</code> 后缀）</div>
              </el-form-item>
              <el-form-item label="DeepSeek API Key">
                <el-input
                  v-model="deepseekForm.apiKey"
                  type="password"
                  show-password
                  placeholder="在 platform.deepseek.com 申请"
                  autocomplete="off"
                />
                <div class="hint">保存到本地 <code>data/config.json</code>，请妥善保管</div>
              </el-form-item>
              <el-form-item label="模型">
                <el-input v-model="deepseekForm.model" placeholder="deepseek-v4-flash" />
                <div class="hint">推荐 <code>deepseek-v4-flash</code>；校对任务会自动关闭 thinking 模式</div>
              </el-form-item>
            </template>

            <!-- OpenAI 配置 -->
            <template v-else>
              <el-form-item label="OpenAI Base URL">
                <el-input v-model="openaiForm.baseUrl" placeholder="https://api.openai.com/v1" />
                <div class="hint">官方为 <code>https://api.openai.com/v1</code>；可替换为兼容服务地址</div>
              </el-form-item>
              <el-form-item label="OpenAI API Key">
                <el-input
                  v-model="openaiForm.apiKey"
                  type="password"
                  show-password
                  placeholder="sk-..."
                  autocomplete="off"
                />
                <div class="hint">保存到本地 <code>data/config.json</code>，请妥善保管</div>
              </el-form-item>
              <el-form-item label="模型">
                <el-input v-model="openaiForm.model" placeholder="gpt-4o-mini" />
                <div class="hint">OpenAI 模型名，如 gpt-4o-mini / gpt-4o</div>
              </el-form-item>
            </template>

            <el-divider content-position="left">检测行为</el-divider>

            <el-form-item label="结构块标签">
              <el-select
                v-model="sharedForm.structuralTags"
                multiple
                filterable
                allow-create
                default-first-option
                placeholder="按回车添加标签，如 section / concept"
                style="width: 100%"
              />
              <div class="hint">用于切分 chunk 的标签集合；嵌套结构块取最外层</div>
            </el-form-item>

            <el-form-item label="最大并发文件数">
              <el-input-number v-model="sharedForm.maxConcurrentFiles" :min="1" :max="10" />
            </el-form-item>

            <el-form-item label="单块最大字符数">
              <el-input-number v-model="sharedForm.maxChunkChars" :min="500" :max="20000" :step="500" />
            </el-form-item>

            <el-form-item label="请求超时 (ms)">
              <el-input-number v-model="sharedForm.requestTimeoutMs" :min="5000" :max="300000" :step="1000" />
            </el-form-item>

            <el-form-item label="重试次数">
              <el-input-number v-model="sharedForm.retries" :min="0" :max="5" />
            </el-form-item>

            <div class="form-actions">
              <el-button type="primary" :loading="store.loading" @click="save">保存配置</el-button>
              <el-button :loading="testing" @click="testConnection">保存并测试连接</el-button>
            </div>
          </el-form>
        </el-tab-pane>

        <el-tab-pane label="已自动跳过的建议（拒绝记忆）" name="rejections">
          <RejectionList embedded />
        </el-tab-pane>
      </el-tabs>
    </el-card>
  </div>
</template>

<style scoped>
.settings-tabs :deep(.el-tabs__header) {
  margin-bottom: 1.25rem;
}

.settings-form {
  max-width: 640px;
}

.settings-form :deep(.el-divider__text) {
  font-size: 0.85rem;
  color: var(--color-muted);
  font-weight: 500;
}

.form-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-top: 0.5rem;
  padding-top: 0.5rem;
}

.hint {
  color: var(--color-muted);
  font-size: 0.8rem;
  margin-top: 0.35rem;
  line-height: 1.45;
}

code {
  background: #f1f5f9;
  padding: 0.1rem 0.35rem;
  border-radius: 4px;
  font-size: 0.85em;
}
</style>
