import type { Config } from './types.js';

/** DeepSeek OpenAI 兼容 API（无 /v1 后缀）。 */
export const DEEPSEEK_BASE_URL = 'https://api.deepseek.com';
export const DEEPSEEK_DEFAULT_MODEL = 'deepseek-v4-flash';

export const DEFAULT_CONFIG: Config = {
  currentProvider: 'ollama',
  providers: {
    ollama: {
      model: 'qwen2.5-coder:1.5b',
      url: 'http://127.0.0.1:11434',
    },
    deepseek: {
      model: 'deepseek-v4-flash',
      baseUrl: 'https://api.deepseek.com',
      apiKey: '',
    },
    openai: {
      model: 'gpt-4o-mini',
      baseUrl: 'https://api.openai.com/v1',
      apiKey: '',
    },
  },
  structuralTags: [
    'section',
    'conbody',
    'body',
    'taskbody',
    'refbody',
    'topic',
    'concept',
    'reference',
    'task',
  ],
  maxChunkChars: 4000,
  maxConcurrentFiles: 3,
  requestTimeoutMs: 60_000,
  retries: 2,
};

export const FILE_LIMITS = {
  maxFileBytes: 5 * 1024 * 1024,
  maxFilesPerJob: 20,
  /**
   * 接受常见的 XML 系技术写作文件扩展名。
   * 这些文件在 tokenizer / 偏移编辑器层都是按通用 XML 文本处理的，
   * 扩展名只用于在前后端做一层白名单与文件名保留。
   */
  allowedExtensions: [
    '.xml',
    '.dita',
    '.ditamap',
    '.bookmap',
    '.ditaval',
    '.xhtml',
  ] as const,
};

export const DATA_DIR = 'data';
export const UPLOADS_DIR = 'data/uploads';
export const CONFIG_FILE = 'data/config.json';
export const STORE_FILE = 'data/store.json';
export const REJECTIONS_FILE = 'data/rejections.json';
