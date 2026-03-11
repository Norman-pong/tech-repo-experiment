import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConfigCenter } from "./config-center.js";

test("ConfigCenter 读取 YAML 与热重载", () => {
  const dir = mkdtempSync(join(tmpdir(), "config-center-"));
  const filePath = join(dir, "infra.yaml");
  writeFileSync(
    filePath,
    `redis:\n  mode: standalone\n  timeoutMs: 3000\n  host: 127.0.0.1\n  port: 6379\n  db: 0\n  keyPrefix: "a2a:"\n  poolSize: 2\n  clusterNodes: []\n  sentinel:\n    name: mymaster\n    sentinels: []\n  persistence:\n    mode: mixed\n    rdb:\n      save: "900 1"\n      dir: "./.redis-data"\n      dbFileName: "dump.rdb"\n      intervalMinutes: 15\n    aof:\n      appendOnly: true\n      appendFsSync: everysec\n      dir: "./.redis-data"\n      fileName: "appendonly.aof"\nlogging:\n  level: INFO\n  queueLimit: 1000\n  flushIntervalMs: 10\n  channels:\n    console:\n      enabled: true\n    file:\n      enabled: false\n      directory: "./logs"\n      fileBaseName: "a2a-gateway"\n      maxFileSizeMB: 100\n      retentionDays: 30\n      compressArchive: true\n    syslog:\n      enabled: false\n      host: "127.0.0.1"\n      port: 514\n      protocol: udp4\n    remoteHttp:\n      enabled: false\n      endpoint: "http://127.0.0.1:8088/logs"\n      timeoutMs: 3000\n      headers: {}\n  redact:\n    enabled: true\n    customPatterns: []\n`
  );
  const center = new ConfigCenter(filePath);
  const config = center.getConfig();
  assert.equal(config.redis.host, "127.0.0.1");
  let changed = false;
  center.onChange(() => {
    changed = true;
  });
  writeFileSync(filePath, `redis:\n  host: 10.0.0.2\n`);
  center.reload();
  assert.equal(changed, true);
  center.close();
});
