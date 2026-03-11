import { ModelRouter, type ModelRouterConfig } from "@a2a/model-adapter";
import {
  buildProviderConfigs,
  hasConfiguredProvider,
  requiredProviderApiKeyNames,
  type A2ATaskRequest,
  type A2ATaskResult
} from "@a2a/shared";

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

export const runA2ATask = async (request: A2ATaskRequest): Promise<A2ATaskResult> => {
  return router.infer(request);
};

if (process.argv.includes("--self-check")) {
  const sampleRequest: A2ATaskRequest = {
    traceId: "trace-self-check",
    sessionId: "session-self-check",
    stage: "RUNNING",
    provider: "qwen",
    messages: [{ role: "user", content: "Say hello in Chinese in one sentence." }]
  };
  const result = await runA2ATask(sampleRequest);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}
