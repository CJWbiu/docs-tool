import type { LlmProvider } from '@/api/types';

export const PROVIDER_LABELS: Record<LlmProvider, string> = {
  ollama: 'Ollama 本地',
  deepseek: 'DeepSeek API',
  openai: 'OpenAI 兼容 API',
};

export function formatLlmSubtitle(provider: LlmProvider, model: string): string {
  const name = PROVIDER_LABELS[provider];
  const trimmed = model.trim();
  return trimmed ? `${name} · ${trimmed}` : name;
}
