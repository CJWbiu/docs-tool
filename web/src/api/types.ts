/**
 * 前端使用的类型定义，与 server/src/types.ts 保持手动同步。
 * 单向数据流：server 是真相之源；改动 API 契约时，请同步更新这里。
 */

export type LlmProvider = 'ollama' | 'openai' | 'deepseek';

/** 单个 LLM 提供方的配置。 */
export interface LlmProviderConfig {
  model: string;
  url?: string;
  baseUrl?: string;
  apiKey?: string;
}

export interface Config {
  currentProvider: LlmProvider;
  providers: Record<LlmProvider, LlmProviderConfig>;
  structuralTags: string[];
  maxChunkChars: number;
  maxConcurrentFiles: number;
  requestTimeoutMs: number;
  retries: number;
}

export type SuggestionStatus = 'pending' | 'applied' | 'rejected';

export interface Suggestion {
  id: string;
  fileId: string;
  fileName: string;
  path: string;
  original: string;
  replacement: string;
  reason: string;
  contextBefore: string;
  contextAfter: string;
  absoluteStart: number;
  absoluteEnd: number;
  status: SuggestionStatus;
}

export type JobStatus = 'queued' | 'running' | 'completed' | 'failed';

export interface JobProgress {
  totalChunks: number;
  doneChunks: number;
  failedChunks: number;
  autoSkippedCount: number;
}

export interface JobError {
  fileId?: string;
  message: string;
}

export interface JobFile {
  id: string;
  name: string;
  size: number;
}

export interface Job {
  id: string;
  createdAt: number;
  files: JobFile[];
  status: JobStatus;
  progress: JobProgress;
  suggestions: Suggestion[];
  autoSkipped: Suggestion[];
  errors: JobError[];
}

export interface Rejection {
  original: string;
  replacement: string;
  rejectedAt: number;
}

export interface UploadResponse {
  jobId: string;
  files: JobFile[];
}

export interface ApiError {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
