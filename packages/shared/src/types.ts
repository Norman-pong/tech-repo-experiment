export type A2AStage =
  | "INIT"
  | "NEGOTIATED"
  | "RUNNING"
  | "WAIT_TOOL"
  | "SUCCEEDED"
  | "FAILED"
  | "TIMEOUT";

export type ModelProvider = string;

export interface ModelProviderConfig {
  apiKey: string;
  model: string;
  baseURL: string;
}

export interface A2AHelloRequest {
  protocolVersion: string;
  traceId: string;
  preferredProvider: ModelProvider;
}

export interface A2AHelloResponse {
  serverProtocolVersion: string;
  traceId: string;
  capabilities: {
    streaming: boolean;
    toolCall: boolean;
    structuredOutput: boolean;
  };
}

export interface CanonicalMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface A2ATaskRequest {
  traceId: string;
  sessionId: string;
  stage: A2AStage;
  provider: ModelProvider;
  messages: CanonicalMessage[];
  temperature?: number;
}

export interface A2ATaskResult {
  traceId: string;
  sessionId: string;
  stage: A2AStage;
  outputText: string;
  finishReason: string;
  usage?: {
    inputTokens: number;
    outputTokens: number;
  };
}
