export type LlmProvider = 'ollama' | 'openai' | 'deepseek';

/** 单个 LLM 提供方的配置。 */
export interface LlmProviderConfig {
  model: string;
  /** Ollama 专用：服务地址。 */
  url?: string;
  /** OpenAI/DeepSeek 专用：API 基础地址。 */
  baseUrl?: string;
  /** OpenAI/DeepSeek 专用：API key。 */
  apiKey?: string;
}

/** 多提供方持久化配置。 */
export interface Config {
  /** 当前激活的提供方。 */
  currentProvider: LlmProvider;
  /** 每个提供方的独立配置。 */
  providers: Record<LlmProvider, LlmProviderConfig>;
  structuralTags: string[];
  maxChunkChars: number;
  maxConcurrentFiles: number;
  requestTimeoutMs: number;
  retries: number;
}

/**
 * 由 Config 解析出的运行时扁平配置，供 jobRunner、LLM 调用等消费。
 * 保持与旧版 Config 接口兼容。
 */
export interface ResolvedConfig {
  provider: LlmProvider;
  ollamaUrl: string;
  openaiBaseUrl: string;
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
