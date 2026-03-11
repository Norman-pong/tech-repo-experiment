import type { ModelProvider, ModelProviderConfig } from "./types.js";

export interface ProviderSpec {
  provider: ModelProvider;
  envPrefix: string;
  defaultModel: string;
  defaultBaseURL: string;
}

export const providerSpecs: ProviderSpec[] = [
  {
    provider: "qwen",
    envPrefix: "QWEN",
    defaultModel: "qwen-plus",
    defaultBaseURL: "https://dashscope.aliyuncs.com/compatible-mode/v1"
  },
  {
    provider: "openai",
    envPrefix: "OPENAI",
    defaultModel: "gpt-4o-mini",
    defaultBaseURL: "https://api.openai.com/v1"
  },
  {
    provider: "kimi",
    envPrefix: "KIMI",
    defaultModel: "kimi-k2-5-preview",
    defaultBaseURL: "https://api.moonshot.cn/v1"
  }
];

export const buildProviderConfigs = (env: NodeJS.ProcessEnv): Record<ModelProvider, ModelProviderConfig> => {
  return Object.fromEntries(
    providerSpecs.map((spec) => [
      spec.provider,
      {
        apiKey: env[`${spec.envPrefix}_API_KEY`] ?? "",
        model: env[`${spec.envPrefix}_MODEL`] ?? spec.defaultModel,
        baseURL: env[`${spec.envPrefix}_BASE_URL`] ?? spec.defaultBaseURL
      }
    ])
  );
};

export const hasConfiguredProvider = (providers: Record<ModelProvider, ModelProviderConfig>) => {
  return Object.values(providers).some((providerConfig) => providerConfig.apiKey.length > 0);
};

export const requiredProviderApiKeyNames = () => {
  return providerSpecs.map((spec) => `${spec.envPrefix}_API_KEY`).join("|");
};

