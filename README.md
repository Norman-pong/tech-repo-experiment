# A2A Monorepo 技术验证

这是一个面向 AI 成果转化场景的 A2A 技术验证工程，目标是验证：

- A2A 消息与状态流转是否可落地
- Qwen 与 OpenAI 是否能在统一接口下切换
- Monorepo 是否支持后续快速扩展到更多 agent 与工具链

## Monorepo 结构

```text
.
├─ apps
│  ├─ a2a-console      # React19 + shadcn/ui 控制台
│  ├─ a2a-gateway      # A2A 接入层（HTTP）
│  └─ a2a-runtime      # 运行时入口（可作为独立 worker 扩展）
├─ packages
│  ├─ model-adapter    # OpenAI 兼容协议适配（Qwen/OpenAI）
│  └─ shared           # A2A 类型与协议基础定义
├─ package.json
├─ pnpm-workspace.yaml
└─ tsconfig.base.json
```

## 关键兼容策略

- 统一 OpenAI 兼容调用：`POST /chat/completions`
- 网关使用 ElysiaJS 实现，并内置 CORS 处理中间件
- Provider 差异仅在配置层体现：
  - Qwen：`QWEN_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1`
  - OpenAI：`OPENAI_BASE_URL=https://api.openai.com/v1`
  - Kimi：`KIMI_BASE_URL=https://api.moonshot.cn/v1`
- 运行时通过 `provider` 字段路由到对应模型

## 供应商扩展约定

- 供应商清单在 `packages/shared/src/providers.ts` 统一声明
- 网关与运行时通过共享工具生成 providers 配置，避免重复维护
- 环境变量遵循 `${PREFIX}_API_KEY/${PREFIX}_MODEL/${PREFIX}_BASE_URL`
- 至少配置一个 `*_API_KEY` 即可启动服务

## 快速开始

1. 使用镜像源并安装依赖

项目已内置 `.npmrc` 指向 `https://registry.npmmirror.com/`。

```bash
pnpm install
```

2. 配置环境变量（PowerShell）

```powershell
$env:QWEN_API_KEY="your_qwen_key"
$env:OPENAI_API_KEY="your_openai_key"
$env:KIMI_API_KEY="your_kimi_key"
$env:QWEN_MODEL="qwen-plus"
$env:OPENAI_MODEL="gpt-4o-mini"
$env:KIMI_MODEL="kimi-k2-5-preview"
$env:ENABLE_FALLBACK="true"
$env:FALLBACK_PROVIDER="openai"
```

3. 启动网关

```bash
pnpm dev:gateway
```

4. 启动前端控制台

```bash
pnpm dev:console
```

默认访问 `http://localhost:5173`。
如果网关端口不是 `3000`，启动前先设置：

```powershell
$env:VITE_A2A_BASE_URL="http://localhost:3001"
$env:VITE_A2A_WS_URL="ws://localhost:3001"
```

5. 测试协议握手

```bash
curl -X POST http://localhost:3000/a2a/hello `
  -H "Content-Type: application/json" `
  -d "{\"protocolVersion\":\"a2a.v0\",\"traceId\":\"trace-1\",\"preferredProvider\":\"qwen\"}"
```

6. 测试任务调用（Qwen）

```bash
curl -X POST http://localhost:3000/a2a/task `
  -H "Content-Type: application/json" `
  -d "{\"traceId\":\"trace-2\",\"sessionId\":\"s1\",\"stage\":\"RUNNING\",\"provider\":\"qwen\",\"messages\":[{\"role\":\"user\",\"content\":\"请用一句话介绍 A2A。\"}]}"
```

## Chat WebSocket 接口

- 连接地址：`ws://<gateway-host>/a2a/ws/chat`
- 发送消息：
  - `{"type":"chat.send","sessionId":"s1","provider":"qwen","content":"你好","temperature":0.7}`
- 清空会话：
  - `{"type":"session.clear","sessionId":"s1"}`
- 事件类型：
  - `chat.start` / `chat.delta` / `chat.done` / `chat.error` / `session.cleared`

## 测试建议

- 功能验证：`pnpm typecheck && pnpm build`
- WebSocket 压测：`pnpm --filter @apps/a2a-gateway bench:ws`

## Redis 与日志模块

- 统一配置文件：`config/infra.yaml`
- Redis 模块文档：`docs/redis-logging-module.md`
- 单测报告：`docs/reports/unit-test-report.md`
- 压测报告：`docs/reports/pressure-report.md`
- 变更记录：`CHANGELOG.md`

### 常用命令

```bash
pnpm --filter @apps/a2a-gateway test
pnpm --filter @apps/a2a-gateway test:coverage
pnpm --filter @apps/a2a-gateway bench:redis
pnpm --filter @apps/a2a-gateway bench:log
```

### Docker 验证环境

```bash
docker compose -f docker/docker-compose.redis-logging.yml up -d redis log-receiver
```
