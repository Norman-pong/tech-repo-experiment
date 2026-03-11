import type { A2ATaskRequest, A2ATaskResult, CanonicalMessage, ModelProvider, ModelProviderConfig } from "@a2a/shared";

export type ProviderConfig = ModelProviderConfig;

interface OpenAIChatRequest {
  model: string;
  messages: Array<{ role: string; content: string }>;
  temperature?: number;
}

interface OpenAIChatResponse {
  choices?: Array<{
    finish_reason?: string;
    message?: { content?: string };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
  };
}

const toOpenAIMessages = (messages: CanonicalMessage[]) =>
  messages.map((message) => ({
    role: message.role,
    content: message.content
  }));

export class OpenAICompatibleClient {
  constructor(private readonly config: ProviderConfig) {}

  async runTask(request: A2ATaskRequest): Promise<A2ATaskResult> {
    const payload: OpenAIChatRequest = {
      model: this.config.model,
      messages: toOpenAIMessages(request.messages),
      temperature: request.temperature
    };

    const response = await fetch(`${this.config.baseURL}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.config.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`provider_error:${response.status}:${detail}`);
    }

    const body = (await response.json()) as OpenAIChatResponse;
    const firstChoice = body.choices?.[0];

    return {
      traceId: request.traceId,
      sessionId: request.sessionId,
      stage: "SUCCEEDED",
      outputText: firstChoice?.message?.content ?? "",
      finishReason: firstChoice?.finish_reason ?? "stop",
      usage: {
        inputTokens: body.usage?.prompt_tokens ?? 0,
        outputTokens: body.usage?.completion_tokens ?? 0
      }
    };
  }
}

export interface ModelRouterConfig {
  providers: Record<ModelProvider, ProviderConfig>;
  enableFallback?: boolean;
  fallbackProvider?: ModelProvider;
}

export class ModelRouter {
  private readonly clients: Map<ModelProvider, OpenAICompatibleClient>;
  private readonly enableFallback: boolean;
  private readonly fallbackProvider: ModelProvider;

  constructor(config: ModelRouterConfig) {
    this.clients = new Map(
      Object.entries(config.providers)
        .filter(([, providerConfig]) => providerConfig.apiKey.trim().length > 0)
        .map(([provider, providerConfig]) => [provider, new OpenAICompatibleClient(providerConfig)])
    );
    if (this.clients.size === 0) {
      throw new Error("provider_not_configured:any");
    }
    this.enableFallback = config.enableFallback ?? false;
    this.fallbackProvider = config.fallbackProvider ?? "openai";
  }

  async infer(request: A2ATaskRequest): Promise<A2ATaskResult> {
    const client = this.clients.get(request.provider);
    if (!client) {
      throw new Error(`provider_not_configured:${request.provider}`);
    }

    try {
      return await client.runTask(request);
    } catch (error) {
      if (!this.enableFallback || request.provider === this.fallbackProvider) {
        throw error;
      }
      const fallbackClient = this.clients.get(this.fallbackProvider);
      if (!fallbackClient) {
        throw error;
      }
      return fallbackClient.runTask({
        ...request,
        provider: this.fallbackProvider
      });
    }
  }
}
