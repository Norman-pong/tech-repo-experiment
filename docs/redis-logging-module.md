# Redis 持久化模块与日志模块集成说明

## 架构图

```mermaid
flowchart LR
  UI[Console UI] --> GW[Elysia Gateway]
  GW --> RS[Redis Module]
  GW --> LG[Structured Logger]
  RS --> RB[(Redis Server)]
  RS --> BUS[Internal Message Bus]
  LG --> C1[Console Channel]
  LG --> C2[File Channel]
  LG --> C3[Syslog Channel]
  LG --> C4[Remote HTTP Channel]
  BUS --> SUB[Subscriber Modules]
```

## 模块清单

- 配置中心：`apps/a2a-gateway/src/infra/config/config-center.ts`
- Redis 模块：`apps/a2a-gateway/src/infra/redis/redis-module.ts`
- Redis 会话仓储：`apps/a2a-gateway/src/infra/redis/session-repository.ts`
- 日志模块：`apps/a2a-gateway/src/infra/logging/logger.ts`
- 日志通道：`apps/a2a-gateway/src/infra/logging/channels.ts`
- 脱敏插件：`apps/a2a-gateway/src/infra/logging/redactor.ts`
- 内部总线：`apps/a2a-gateway/src/infra/events/bus.ts`

## Redis 功能说明

- 支持持久化策略：`rdb | aof | mixed`
- 默认策略：
  - RDB：`save 900 1`（15 分钟）
  - AOF：`appendonly yes` + `appendfsync everysec`
- 支持拓扑：`standalone | cluster | sentinel`
- 连接超时：`timeoutMs`，默认 3000ms
- 连接池：`poolSize`，写路径轮询
- 健康检查：`healthCheck()`
- 自动重连：`retryStrategy`
- CRUD 接口：
  - `get/mget`
  - `set/mset`
  - `del/mdels`
- 写接口统一返回：
  - `statusCode`（0 成功 / 1 失败）
  - `success`
  - `elapsedMs`
- 键空间变更事件：
  - `keyspace.changed`

## 日志功能说明

- JSON 结构化字段：
  - `@timestamp` `level` `traceId` `spanId` `className` `message` `stackTrace`
- 级别：`TRACE~FATAL`
- 多通道异步输出：
  - console / file / syslog / remote http
- 文件策略：
  - 按天文件命名
  - 单文件上限 100MB
  - 保留 30 天
  - 历史日志可压缩
- OpenTelemetry：
  - 自动从上下文提取 traceId/spanId
- 指标：
  - `logsPerSecond`
  - `droppedCount`
  - `p99LatencyMs`
- 脱敏：
  - 默认身份证、手机号、银行卡
  - 支持自定义正则

## 配置示例

### YAML

`config/infra.yaml` 已提供完整示例。

### ENV 覆盖

```powershell
$env:APP_INFRA_CONFIG_PATH="./config/infra.yaml"
$env:REDIS_MODE="standalone"
$env:REDIS_HOST="127.0.0.1"
$env:REDIS_PORT="6379"
$env:REDIS_PERSISTENCE_MODE="mixed"
$env:LOG_LEVEL="INFO"
$env:LOG_REMOTE_HTTP_ENABLED="true"
$env:LOG_REMOTE_HTTP_ENDPOINT="http://127.0.0.1:8088/logs"
```

## API 使用

- Redis 健康检查：`GET /health`
- 会话读取：`GET /a2a/session/:sessionId`
- 会话清空：`DELETE /a2a/session/:sessionId`

## Docker 启动

```bash
docker compose -f docker/docker-compose.redis-logging.yml up -d redis log-receiver
```

## 测试与压测命令

```bash
pnpm --filter @apps/a2a-gateway test
pnpm --filter @apps/a2a-gateway test:coverage
pnpm --filter @apps/a2a-gateway bench:redis
pnpm --filter @apps/a2a-gateway bench:log
```

