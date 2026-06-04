<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { useConfigStore } from '@/stores/config';
import { api } from '@/api/client';
import type { Config } from '@/api/types';
import RejectionList from '@/components/RejectionList.vue';

const store = useConfigStore();
const testing = ref(false);

async function testConnection(): Promise<void> {
  testing.value = true;
  try {
    await store.save({ ...form, structuralTags: [...form.structuralTags] });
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

const form = reactive<Config>({
  provider: 'ollama',
  ollamaUrl: 'http://127.0.0.1:11434',
  openaiBaseUrl: 'https://api.openai.com/v1',
  openaiApiKey: '',
  model: 'qwen2.5-coder:1.5b',
  structuralTags: [],
  maxChunkChars: 4000,
  maxConcurrentFiles: 3,
  requestTimeoutMs: 60_000,
  retries: 2,
});

onMounted(async () => {
  await store.load();
});

watch(
  () => form.provider,
  (p, prev) => {
    if (p === prev) return;
    if (p === 'deepseek') {
      if (form.openaiBaseUrl === 'https://api.openai.com/v1' || !form.openaiBaseUrl) {
        form.openaiBaseUrl = 'https://api.deepseek.com';
      }
      if (form.model === 'qwen2.5-coder:1.5b' || form.model.startsWith('gpt-')) {
        form.model = 'deepseek-v4-flash';
      }
    } else if (p === 'openai' && prev === 'deepseek') {
      if (form.openaiBaseUrl === 'https://api.deepseek.com') {
        form.openaiBaseUrl = 'https://api.openai.com/v1';
      }
    }
  },
);

watch(
  () => store.config,
  (c) => {
    if (!c) return;
    form.provider = c.provider;
    form.ollamaUrl = c.ollamaUrl;
    form.openaiBaseUrl = c.openaiBaseUrl;
    form.openaiApiKey = c.openaiApiKey;
    form.model = c.model;
    form.structuralTags = [...c.structuralTags];
    form.maxChunkChars = c.maxChunkChars;
    form.maxConcurrentFiles = c.maxConcurrentFiles;
    form.requestTimeoutMs = c.requestTimeoutMs;
    form.retries = c.retries;
  },
  { immediate: true },
);

async function save(): Promise<void> {
  try {
    await store.save({ ...form, structuralTags: [...form.structuralTags] });
    ElMessage.success('已保存');
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : String(err));
  }
}
</script>

<template>
  <el-card v-loading="store.loading" shadow="never">
    <template #header>
      <span>LLM 设置</span>
    </template>

    <el-form label-position="left" label-width="180px" @submit.prevent="save">
      <el-form-item label="Provider">
        <el-radio-group v-model="form.provider">
          <el-radio-button label="ollama">Ollama</el-radio-button>
          <el-radio-button label="deepseek">DeepSeek</el-radio-button>
          <el-radio-button label="openai">OpenAI</el-radio-button>
        </el-radio-group>
        <div class="hint">本地 Ollama、DeepSeek API，或 OpenAI / 兼容服务</div>
      </el-form-item>

      <template v-if="form.provider === 'ollama'">
        <el-form-item label="Ollama URL">
          <el-input v-model="form.ollamaUrl" placeholder="http://127.0.0.1:11434" />
          <div class="hint">本地或远端 Ollama 服务地址，包含协议与端口</div>
        </el-form-item>
      </template>

      <template v-else-if="form.provider === 'deepseek'">
        <el-form-item label="DeepSeek Base URL">
          <el-input v-model="form.openaiBaseUrl" placeholder="https://api.deepseek.com" />
          <div class="hint">官方为 <code>https://api.deepseek.com</code>（无需 <code>/v1</code> 后缀）</div>
        </el-form-item>
        <el-form-item label="DeepSeek API Key">
          <el-input
            v-model="form.openaiApiKey"
            type="password"
            show-password
            placeholder="在 platform.deepseek.com 申请"
            autocomplete="off"
          />
          <div class="hint">保存到本地 <code>data/config.json</code>，请妥善保管</div>
        </el-form-item>
      </template>

      <template v-else>
        <el-form-item label="OpenAI Base URL">
          <el-input v-model="form.openaiBaseUrl" placeholder="https://api.openai.com/v1" />
          <div class="hint">官方为 <code>https://api.openai.com/v1</code>；可替换为兼容服务地址</div>
        </el-form-item>
        <el-form-item label="OpenAI API Key">
          <el-input
            v-model="form.openaiApiKey"
            type="password"
            show-password
            placeholder="sk-..."
            autocomplete="off"
          />
          <div class="hint">保存到本地 <code>data/config.json</code>，请妥善保管</div>
        </el-form-item>
      </template>

      <el-form-item label="模型">
        <el-input
          v-model="form.model"
          :placeholder="
            form.provider === 'deepseek'
              ? 'deepseek-v4-flash'
              : form.provider === 'openai'
                ? 'gpt-4o-mini'
                : 'qwen2.5-coder:1.5b'
          "
        />
        <div v-if="form.provider === 'ollama'" class="hint">
          需先通过 <code>ollama pull &lt;model&gt;</code> 拉取
        </div>
        <div v-else-if="form.provider === 'deepseek'" class="hint">
          推荐 <code>deepseek-v4-flash</code>；校对任务会自动关闭 thinking 模式
        </div>
        <div v-else class="hint">OpenAI 模型名，如 gpt-4o-mini / gpt-4o</div>
      </el-form-item>

      <el-form-item label="结构块标签">
        <el-select
          v-model="form.structuralTags"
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
        <el-input-number v-model="form.maxConcurrentFiles" :min="1" :max="10" />
      </el-form-item>

      <el-form-item label="单块最大字符数">
        <el-input-number v-model="form.maxChunkChars" :min="500" :max="20000" :step="500" />
      </el-form-item>

      <el-form-item label="请求超时 (ms)">
        <el-input-number v-model="form.requestTimeoutMs" :min="5000" :max="300000" :step="1000" />
      </el-form-item>

      <el-form-item label="重试次数">
        <el-input-number v-model="form.retries" :min="0" :max="5" />
      </el-form-item>

      <el-form-item>
        <el-button type="primary" :loading="store.loading" @click="save">保存</el-button>
        <el-button :loading="testing" @click="testConnection">保存并测试连接</el-button>
      </el-form-item>
    </el-form>
  </el-card>

  <RejectionList />
</template>

<style scoped>
.hint {
  color: #6b7280;
  font-size: 0.8rem;
  margin-top: 0.25rem;
}
code {
  background: #f3f4f6;
  padding: 0 4px;
  border-radius: 3px;
}
</style>
