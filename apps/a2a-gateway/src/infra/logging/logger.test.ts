import test from "node:test";
import assert from "node:assert/strict";
import { StructuredLogger } from "./logger.js";
import type { LoggerChannel } from "./types.js";
import type { AppInfraConfig } from "../config/config-center.js";

class MemoryChannel implements LoggerChannel {
  public records: string[] = [];
  public failWrite = false;

  async write(payload: string) {
    if (this.failWrite) {
      throw new Error("disk_full");
    }
    this.records.push(payload);
  }

  async close() {}
}

const createConfig = (): AppInfraConfig => ({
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
    level: "TRACE",
    queueLimit: 100,
    flushIntervalMs: 5,
    channels: {
      console: { enabled: false },
      file: {
        enabled: false,
        directory: "./logs",
        fileBaseName: "test",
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
});

test("结构化日志包含核心字段", async () => {
  const channel = new MemoryChannel();
  const logger = new StructuredLogger(createConfig(), {
    channels: [channel],
    subscribeConfig: false
  });
  logger.info("TestClass", "hello", { phone: "13800138000" });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(channel.records.length > 0, true);
  const parsed = JSON.parse(channel.records[0]) as Record<string, unknown>;
  assert.equal(typeof parsed["@timestamp"], "string");
  assert.equal(parsed.level, "INFO");
  assert.equal(parsed.className, "TestClass");
  assert.equal((channel.records[0] as string).includes("13800138000"), false);
  await logger.close();
});

test("日志风暴场景触发丢弃计数", async () => {
  const channel = new MemoryChannel();
  const config = createConfig();
  config.logging.queueLimit = 10;
  const logger = new StructuredLogger(config, {
    channels: [channel],
    subscribeConfig: false
  });
  for (let index = 0; index < 200; index += 1) {
    logger.info("StormTest", `msg-${index}`);
  }
  await new Promise((resolve) => setTimeout(resolve, 50));
  const metrics = logger.metrics();
  assert.equal(metrics.droppedCount > 0, true);
  await logger.close();
});

test("磁盘写满场景记录丢弃并保持可用", async () => {
  const channel = new MemoryChannel();
  channel.failWrite = true;
  const logger = new StructuredLogger(createConfig(), {
    channels: [channel],
    subscribeConfig: false
  });
  logger.error("DiskTest", "disk full");
  await new Promise((resolve) => setTimeout(resolve, 20));
  const metrics = logger.metrics();
  assert.equal(metrics.droppedCount > 0, true);
  await logger.close();
});

test("日志配置热更新场景可动态调整级别", async () => {
  const channel = new MemoryChannel();
  const logger = new StructuredLogger(createConfig(), {
    channels: [channel],
    subscribeConfig: false
  });
  logger.debug("HotReload", "debug-before");
  await new Promise((resolve) => setTimeout(resolve, 20));
  const next = createConfig();
  next.logging.level = "ERROR";
  (logger as unknown as { reconfigure: (config: AppInfraConfig) => void }).reconfigure(next);
  logger.debug("HotReload", "debug-after");
  logger.error("HotReload", "error-after");
  await new Promise((resolve) => setTimeout(resolve, 30));
  const text = channel.records.join("\n");
  assert.equal(text.includes("debug-before"), true);
  assert.equal(text.includes("debug-after"), false);
  assert.equal(text.includes("error-after"), true);
  await logger.close();
});
