<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, RouterLink, RouterView } from 'vue-router';
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import { api } from '@/api/client';
import { useConfigStore } from '@/stores/config';
import { formatLlmSubtitle } from '@/utils/llm';

const route = useRoute();
const configStore = useConfigStore();
const serverOk = ref<boolean | null>(null);

const subtitle = computed(() => {
  const c = configStore.config;
  if (configStore.loading && !c) return '正在加载配置…';
  if (configStore.error && !c) return '配置不可用，请检查后端';
  if (!c) return '未获取到 LLM 配置';
  const pc = c.providers[c.currentProvider];
  return formatLlmSubtitle(c.currentProvider, pc?.model ?? '');
});

async function ping(): Promise<void> {
  try {
    const { ok } = await api.health();
    serverOk.value = ok;
  } catch {
    serverOk.value = false;
  }
}

onMounted(async () => {
  await Promise.all([ping(), configStore.load()]);
});
</script>

<template>
  <el-config-provider :locale="zhCn">
    <div class="layout">
      <header class="header">
        <div class="header-inner">
          <div class="brand">
            <div class="logo" aria-hidden="true">XML</div>
            <div class="brand-text">
              <h1>XML 错别字检测平台</h1>
              <span class="subtitle">{{ subtitle }}</span>
            </div>
          </div>

          <nav class="nav">
            <RouterLink to="/" class="nav-link" :class="{ active: route.name === 'detect' }">
              检测
            </RouterLink>
            <RouterLink to="/settings" class="nav-link" :class="{ active: route.name === 'settings' }">
              设置
            </RouterLink>
            <el-tag
              v-if="serverOk !== null"
              :type="serverOk ? 'success' : 'danger'"
              size="small"
              effect="light"
              round
            >
              {{ serverOk ? '服务正常' : '服务不可达' }}
            </el-tag>
          </nav>
        </div>
      </header>

      <main class="main">
        <RouterView />
      </main>
    </div>
  </el-config-provider>
</template>

<style scoped>
.layout {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.header {
  position: sticky;
  top: 0;
  z-index: 100;
  background: var(--color-surface);
  border-bottom: 1px solid var(--color-border);
  box-shadow: var(--shadow-sm);
}

.header-inner {
  max-width: var(--content-max);
  margin: 0 auto;
  padding: 0 1.5rem;
  height: var(--header-height);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1.5rem;
}

.brand {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  min-width: 0;
}

.logo {
  flex-shrink: 0;
  width: 40px;
  height: 40px;
  border-radius: var(--radius-md);
  background: linear-gradient(135deg, #3b82f6, #1d4ed8);
  color: #fff;
  font-size: 0.7rem;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  letter-spacing: 0.02em;
}

.brand-text {
  min-width: 0;
}

.brand h1 {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 600;
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.subtitle {
  display: block;
  color: var(--color-muted);
  font-size: 0.8rem;
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.nav {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-shrink: 0;
}

.nav-link {
  color: #475569;
  text-decoration: none;
  padding: 0.45rem 0.9rem;
  border-radius: 8px;
  font-size: 0.9rem;
  font-weight: 500;
  transition:
    background 0.15s,
    color 0.15s;
}

.nav-link:hover {
  background: #f1f5f9;
  color: var(--color-text);
}

.nav-link.active {
  background: var(--color-primary-soft);
  color: var(--color-primary);
}

.main {
  flex: 1;
  max-width: var(--content-max);
  width: 100%;
  margin: 0 auto;
  padding: 1.5rem;
}

@media (max-width: 640px) {
  .header-inner {
    flex-wrap: wrap;
    height: auto;
    padding: 0.75rem 1rem;
  }

  .brand h1,
  .subtitle {
    white-space: normal;
  }
}
</style>
