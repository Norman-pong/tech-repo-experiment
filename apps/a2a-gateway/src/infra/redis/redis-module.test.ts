import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { RedisModule } from "./redis-module.js";
import type { RedisModuleConfig } from "../config/config-center.js";

class FakeRedisClient extends EventEmitter {
  private readonly data = new Map<string, string>();
  private shouldFail = false;

  setFailure(enabled: boolean) {
    this.shouldFail = enabled;
  }

  async ping() {
    if (this.shouldFail) {
      throw new Error("network_down");
    }
    return "PONG";
  }

  async config() {
    return "OK";
  }

  async set(key: string, value: string) {
    if (this.shouldFail) {
      throw new Error("write_failed");
    }
    this.data.set(key, value);
    return "OK";
  }

  async get(key: string) {
    if (this.shouldFail) {
      throw new Error("read_failed");
    }
    return this.data.get(key) ?? null;
  }

  async mset(...pairs: string[]) {
    if (this.shouldFail) {
      throw new Error("write_failed");
    }
    for (let index = 0; index < pairs.length; index += 2) {
      this.data.set(pairs[index], pairs[index + 1]);
    }
    return "OK";
  }

  async mget(...keys: string[]) {
    return keys.map((key) => this.data.get(key) ?? null);
  }

  async del(...keys: string[]) {
    let count = 0;
    for (const key of keys) {
      if (this.data.delete(key)) {
        count += 1;
      }
    }
    return count;
  }

  async quit() {
    return "OK";
  }
}

const baseConfig: RedisModuleConfig = {
  mode: "standalone",
  timeoutMs: 3000,
  host: "127.0.0.1",
  port: 6379,
  db: 0,
  keyPrefix: "a2a:",
  poolSize: 2,
  clusterNodes: [],
  sentinel: {
    name: "mymaster",
    sentinels: []
  },
  persistence: {
    mode: "mixed",
    rdb: {
      save: "900 1",
      dir: "./.redis-data",
      dbFileName: "dump.rdb",
      intervalMinutes: 15
    },
    aof: {
      appendOnly: true,
      appendFsSync: "everysec",
      dir: "./.redis-data",
      fileName: "appendonly.aof"
    }
  }
};

const fakeLogger = {
  info() {},
  warn() {},
  error() {},
  trace() {},
  debug() {},
  fatal() {},
  metrics() {
    return { logsPerSecond: 0, droppedCount: 0, p99LatencyMs: 0 };
  },
  close: async () => {}
};

test("RedisModule CRUD 与批量写操作", async () => {
  const fake = new FakeRedisClient();
  const module = new RedisModule(baseConfig, {
    createClient: () => fake as never,
    logger: fakeLogger as never,
    autoConnect: false,
    subscribeConfig: false
  });
  (module as never as { readClient: FakeRedisClient; writePool: FakeRedisClient[] }).readClient = fake;
  (module as never as { readClient: FakeRedisClient; writePool: FakeRedisClient[] }).writePool = [fake];
  const setResult = await module.set("k1", "v1", undefined, "trace-1");
  assert.equal(setResult.success, true);

  const msetResult = await module.mset(
    [
      { key: "k2", value: "v2" },
      { key: "k3", value: "v3" }
    ],
    "trace-2"
  );
  assert.equal(msetResult.success, true);
  const values = await module.mget(["k2", "k3"]);
  assert.deepEqual(values, ["v2", "v3"]);

  const delResult = await module.del("k3");
  assert.equal(delResult.success, true);
  assert.equal(delResult.data, 1);
});

test("RedisModule 断网场景返回失败状态码", async () => {
  const fake = new FakeRedisClient();
  const module = new RedisModule(baseConfig, {
    createClient: () => fake as never,
    logger: fakeLogger as never,
    autoConnect: false,
    subscribeConfig: false
  });
  (module as never as { readClient: FakeRedisClient; writePool: FakeRedisClient[] }).readClient = fake;
  (module as never as { readClient: FakeRedisClient; writePool: FakeRedisClient[] }).writePool = [fake];
  fake.setFailure(true);
  const result = await module.set("k1", "v1");
  assert.equal(result.success, false);
  assert.equal(result.statusCode, 1);
});

test("RedisModule 健康检查与主从切换事件场景", async () => {
  const fake = new FakeRedisClient();
  const module = new RedisModule(baseConfig, {
    createClient: () => fake as never,
    logger: fakeLogger as never,
    autoConnect: false,
    subscribeConfig: false
  });
  (module as never as { readClient: FakeRedisClient; writePool: FakeRedisClient[] }).readClient = fake;
  (module as never as { readClient: FakeRedisClient; writePool: FakeRedisClient[] }).writePool = [fake];
  fake.emit("ready");
  assert.equal(await module.healthCheck(), true);
  fake.setFailure(true);
  assert.equal(await module.healthCheck(), false);
});

test("RedisModule 批量删除与断开连接", async () => {
  const fake = new FakeRedisClient();
  const module = new RedisModule(baseConfig, {
    createClient: () => fake as never,
    logger: fakeLogger as never,
    autoConnect: false,
    subscribeConfig: false
  });
  (module as never as { readClient: FakeRedisClient; writePool: FakeRedisClient[] }).readClient = fake;
  (module as never as { readClient: FakeRedisClient; writePool: FakeRedisClient[] }).writePool = [fake];
  await module.mset(
    [
      { key: "b1", value: "v1" },
      { key: "b2", value: "v2" }
    ],
    "trace-batch"
  );
  const result = await module.mdels(["b1", "b2"], "trace-batch");
  assert.equal(result.success, true);
  assert.equal(result.data, 2);
  await module.disconnect();
});

test("RedisModule 写池为空时写入失败", async () => {
  const fake = new FakeRedisClient();
  const module = new RedisModule(baseConfig, {
    createClient: () => fake as never,
    logger: fakeLogger as never,
    autoConnect: false,
    subscribeConfig: false
  });
  (module as never as { readClient: FakeRedisClient; writePool: FakeRedisClient[] }).readClient = fake;
  (module as never as { readClient: FakeRedisClient; writePool: FakeRedisClient[] }).writePool = [];
  const result = await module.set("x", "y");
  assert.equal(result.success, false);
});
