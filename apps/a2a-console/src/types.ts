export interface A2AHelloRequest {
  protocolVersion: string;
  traceId: string;
  preferredProvider: string;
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

export interface A2ATaskRequest {
  traceId: string;
  sessionId: string;
  stage: "RUNNING";
  provider: string;
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  temperature?: number;
}

export interface A2ATaskResult {
  traceId: string;
  sessionId: string;
  stage: string;
  outputText: string;
  finishReason: string;
  usage?: {
    inputTokens: number;
    outputTokens: number;
  };
}

export interface A2AErrorResponse {
  code: string;
  message: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  traceId?: string;
  createdAt: number;
  status?: "streaming" | "done" | "error";
}

export interface ChatWsSendPayload {
  type: "chat.send";
  sessionId: string;
  provider: string;
  content: string;
  temperature?: number;
}

export interface ChatWsClearPayload {
  type: "session.clear";
  sessionId: string;
}

export interface ChatWsStartEvent {
  type: "chat.start";
  traceId: string;
  sessionId: string;
}

export interface ChatWsDeltaEvent {
  type: "chat.delta";
  traceId: string;
  sessionId: string;
  chunk: string;
}

export interface ChatWsDoneEvent {
  type: "chat.done";
  traceId: string;
  sessionId: string;
  message: string;
  finishReason?: string;
  usage?: {
    inputTokens: number;
    outputTokens: number;
  };
}

export interface ChatWsErrorEvent {
  type: "chat.error";
  traceId?: string;
  sessionId?: string;
  message: string;
}

export interface ChatWsClearedEvent {
  type: "session.cleared";
  sessionId: string;
}

export type ChatWsEvent = ChatWsStartEvent | ChatWsDeltaEvent | ChatWsDoneEvent | ChatWsErrorEvent | ChatWsClearedEvent;
