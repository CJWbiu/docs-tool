export type LlmProvider = 'ollama' | 'openai' | 'deepseek';

export interface Config {
  /** 选择哪个 LLM provider。 */
  provider: LlmProvider;
  ollamaUrl: string;
  /** OpenAI / DeepSeek 等兼容服务的基础地址。 */
  openaiBaseUrl: string;
  /** OpenAI / DeepSeek API key。自托管兼容服务允许为空。 */
  openaiApiKey: string;
  model: string;
  structuralTags: string[];
  maxChunkChars: number;
  maxConcurrentFiles: number;
  requestTimeoutMs: number;
  retries: number;
}

export interface TextNode {
  readonly path: string;
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

export interface Chunk {
  readonly id: string;
  readonly fileId: string;
  readonly nodes: TextNode[];
  readonly contextBefore: TextNode[];
  readonly contextAfter: TextNode[];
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

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
