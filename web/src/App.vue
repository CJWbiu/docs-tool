<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRoute, RouterLink, RouterView } from 'vue-router';
import { api } from '@/api/client';

const route = useRoute();
const serverOk = ref<boolean | null>(null);

async function ping(): Promise<void> {
  try {
    const { ok } = await api.health();
    serverOk.value = ok;
  } catch {
    serverOk.value = false;
  }
}

onMounted(ping);
</script>

<template>
  <el-config-provider>
    <div class="layout">
      <header class="header">
        <div class="brand">
          <h1>XML 错别字检测平台</h1>
          <span class="muted">本地运行 · Ollama 驱动</span>
        </div>
        <nav class="nav">
          <RouterLink to="/" :class="{ active: route.name === 'detect' }">检测</RouterLink>
          <RouterLink to="/settings" :class="{ active: route.name === 'settings' }">
            设置
          </RouterLink>
          <el-tag
            v-if="serverOk !== null"
            :type="serverOk ? 'success' : 'danger'"
            size="small"
            effect="light"
          >
            {{ serverOk ? '服务正常' : '服务不可达' }}
          </el-tag>
        </nav>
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
  background: #f8fafc;
  color: #1f2937;
  font-family:
    system-ui,
    -apple-system,
    'Segoe UI',
    Roboto,
    'Helvetica Neue',
    Arial,
    sans-serif;
}

.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 1rem 2rem;
  background: #fff;
  border-bottom: 1px solid #e5e7eb;
}

.brand {
  display: flex;
  flex-direction: column;
}
.brand h1 {
  margin: 0;
  font-size: 1.15rem;
}
.muted {
  color: #6b7280;
  font-size: 0.85rem;
}

.nav {
  display: flex;
  align-items: center;
  gap: 1rem;
}
.nav a {
  color: #374151;
  text-decoration: none;
  padding: 0.4rem 0.75rem;
  border-radius: 6px;
}
.nav a.active {
  background: #eff6ff;
  color: #1d4ed8;
}

.main {
  max-width: 1280px;
  margin: 0 auto;
  padding: 1.5rem 2rem;
}
</style>
