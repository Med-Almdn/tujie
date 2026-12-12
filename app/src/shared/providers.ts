// Cloud model providers the Settings page offers. All speak the OpenAI chat API, so one address,
// one key and a model name are enough. The model box starts empty: the user types the model
// their provider serves.

export interface ProviderPreset {
  id: string;
  name: string;
  baseUrl: string;
  /** Where to get a key. */
  keyUrl: string;
}

export const PROVIDERS: ProviderPreset[] = [
  {
    id: "openai",
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    keyUrl: "https://platform.openai.com/api-keys",
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    baseUrl: "https://api.deepseek.com/v1",
    keyUrl: "https://platform.deepseek.com/api_keys",
  },
  {
    id: "moonshot",
    name: "Kimi · Moonshot",
    baseUrl: "https://api.moonshot.cn/v1",
    keyUrl: "https://platform.moonshot.cn/console/api-keys",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    keyUrl: "https://openrouter.ai/keys",
  },
  { id: "custom", name: "Other (OpenAI-compatible)", baseUrl: "", keyUrl: "" },
];

/** Local servers that speak the same API. */
export const LOCAL_SERVERS = [
  { id: "ollama", name: "Ollama", baseUrl: "http://127.0.0.1:11434/v1", example: "qwen2.5:7b" },
  { id: "lmstudio", name: "LM Studio", baseUrl: "http://127.0.0.1:1234/v1", example: "qwen2.5-7b-instruct" },
] as const;

export function providerById(id: string): ProviderPreset {
  return PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[PROVIDERS.length - 1]!;
}
