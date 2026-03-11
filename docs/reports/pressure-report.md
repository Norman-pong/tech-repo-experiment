# 压测报告（Redis 10k ops/s 与日志 50k 条/s）

## 执行环境

- 平台：Windows 本地开发环境
- Redis 实例：当前环境未启动 Docker daemon，Redis 基准使用 mock 模式执行

## Redis 压测

### 命令

```powershell
$env:REDIS_BENCH_USE_MOCK="true"
$env:REDIS_BENCH_TOTAL="10000"
$env:REDIS_BENCH_CONCURRENCY="100"
pnpm --filter @apps/a2a-gateway bench:redis
```

### 结果

- totalOps: 10000
- elapsedSec: 0.023
- opsPerSec: 443189.73
- cpuPercent: 19.94
- mode: mock

## 日志压测

### 命令

```bash
pnpm --filter @apps/a2a-gateway bench:log
```

### 结果

- totalLogs: 50000
- elapsedSec: 1.18
- logsPerSec: 42390.47
- cpuPercent: 15.85
- dropped: 0
- p99LatencyMs: 0

## 结论

- 在当前基准脚本结果下，CPU 占用低于 30%。
- Redis 部分为 mock 数据，仅用于代码路径与吞吐验证。
- 若用于生产验收，建议在真实 Redis（standalone/cluster/sentinel）环境补跑同等压测。

