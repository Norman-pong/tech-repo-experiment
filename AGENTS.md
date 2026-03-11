# AGENT 技术文档

## 概述

### 文档元信息

| 字段 | 值 |
| --- | --- |
| 文档名称 | A2A Monorepo AGENT 技术文档 |
| 文档版本 | v0.3.0 |
| 状态 | Draft |
| 最后更新 | 2026-03-11 |
| 作者 | AI Assistant |
| 评审人 | 待确认（建议：`@tech-lead`、`@gateway-owner`） |
| 适用范围 | `apps/a2a-console`、`apps/a2a-gateway`、`apps/a2a-runtime`、`packages/*` |

### 目录

- [1. 概述](#概述)
- [2. 快速开始](#快速开始)
- [3. 配置说明](#配置说明)
- [4. 接口定义](#接口定义)
- [5. 状态机](#状态机)
- [6. 错误码](#错误码)
- [7. 示例](#示例)
- [8. 版本历史](#版本历史)

### 系统分层结构

```mermaid
flowchart TB
  subgraph FE[前端层]
    Console[apps/a2a-console\nReact 19 + Vite + shadcn/ui]
  end
  subgraph BE[后端接入层]
    Gateway[apps/a2a-gateway\nElysia HTTP + WebSocket]
    Runtime[apps/a2a-runtime\n任务入口/扩展 Worker]
  end
  subgraph Domain[领域与适配层]
    Shared[packages/shared\n协议类型与 Provider 规范]
    Adapter[packages/model-adapter\nOpenAI 兼容适配 + Fallback]
  end
  subgraph Infra[数据与基础设施层]
    Redis[(Redis\n会话持久化)]
    Logger[结构化日志模块]
    Bus[内部事件总线]
    Config[配置中心\nYAML + ENV + 热更新]
  end
  Console --> Gateway
  Gateway --> Adapter
  Adapter --> ExternalModel[第三方模型服务]
  Gateway --> Redis
  Gateway --> Logger
  Gateway --> Bus
  Gateway --> Config
  Runtime --> Adapter
  Shared --> Gateway
  Shared --> Runtime
  Shared --> Console
```

### 核心模块职责与依赖关系

| 模块 | 主要职责 | 直接依赖 | 对外接口 |
| --- | --- | --- | --- |
| `a2a-console` | 会话 UI、WS 流式展示、会话历史管理 | 浏览器 Fetch/WS | 调用网关 HTTP/WS |
| `a2a-gateway` | 协议接入、会话编排、错误统一处理 | `@a2a/shared`、`@a2a/model-adapter`、Redis、日志模块 | `/a2a/*`、`/health`、`/a2a/ws/chat` |
| `a2a-runtime` | 运行时任务入口与 provider 路由 | `@a2a/shared`、`@a2a/model-adapter` | 程序化调用 |
| `@a2a/shared` | A2A 类型定义、Provider 规范 | 无 | TypeScript 类型与工具函数 |
| `@a2a/model-adapter` | OpenAI 兼容协议封装、Fallback 路由 | 全局 `fetch` | `ModelRouter.infer()` |
| Redis 模块 | 持久化、连接池、健康检查、批量 CRUD | `ioredis` | `set/mset/get/mget/del/mdels/healthCheck` |
| 日志模块 | JSON 日志、通道输出、脱敏、指标 | OTel API、FS/UDP/HTTP | `trace/debug/info/warn/error/fatal` |

### 部署拓扑与通信方式

```mermaid
flowchart LR
  Browser[Browser\nConsole UI] -->|HTTP/WS| GatewaySvc[a2a-gateway]
  GatewaySvc -->|TCP 6379| RedisSvc[(Redis)]
  GatewaySvc -->|HTTPS| ProviderSvc[Qwen/OpenAI/Kimi]
  GatewaySvc -->|HTTP| LogReceiver[Remote HTTP Log Receiver]
  GatewaySvc -->|UDP| Syslog[Syslog Server]
  GatewaySvc -->|stdout/file| LogStorage[(本地日志)]
```

### 数据流、事件流与配置策略

```mermaid
sequenceDiagram
  participant U as User
  participant C as Console
  participant G as Gateway
  participant R as Redis
  participant M as Model Adapter
  participant P as Provider API
  U->>C: 输入消息
  C->>G: WS chat.send
  G->>R: 读取 session
  G->>R: 写入 user message
  G->>M: infer(task)
  M->>P: POST /chat/completions
  P-->>M: completion
  M-->>G: A2ATaskResult
  G-->>C: chat.start/chat.delta/chat.done
  G->>R: 写入 assistant message
  G-->>C: 可选 chat.error
```

- 配置合并优先级：默认值 < YAML < ENV。
- 配置热更新：`ConfigCenter.watch()` 监听 `infra.yaml` 变化并回调。
- 事件发布：
  - Redis 健康事件：`redis.health.changed`
  - 键空间变更事件：`keyspace.changed`
  - 日志指标事件：`logger.metrics`

### 非功能设计

| 维度 | 现状 | 备注 |
| --- | --- | --- |
| 安全 | CORS、错误统一封装、日志脱敏 | 网关鉴权机制待确认（建议增加 API Key 或 JWT） |
| 监控 | `/health` + 日志模块指标 | 指标对接 Prometheus 待确认 |
| 日志 | JSON + 多通道异步输出 + P99 统计 | 结构字段固定，支持动态级别 |
| 灾备 | Redis 支持 sentinel/cluster 配置项 | 真实主从切换演练待确认 |
| 扩展性 | Provider 配置集中、ModelRouter fallback | 可水平扩展网关实例 |

## 快速开始

### 本地启动

```bash
pnpm install
pnpm dev:gateway
pnpm dev:console
```

### 最小环境变量

```powershell
$env:QWEN_API_KEY="your_qwen_key"
$env:OPENAI_API_KEY="your_openai_key"
$env:KIMI_API_KEY="your_kimi_key"
$env:ENABLE_FALLBACK="true"
$env:FALLBACK_PROVIDER="openai"
```

### 编译与测试流水线

```bash
pnpm typecheck
pnpm build
pnpm --filter @apps/a2a-gateway test
pnpm --filter @apps/a2a-gateway test:coverage
pnpm --filter @apps/a2a-gateway bench:log
pnpm --filter @apps/a2a-gateway bench:redis
```

### 部署流程

```mermaid
flowchart LR
  A[代码提交] --> B[pnpm install]
  B --> C[typecheck]
  C --> D[build]
  D --> E[test + coverage]
  E --> F[构建 Docker 镜像]
  F --> G[docker compose 启动]
  G --> H[健康检查与回归]
```

### 环境差异矩阵

| 项目 | 开发环境 | 测试环境 | 预发环境 | 生产环境 |
| --- | --- | --- | --- | --- |
| Provider Key | 本地 ENV | CI Secret | Secret Manager | Secret Manager |
| Redis 模式 | standalone 或 mock | standalone | sentinel | sentinel/cluster |
| 日志输出 | console + file | file + remote HTTP | file + syslog + HTTP | file + syslog + HTTP |
| 模型调用 | 可启用 `MOCK_MODEL_RESPONSE` | 建议关闭 | 关闭 | 关闭 |
| Fallback | 可选启用 | 启用 | 启用 | 启用 |

### 容量评估与水平扩展策略

- 网关无状态化，核心状态存 Redis，可横向扩容多实例。
- Redis 建议生产使用 sentinel 或 cluster，避免单点故障。
- 日志通道启用异步队列，默认队列上限 `100000`，超限触发丢弃计数。
- 压测基准（当前库内报告）：
  - 日志 50k 条：CPU < 30%
  - Redis 10k ops：当前为 mock 模式结果，真实 Redis 待确认

### 故障演练与回滚策略

| 场景 | 演练步骤 | 回滚策略 |
| --- | --- | --- |
| Redis 不可用 | 断开 Redis 网络，观察 `/health` 与错误日志 | 切回可用 Redis，或切换到哨兵主节点 |
| 模型服务失败 | 模拟 provider 5xx | 启用 fallback provider |
| 日志通道故障 | 关闭 remote HTTP / syslog | 保留 console/file 通道，降级运行 |
| 配置误更新 | 修改 `infra.yaml` 注入错误值 | 恢复上一个版本配置并触发 reload |

## 配置说明

### 配置源与优先级

1. 内置默认配置
2. `config/infra.yaml`
3. 环境变量覆盖

### Redis 配置参数

| 字段名 | 类型 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- | --- |
| `REDIS_MODE` | string | 否 | `standalone` | 可选 `standalone/cluster/sentinel` |
| `REDIS_TIMEOUT_MS` | number | 否 | `3000` | 连接超时上限（毫秒） |
| `REDIS_HOST` | string | 否 | `127.0.0.1` | standalone 主机 |
| `REDIS_PORT` | number | 否 | `6379` | standalone 端口 |
| `REDIS_PASSWORD` | string | 否 | 空 | Redis 认证密码 |
| `REDIS_DB` | number | 否 | `0` | 逻辑库编号 |
| `REDIS_KEY_PREFIX` | string | 否 | `a2a:` | 键前缀 |
| `REDIS_POOL_SIZE` | number | 否 | `4` | 写连接池大小 |
| `REDIS_CLUSTER_NODES` | string | 否 | 空 | cluster 节点，逗号分隔 |
| `REDIS_SENTINEL_NAME` | string | 否 | `mymaster` | sentinel 主组名 |
| `REDIS_SENTINELS` | string | 否 | 空 | sentinel 节点，逗号分隔 |
| `REDIS_PERSISTENCE_MODE` | string | 否 | `mixed` | 可选 `rdb/aof/mixed` |
| `REDIS_RDB_SAVE` | string | 否 | `900 1` | RDB 保存策略 |
| `REDIS_RDB_FILE` | string | 否 | `dump.rdb` | RDB 文件名 |
| `REDIS_AOF_ENABLED` | boolean | 否 | `true` | 是否开启 AOF |
| `REDIS_AOF_APPEND_FSYNC` | string | 否 | `everysec` | AOF 同步策略 |

### 日志配置参数

| 字段名 | 类型 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- | --- |
| `LOG_LEVEL` | string | 否 | `INFO` | `TRACE~FATAL` |
| `LOG_QUEUE_LIMIT` | number | 否 | `100000` | 异步队列上限 |
| `LOG_FLUSH_INTERVAL_MS` | number | 否 | `10` | flush 周期 |
| `LOG_CONSOLE_ENABLED` | boolean | 否 | `true` | 控制台通道开关 |
| `LOG_FILE_ENABLED` | boolean | 否 | `true` | 文件通道开关 |
| `LOG_FILE_DIR` | string | 否 | `./logs` | 日志目录 |
| `LOG_FILE_MAX_MB` | number | 否 | `100` | 单文件大小上限 |
| `LOG_FILE_RETENTION_DAYS` | number | 否 | `30` | 保留天数 |
| `LOG_SYSLOG_ENABLED` | boolean | 否 | `false` | syslog 通道开关 |
| `LOG_REMOTE_HTTP_ENABLED` | boolean | 否 | `false` | HTTP 通道开关 |
| `LOG_REMOTE_HTTP_ENDPOINT` | string | 否 | `http://127.0.0.1:8088/logs` | 远端日志接收地址 |
| `LOG_REDACT_ENABLED` | boolean | 否 | `true` | 脱敏开关 |
| `LOG_REDACT_PATTERNS` | string | 否 | 空 | 自定义脱敏正则，逗号分隔 |

### 待确认配置项修正建议

| 项目 | 当前描述 | 风险 | 建议值 |
| --- | --- | --- | --- |
| 生产 Redis 持久化策略 | `mixed` 作为通用默认 | AOF/RDB 性能策略依负载差异较大 | 待确认（建议生产 `aof`，测试 `mixed`） |
| 远端日志超时 | 固定 `3000ms` | 高延迟网络可能导致丢日志 | 待确认（建议 `5000ms`） |
| 日志文件压缩时机 | 非当日日志即尝试压缩 | 高峰期可能产生 I/O 抖动 | 待确认（建议离峰批处理） |

## 接口定义

### HTTP 接口清单

| URL | 方法 | 请求格式 | 响应格式 | 说明 |
| --- | --- | --- | --- | --- |
| `/health` | GET | 无 | `{ ok, dependencies.redis }` | 服务与 Redis 健康 |
| `/a2a/hello` | POST | `A2AHelloRequest` | `A2AHelloResponse` | 协议握手 |
| `/a2a/task` | POST | `A2ATaskRequest` | `A2ATaskResult` | 单轮任务推理 |
| `/a2a/session/:sessionId` | GET | Path 参数 | `{ sessionId, messages[] }` | 会话历史读取 |
| `/a2a/session/:sessionId` | DELETE | Path 参数 | `{ sessionId, cleared }` | 清空会话 |

### WebSocket 接口清单

| URL | 方向 | 事件类型 | 数据格式 | 说明 |
| --- | --- | --- | --- | --- |
| `/a2a/ws/chat` | C->S | `chat.send` | `{ sessionId, provider, content, temperature? }` | 发送用户消息 |
| `/a2a/ws/chat` | C->S | `session.clear` | `{ sessionId }` | 清空会话 |
| `/a2a/ws/chat` | S->C | `chat.start` | `{ traceId, sessionId }` | 流式开始 |
| `/a2a/ws/chat` | S->C | `chat.delta` | `{ traceId, sessionId, chunk }` | 流式增量 |
| `/a2a/ws/chat` | S->C | `chat.done` | `{ traceId, sessionId, message, finishReason, usage }` | 流式完成 |
| `/a2a/ws/chat` | S->C | `chat.error` | `{ traceId?, sessionId?, message }` | 流式失败 |
| `/a2a/ws/chat` | S->C | `session.cleared` | `{ sessionId }` | 会话已清空 |

### 关键请求参数定义

| 字段名 | 类型 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- | --- |
| `traceId` | string | 是 | 无 | 请求链路追踪标识 |
| `sessionId` | string | 是 | 无 | 会话标识 |
| `provider` | string | 是 | 无 | `qwen/openai/kimi` |
| `stage` | string | 是 | `RUNNING` | A2A 任务阶段 |
| `messages` | array | 是 | 无 | 上下文消息数组 |
| `temperature` | number | 否 | 无 | 采样参数 |

### 请求/响应格式示例

```json
{
  "traceId": "trace-100",
  "sessionId": "s-100",
  "stage": "RUNNING",
  "provider": "qwen",
  "messages": [
    {
      "role": "user",
      "content": "请用一句话介绍 A2A"
    }
  ],
  "temperature": 0.7
}
```

## 状态机

### A2A 任务状态

```mermaid
stateDiagram-v2
  [*] --> INIT
  INIT --> NEGOTIATED
  NEGOTIATED --> RUNNING
  RUNNING --> WAIT_TOOL
  WAIT_TOOL --> RUNNING
  RUNNING --> SUCCEEDED
  RUNNING --> FAILED
  RUNNING --> TIMEOUT
```

### 会话消息状态

```mermaid
stateDiagram-v2
  [*] --> user_sent
  user_sent --> assistant_streaming: chat.start
  assistant_streaming --> assistant_streaming: chat.delta
  assistant_streaming --> assistant_done: chat.done
  assistant_streaming --> assistant_error: chat.error
  assistant_done --> [*]
  assistant_error --> [*]
```

### 异常处理策略

| 场景 | 触发条件 | 处理策略 |
| --- | --- | --- |
| Provider 调用失败 | 非 2xx 或超时 | 若启用 fallback 则切换 provider，否则抛错 |
| WS 非法载荷 | 缺少 `sessionId/provider/content` | 返回 `chat.error: invalid_payload` |
| Redis 写失败 | 连接中断或写池不可用 | 返回 `statusCode=1`，记录错误日志 |
| 网关未捕获异常 | 运行时异常 | HTTP 统一返回 `A2A_RUNTIME_ERROR` |

## 错误码

### 标准错误码

| 错误码 | HTTP/通道 | 含义 | 处理建议 |
| --- | --- | --- | --- |
| `A2A_RUNTIME_ERROR` | HTTP 500 | 网关运行时异常 | 记录 traceId 并重试 |
| `provider_not_configured:<name>` | HTTP/内部异常 | provider 未配置 | 检查对应 `*_API_KEY` |
| `provider_error:<status>:<detail>` | HTTP/内部异常 | 上游模型错误 | 启用 fallback 或限流重试 |
| `missing_env:<keys>` | 启动阶段 | 未配置任何可用 provider | 补全环境变量后重启 |
| `invalid_payload` | WS `chat.error` | WS 请求参数非法 | 校验字段后重发 |
| `redis_write_pool_empty` | 内部异常 | Redis 写连接池为空 | 检查 Redis 可用性与 pool 配置 |

### 待确认错误码补充建议

| 建议错误码 | 适用场景 | 建议说明 |
| --- | --- | --- |
| `AUTH_REQUIRED` | 待接入鉴权后 | 未携带有效认证信息 |
| `RATE_LIMITED` | 待接入限流后 | 请求超过阈值 |
| `CONFIG_INVALID` | 配置热更新失败 | 配置解析或校验失败 |

## 示例

### 协议握手示例

```bash
curl -X POST http://localhost:3000/a2a/hello \
  -H "Content-Type: application/json" \
  -d "{\"protocolVersion\":\"a2a.v0\",\"traceId\":\"trace-1\",\"preferredProvider\":\"qwen\"}"
```

### 任务调用示例

```bash
curl -X POST http://localhost:3000/a2a/task \
  -H "Content-Type: application/json" \
  -d "{\"traceId\":\"trace-2\",\"sessionId\":\"s1\",\"stage\":\"RUNNING\",\"provider\":\"qwen\",\"messages\":[{\"role\":\"user\",\"content\":\"你好\"}]}"
```

### WebSocket 消息示例

```json
{
  "type": "chat.send",
  "sessionId": "s1",
  "provider": "qwen",
  "content": "给我一段 TypeScript 示例",
  "temperature": 0.7
}
```

### Docker 启动示例

```bash
docker compose -f docker/docker-compose.redis-logging.yml up -d redis log-receiver
```

### markdownlint 校验命令

```bash
pnpm dlx markdownlint-cli AGENTS.md --disable MD013 MD024
```

## 版本历史

| 版本 | 日期 | 作者 | 变更说明 |
| --- | --- | --- | --- |
| v0.3.0 | 2026-03-11 | AI Assistant | 按 AGENT 文档标准重构章节，补齐接口、状态机、错误码、配置表与演练策略 |
| v0.2.0 | 2026-03-11 | AI Assistant | 新增 Redis 持久化与结构化日志模块 |
| v0.1.0 | 2026-03-10 | AI Assistant | 初始 A2A PoC 架构与基础接口 |
