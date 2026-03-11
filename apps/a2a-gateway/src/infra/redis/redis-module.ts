import { Redis, Cluster } from "ioredis";
import type { Redis as RedisClient } from "ioredis";
import { configCenter, type RedisModuleConfig } from "../config/config-center.js";
import { internalBus } from "../events/bus.js";
import { getStructuredLogger, type StructuredLogger } from "../logging/logger.js";

export interface WriteResult<T = unknown> {
  statusCode: number;
  success: boolean;
  elapsedMs: number;
  data?: T;
  error?: string;
}

type RedisLike = RedisClient | Cluster;

interface RedisModuleOptions {
  autoConnect?: boolean;
  createClient?: (config: RedisModuleConfig) => RedisLike;
  logger?: StructuredLogger;
  subscribeConfig?: boolean;
}

const okResult = <T>(elapsedMs: number, data?: T): WriteResult<T> => ({
  statusCode: 0,
  success: true,
  elapsedMs,
  data
});

const failResult = <T = unknown>(elapsedMs: number, error: unknown): WriteResult<T> => ({
  statusCode: 1,
  success: false,
  elapsedMs,
  error: error instanceof Error ? error.message : "unknown_error"
});

export class RedisModule {
  private readClient: RedisLike | null = null;
  private writePool: RedisLike[] = [];
  private pointer = 0;
  private healthy = false;
  private readonly className = "RedisModule";
  private readonly logger: StructuredLogger;

  constructor(
    private config: RedisModuleConfig,
    private readonly options: RedisModuleOptions = {}
  ) {
    this.logger = this.options.logger ?? getStructuredLogger();
    if (this.options.autoConnect !== false) {
      this.connect();
    }
    if (this.options.subscribeConfig !== false) {
      configCenter.onChange((next) => {
        this.reconfigure(next.redis);
      });
    }
  }

  private getConnectionOptions(config: RedisModuleConfig) {
    return {
      connectTimeout: Math.min(3000, config.timeoutMs),
      lazyConnect: false,
      maxRetriesPerRequest: 3,
      retryStrategy: (times: number) => Math.min(1000 * times, 5000)
    };
  }

  private createStandalone(config: RedisModuleConfig) {
    const options = this.getConnectionOptions(config);
    const client = new Redis({
      ...options,
      host: config.host,
      port: config.port,
      db: config.db,
      password: config.password,
      keyPrefix: config.keyPrefix
    });
    return client;
  }

  private createSentinel(config: RedisModuleConfig) {
    const options = this.getConnectionOptions(config);
    return new Redis({
      ...options,
      sentinels: config.sentinel.sentinels,
      name: config.sentinel.name,
      password: config.password,
      db: config.db,
      keyPrefix: config.keyPrefix
    });
  }

  private createCluster(config: RedisModuleConfig) {
    const options = this.getConnectionOptions(config);
    return new Cluster(config.clusterNodes, {
      redisOptions: {
        connectTimeout: options.connectTimeout,
        password: config.password,
        keyPrefix: config.keyPrefix
      }
    });
  }

  private createClient(config: RedisModuleConfig) {
    if (this.options.createClient) {
      return this.options.createClient(config);
    }
    if (config.mode === "cluster") {
      return this.createCluster(config);
    }
    if (config.mode === "sentinel") {
      return this.createSentinel(config);
    }
    return this.createStandalone(config);
  }

  private hookHealthEvents(client: RedisLike) {
    client.on("ready", () => {
      if (!this.healthy) {
        this.healthy = true;
        internalBus.publish("redis.health.changed", {
          healthy: true,
          timestamp: new Date().toISOString()
        });
      }
    });
    client.on("error", (error: Error) => {
      if (this.healthy) {
        this.healthy = false;
        internalBus.publish("redis.health.changed", {
          healthy: false,
          reason: error.message,
          timestamp: new Date().toISOString()
        });
      }
      this.logger.error(this.className, "redis_client_error", error);
    });
    client.on("end", () => {
      if (this.healthy) {
        this.healthy = false;
        internalBus.publish("redis.health.changed", {
          healthy: false,
          reason: "connection_end",
          timestamp: new Date().toISOString()
        });
      }
    });
  }

  private async applyPersistenceConfig(client: RedisLike, config: RedisModuleConfig) {
    try {
      const saveValue = `${config.persistence.rdb.intervalMinutes * 60} 1`;
      if (config.persistence.mode === "rdb" || config.persistence.mode === "mixed") {
        await client.config("SET", "save", config.persistence.rdb.save || saveValue);
        await client.config("SET", "dbfilename", config.persistence.rdb.dbFileName);
      }
      if (config.persistence.mode === "aof" || config.persistence.mode === "mixed") {
        await client.config("SET", "appendonly", config.persistence.aof.appendOnly ? "yes" : "no");
        await client.config("SET", "appendfsync", config.persistence.aof.appendFsSync);
      }
    } catch (error) {
      this.logger.warn(this.className, "apply_persistence_failed", {
        error: error instanceof Error ? error.message : "unknown_error"
      });
    }
  }

  private connect() {
    this.disconnect();
    this.writePool = [];
    const readClient = this.createClient(this.config);
    this.readClient = readClient;
    this.hookHealthEvents(readClient);
    for (let index = 0; index < this.config.poolSize; index += 1) {
      const writeClient = this.createClient(this.config);
      this.hookHealthEvents(writeClient);
      this.writePool.push(writeClient);
    }
    void this.applyPersistenceConfig(readClient, this.config);
  }

  private reconfigure(next: RedisModuleConfig) {
    this.config = next;
    this.connect();
  }

  private pickWriter() {
    if (this.writePool.length === 0) {
      throw new Error("redis_write_pool_empty");
    }
    const target = this.writePool[this.pointer % this.writePool.length];
    this.pointer += 1;
    return target;
  }

  private publishKeyspaceEvent(key: string, action: "create" | "update" | "delete" | "batch", traceId?: string) {
    internalBus.publish("keyspace.changed", {
      key,
      action,
      traceId,
      timestamp: new Date().toISOString()
    });
  }

  async healthCheck() {
    if (!this.readClient) {
      return false;
    }
    try {
      const pong = await this.readClient.ping();
      return pong === "PONG";
    } catch {
      return false;
    }
  }

  async get(key: string) {
    if (!this.readClient) {
      return null;
    }
    return this.readClient.get(key);
  }

  async mget(keys: string[]) {
    if (!this.readClient) {
      return [];
    }
    return this.readClient.mget(...keys);
  }

  async set(key: string, value: string, ttlSeconds?: number, traceId?: string): Promise<WriteResult> {
    const start = Date.now();
    try {
      const writer = this.pickWriter();
      if (ttlSeconds && ttlSeconds > 0) {
        await writer.set(key, value, "EX", ttlSeconds);
      } else {
        await writer.set(key, value);
      }
      const elapsedMs = Date.now() - start;
      this.logger.info(this.className, "redis_set", { key, elapsedMs, statusCode: 0 });
      this.publishKeyspaceEvent(key, "update", traceId);
      return okResult(elapsedMs);
    } catch (error) {
      const elapsedMs = Date.now() - start;
      this.logger.error(this.className, "redis_set_failed", error as Error, { key, elapsedMs, statusCode: 1 });
      return failResult<number>(elapsedMs, error);
    }
  }

  async mset(entries: Array<{ key: string; value: string }>, traceId?: string): Promise<WriteResult> {
    const start = Date.now();
    try {
      const writer = this.pickWriter();
      const pairs = entries.flatMap((item) => [item.key, item.value]);
      await writer.mset(...pairs);
      const elapsedMs = Date.now() - start;
      this.logger.info(this.className, "redis_mset", { count: entries.length, elapsedMs, statusCode: 0 });
      this.publishKeyspaceEvent("batch", "batch", traceId);
      return okResult(elapsedMs, { count: entries.length });
    } catch (error) {
      const elapsedMs = Date.now() - start;
      this.logger.error(this.className, "redis_mset_failed", error as Error, { elapsedMs, statusCode: 1 });
      return failResult<number>(elapsedMs, error);
    }
  }

  async del(key: string, traceId?: string): Promise<WriteResult<number>> {
    const start = Date.now();
    try {
      const writer = this.pickWriter();
      const deleted = await writer.del(key);
      const elapsedMs = Date.now() - start;
      this.logger.info(this.className, "redis_del", { key, elapsedMs, statusCode: 0, deleted });
      this.publishKeyspaceEvent(key, "delete", traceId);
      return okResult(elapsedMs, deleted);
    } catch (error) {
      const elapsedMs = Date.now() - start;
      this.logger.error(this.className, "redis_del_failed", error as Error, { key, elapsedMs, statusCode: 1 });
      return failResult(elapsedMs, error);
    }
  }

  async mdels(keys: string[], traceId?: string): Promise<WriteResult<number>> {
    const start = Date.now();
    try {
      const writer = this.pickWriter();
      const deleted = await writer.del(...keys);
      const elapsedMs = Date.now() - start;
      this.logger.info(this.className, "redis_mdels", { count: keys.length, elapsedMs, statusCode: 0, deleted });
      this.publishKeyspaceEvent("batch", "batch", traceId);
      return okResult(elapsedMs, deleted);
    } catch (error) {
      const elapsedMs = Date.now() - start;
      this.logger.error(this.className, "redis_mdels_failed", error as Error, { elapsedMs, statusCode: 1 });
      return failResult(elapsedMs, error);
    }
  }

  async disconnect() {
    await Promise.allSettled([
      ...(this.readClient ? [this.readClient.quit()] : []),
      ...this.writePool.map((client) => client.quit())
    ]);
    this.readClient = null;
    this.writePool = [];
  }
}

let singleton: RedisModule | null = null;

export const getRedisModule = () => {
  if (!singleton) {
    singleton = new RedisModule(configCenter.getConfig().redis);
  }
  return singleton;
};
