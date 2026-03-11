import { StructuredLogger } from "../src/infra/logging/logger.js";
import type { AppInfraConfig } from "../src/infra/config/config-center.js";
import type { LoggerChannel } from "../src/infra/logging/types.js";

class MemoryChannel implements LoggerChannel {
  async write() {}
  async close() {}
}

const total = Number(process.env.LOG_BENCH_TOTAL ?? "50000");

const config: AppInfraConfig = {
  redis: {
    mode: "standalone",
    timeoutMs: 3000,
    host: "127.0.0.1",
    port: 6379,
    db: 0,
    keyPrefix: "a2a:",
    poolSize: 2,
    clusterNodes: [],
    sentinel: { name: "mymaster", sentinels: [] },
    persistence: {
      mode: "mixed",
      rdb: { save: "900 1", dir: "./.redis-data", dbFileName: "dump.rdb", intervalMinutes: 15 },
      aof: { appendOnly: true, appendFsSync: "everysec", dir: "./.redis-data", fileName: "appendonly.aof" }
    }
  },
  logging: {
    level: "INFO",
    queueLimit: total + 1000,
    flushIntervalMs: 1,
    channels: {
      console: { enabled: false },
      file: {
        enabled: false,
        directory: "./logs",
        fileBaseName: "bench",
        maxFileSizeMB: 100,
        retentionDays: 30,
        compressArchive: true
      },
      syslog: { enabled: false, host: "127.0.0.1", port: 514, protocol: "udp4" },
      remoteHttp: { enabled: false, endpoint: "http://127.0.0.1", timeoutMs: 3000, headers: {} }
    },
    redact: {
      enabled: true,
      customPatterns: []
    }
  }
};

const logger = new StructuredLogger(config, {
  channels: [new MemoryChannel()],
  subscribeConfig: false
});

const start = process.hrtime.bigint();
const startCpu = process.cpuUsage();
for (let index = 0; index < total; index += 1) {
  logger.info("LogBenchmark", `bench-log-${index}`, { value: index });
}
await new Promise((resolve) => setTimeout(resolve, 1000));
const elapsedNs = Number(process.hrtime.bigint() - start);
const elapsedSec = elapsedNs / 1_000_000_000;
const cpu = process.cpuUsage(startCpu);
const cpuPercent = Number((((cpu.user + cpu.system) / 1000) / (elapsedSec * 1000) * 100).toFixed(2));
const metrics = logger.metrics();
await logger.close();
process.stdout.write(
  JSON.stringify(
    {
      totalLogs: total,
      elapsedSec: Number(elapsedSec.toFixed(3)),
      logsPerSec: Number((total / elapsedSec).toFixed(2)),
      cpuPercent,
      dropped: metrics.droppedCount,
      p99LatencyMs: metrics.p99LatencyMs
    },
    null,
    2
  ) + "\n"
);

