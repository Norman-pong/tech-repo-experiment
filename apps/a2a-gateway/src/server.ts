import { Elysia } from "elysia";
import { cors } from "@elysiajs/cors";
import { node } from "@elysiajs/node";
import { ModelRouter, type ModelRouterConfig } from "@a2a/model-adapter";
import {
  buildProviderConfigs,
  type CanonicalMessage,
  hasConfiguredProvider,
  requiredProviderApiKeyNames,
  type A2AHelloRequest,
  type A2AHelloResponse,
  type A2ATaskRequest,
  type A2ATaskResult
} from "@a2a/shared";
import { getSessionRepository } from "./infra/redis/session-repository.js";
import { getRedisModule } from "./infra/redis/redis-module.js";
import { getStructuredLogger } from "./infra/logging/logger.js";

const providers = buildProviderConfigs(process.env);

if (!hasConfiguredProvider(providers)) {
  throw new Error(`missing_env:${requiredProviderApiKeyNames()}`);
}

const config: ModelRouterConfig = {
  providers,
  enableFallback: process.env.ENABLE_FALLBACK === "true",
  fallbackProvider: process.env.FALLBACK_PROVIDER ?? "openai"
};

const router = new ModelRouter(config);
const redisModule = getRedisModule();
const sessionRepository = getSessionRepository();
const structuredLogger = getStructuredLogger();
const port = Number(process.env.PORT ?? 3000);
const mockModelResponse = process.env.MOCK_MODEL_RESPONSE === "true";

const createTraceId = () => `trace-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const inferTask = async (request: A2ATaskRequest): Promise<A2ATaskResult> => {
  if (!mockModelResponse) {
    return router.infer(request);
  }
  const lastUserMessage = [...request.messages].reverse().find((message) => message.role === "user")?.content ?? "";
  return {
    traceId: request.traceId,
    sessionId: request.sessionId,
    stage: "SUCCEEDED",
    outputText: `Mock(${request.provider}): ${lastUserMessage}`,
    finishReason: "stop",
    usage: {
      inputTokens: Math.max(1, Math.floor(lastUserMessage.length / 3)),
      outputTokens: Math.max(1, Math.floor(lastUserMessage.length / 4))
    }
  };
};

const app = new Elysia({ adapter: node() })
  .use(
    cors({
      origin: true,
      methods: ["GET", "POST", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"]
    })
  )
  .onError(({ error, set }) => {
    structuredLogger.error("GatewayServer", "request_error", error as Error);
    set.status = 500;
    return {
      code: "A2A_RUNTIME_ERROR",
      message: error instanceof Error ? error.message : "unknown_error"
    };
  })
  .get("/health", async () => {
    const redisHealthy = await redisModule.healthCheck();
    return {
      ok: true,
      dependencies: {
        redis: redisHealthy
      }
    };
  })
  .post("/a2a/hello", ({ body }) => {
    const payload = body as A2AHelloRequest;
    const helloResponse: A2AHelloResponse = {
      serverProtocolVersion: "a2a.v0",
      traceId: payload.traceId,
      capabilities: {
        streaming: false,
        toolCall: false,
        structuredOutput: false
      }
    };
    return helloResponse;
  })
  .post("/a2a/task", async ({ body }) => {
    const payload = body as A2ATaskRequest;
    return inferTask(payload);
  })
  .get("/a2a/session/:sessionId", async ({ params }) => {
    const session = await sessionRepository.get(params.sessionId);
    return {
      sessionId: params.sessionId,
      messages: session?.messages ?? []
    };
  })
  .delete("/a2a/session/:sessionId", async ({ params }) => {
    await sessionRepository.clear(params.sessionId);
    return { sessionId: params.sessionId, cleared: true };
  })
  .ws("/a2a/ws/chat", {
    async message(ws, payload) {
      const parsedPayload =
        typeof payload === "string"
          ? ((JSON.parse(payload) as unknown) ?? {})
          : ((payload as unknown) ?? {});
      const data = parsedPayload as {
        type?: string;
        sessionId?: string;
        provider?: string;
        content?: string;
        temperature?: number;
      };

      if (data.type === "session.clear" && data.sessionId) {
        await sessionRepository.clear(data.sessionId);
        structuredLogger.info("GatewayServer", "session_cleared", { sessionId: data.sessionId });
        ws.send({
          type: "session.cleared",
          sessionId: data.sessionId
        });
        return;
      }

      if (data.type !== "chat.send" || !data.sessionId || !data.provider || !data.content?.trim()) {
        ws.send({
          type: "chat.error",
          message: "invalid_payload"
        });
        structuredLogger.warn("GatewayServer", "invalid_chat_payload", {
          sessionId: data.sessionId,
          provider: data.provider
        });
        return;
      }

      const session = await sessionRepository.get(data.sessionId);
      const traceId = createTraceId();
      const userMessage: CanonicalMessage = {
        role: "user",
        content: data.content.trim()
      };
      session.messages.push(userMessage);
      await sessionRepository.save(session, traceId);
      structuredLogger.info("GatewayServer", "chat_message_received", {
        traceId,
        sessionId: data.sessionId,
        provider: data.provider
      });

      ws.send({
        type: "chat.start",
        traceId,
        sessionId: data.sessionId
      });

      try {
        const result = await inferTask({
          traceId,
          sessionId: data.sessionId,
          stage: "RUNNING",
          provider: data.provider,
          temperature: data.temperature,
          messages: session.messages
        });
        const output = result.outputText ?? "";
        for (let index = 0; index < output.length; index += 18) {
          const chunk = output.slice(index, index + 18);
          ws.send({
            type: "chat.delta",
            traceId,
            sessionId: data.sessionId,
            chunk
          });
          await delay(16);
        }
        session.messages.push({ role: "assistant", content: output });
        await sessionRepository.save(session, traceId);
        ws.send({
          type: "chat.done",
          traceId,
          sessionId: data.sessionId,
          message: output,
          finishReason: result.finishReason,
          usage: result.usage
        });
        structuredLogger.info("GatewayServer", "chat_message_completed", {
          traceId,
          sessionId: data.sessionId,
          outputLength: output.length
        });
      } catch (error) {
        ws.send({
          type: "chat.error",
          traceId,
          sessionId: data.sessionId,
          message: error instanceof Error ? error.message : "unknown_error"
        });
        structuredLogger.error("GatewayServer", "chat_message_failed", error as Error, {
          traceId,
          sessionId: data.sessionId
        });
      }
    }
  })
  .listen(port);

structuredLogger.info("GatewayServer", "gateway_listening", { port });
process.stdout.write(`a2a-gateway listening on http://localhost:${port}\n`);
