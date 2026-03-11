import { existsSync, readFileSync, watch } from "node:fs";
import { resolve } from "node:path";
import YAML from "yaml";

export type RedisTopologyMode = "standalone" | "cluster" | "sentinel";
export type RedisPersistenceMode = "rdb" | "aof" | "mixed";
export type LogLevel = "TRACE" | "DEBUG" | "INFO" | "WARN" | "ERROR" | "FATAL";

export interface RedisModuleConfig {
  mode: RedisTopologyMode;
  timeoutMs: number;
  host: string;
  port: number;
  password?: string;
  db: number;
  keyPrefix: string;
  poolSize: number;
  clusterNodes: Array<{ host: string; port: number }>;
  sentinel: {
    name: string;
    sentinels: Array<{ host: string; port: number }>;
  };
  persistence: {
    mode: RedisPersistenceMode;
    rdb: {
      save: string;
      dir: string;
      dbFileName: string;
      intervalMinutes: number;
    };
    aof: {
      appendOnly: boolean;
      appendFsSync: "always" | "everysec" | "no";
      dir: string;
      fileName: string;
    };
  };
}

export interface LoggingModuleConfig {
  level: LogLevel;
  queueLimit: number;
  flushIntervalMs: number;
  channels: {
    console: { enabled: boolean };
    file: {
      enabled: boolean;
      directory: string;
      fileBaseName: string;
      maxFileSizeMB: number;
      retentionDays: number;
      compressArchive: boolean;
    };
    syslog: {
      enabled: boolean;
      host: string;
      port: number;
      protocol: "udp4" | "udp6";
    };
    remoteHttp: {
      enabled: boolean;
      endpoint: string;
      timeoutMs: number;
      headers: Record<string, string>;
    };
  };
  redact: {
    enabled: boolean;
    customPatterns: string[];
  };
}

export interface AppInfraConfig {
  redis: RedisModuleConfig;
  logging: LoggingModuleConfig;
}

const defaultConfig = (): AppInfraConfig => ({
  redis: {
    mode: "standalone",
    timeoutMs: 3000,
    host: "127.0.0.1",
    port: 6379,
    db: 0,
    keyPrefix: "a2a:",
    poolSize: 4,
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
  },
  logging: {
    level: "INFO",
    queueLimit: 100_000,
    flushIntervalMs: 10,
    channels: {
      console: { enabled: true },
      file: {
        enabled: true,
        directory: "./logs",
        fileBaseName: "a2a-gateway",
        maxFileSizeMB: 100,
        retentionDays: 30,
        compressArchive: true
      },
      syslog: {
        enabled: false,
        host: "127.0.0.1",
        port: 514,
        protocol: "udp4"
      },
      remoteHttp: {
        enabled: false,
        endpoint: "http://127.0.0.1:8088/logs",
        timeoutMs: 3000,
        headers: {}
      }
    },
    redact: {
      enabled: true,
      customPatterns: []
    }
  }
});

const envBool = (value: string | undefined, fallback: boolean) => {
  if (value === undefined) {
    return fallback;
  }
  return value === "true";
};

const envNum = (value: string | undefined, fallback: number) => {
  if (!value) {
    return fallback;
  }
  const parsed = Number(value);
  return Number.isNaN(parsed) ? fallback : parsed;
};

const mergeConfig = (base: AppInfraConfig, override?: Partial<AppInfraConfig>): AppInfraConfig => {
  if (!override) {
    return base;
  }
  return {
    redis: {
      ...base.redis,
      ...override.redis,
      sentinel: {
        ...base.redis.sentinel,
        ...override.redis?.sentinel
      },
      persistence: {
        ...base.redis.persistence,
        ...override.redis?.persistence,
        rdb: {
          ...base.redis.persistence.rdb,
          ...override.redis?.persistence?.rdb
        },
        aof: {
          ...base.redis.persistence.aof,
          ...override.redis?.persistence?.aof
        }
      }
    },
    logging: {
      ...base.logging,
      ...override.logging,
      channels: {
        ...base.logging.channels,
        ...override.logging?.channels,
        console: {
          ...base.logging.channels.console,
          ...override.logging?.channels?.console
        },
        file: {
          ...base.logging.channels.file,
          ...override.logging?.channels?.file
        },
        syslog: {
          ...base.logging.channels.syslog,
          ...override.logging?.channels?.syslog
        },
        remoteHttp: {
          ...base.logging.channels.remoteHttp,
          ...override.logging?.channels?.remoteHttp
        }
      },
      redact: {
        ...base.logging.redact,
        ...override.logging?.redact
      }
    }
  };
};

const parseYamlConfig = (configFilePath: string) => {
  if (!existsSync(configFilePath)) {
    return undefined;
  }
  const raw = readFileSync(configFilePath, "utf8");
  if (!raw.trim()) {
    return undefined;
  }
  return YAML.parse(raw) as Partial<AppInfraConfig>;
};

const parseEnvConfig = (): Partial<AppInfraConfig> => {
  const clusterNodes = (process.env.REDIS_CLUSTER_NODES ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const [host, port] = item.split(":");
      return { host, port: Number(port) };
    });
  const sentinels = (process.env.REDIS_SENTINELS ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const [host, port] = item.split(":");
      return { host, port: Number(port) };
    });

  return {
    redis: {
      mode: (process.env.REDIS_MODE as RedisTopologyMode | undefined) ?? "standalone",
      timeoutMs: envNum(process.env.REDIS_TIMEOUT_MS, 3000),
      host: process.env.REDIS_HOST ?? "127.0.0.1",
      port: envNum(process.env.REDIS_PORT, 6379),
      password: process.env.REDIS_PASSWORD,
      db: envNum(process.env.REDIS_DB, 0),
      keyPrefix: process.env.REDIS_KEY_PREFIX ?? "a2a:",
      poolSize: envNum(process.env.REDIS_POOL_SIZE, 4),
      clusterNodes,
      sentinel: {
        name: process.env.REDIS_SENTINEL_NAME ?? "mymaster",
        sentinels
      },
      persistence: {
        mode: (process.env.REDIS_PERSISTENCE_MODE as RedisPersistenceMode | undefined) ?? "mixed",
        rdb: {
          save: process.env.REDIS_RDB_SAVE ?? "900 1",
          dir: process.env.REDIS_RDB_DIR ?? "./.redis-data",
          dbFileName: process.env.REDIS_RDB_FILE ?? "dump.rdb",
          intervalMinutes: envNum(process.env.REDIS_RDB_INTERVAL_MINUTES, 15)
        },
        aof: {
          appendOnly: envBool(process.env.REDIS_AOF_ENABLED, true),
          appendFsSync: (process.env.REDIS_AOF_APPEND_FSYNC as "always" | "everysec" | "no" | undefined) ?? "everysec",
          dir: process.env.REDIS_AOF_DIR ?? "./.redis-data",
          fileName: process.env.REDIS_AOF_FILE ?? "appendonly.aof"
        }
      }
    },
    logging: {
      level: (process.env.LOG_LEVEL as LogLevel | undefined) ?? "INFO",
      queueLimit: envNum(process.env.LOG_QUEUE_LIMIT, 100_000),
      flushIntervalMs: envNum(process.env.LOG_FLUSH_INTERVAL_MS, 10),
      channels: {
        console: {
          enabled: envBool(process.env.LOG_CONSOLE_ENABLED, true)
        },
        file: {
          enabled: envBool(process.env.LOG_FILE_ENABLED, true),
          directory: process.env.LOG_FILE_DIR ?? "./logs",
          fileBaseName: process.env.LOG_FILE_BASE ?? "a2a-gateway",
          maxFileSizeMB: envNum(process.env.LOG_FILE_MAX_MB, 100),
          retentionDays: envNum(process.env.LOG_FILE_RETENTION_DAYS, 30),
          compressArchive: envBool(process.env.LOG_FILE_COMPRESS, true)
        },
        syslog: {
          enabled: envBool(process.env.LOG_SYSLOG_ENABLED, false),
          host: process.env.LOG_SYSLOG_HOST ?? "127.0.0.1",
          port: envNum(process.env.LOG_SYSLOG_PORT, 514),
          protocol: (process.env.LOG_SYSLOG_PROTOCOL as "udp4" | "udp6" | undefined) ?? "udp4"
        },
        remoteHttp: {
          enabled: envBool(process.env.LOG_REMOTE_HTTP_ENABLED, false),
          endpoint: process.env.LOG_REMOTE_HTTP_ENDPOINT ?? "http://127.0.0.1:8088/logs",
          timeoutMs: envNum(process.env.LOG_REMOTE_HTTP_TIMEOUT_MS, 3000),
          headers: process.env.LOG_REMOTE_HTTP_HEADERS ? (JSON.parse(process.env.LOG_REMOTE_HTTP_HEADERS) as Record<string, string>) : {}
        }
      },
      redact: {
        enabled: envBool(process.env.LOG_REDACT_ENABLED, true),
        customPatterns: (process.env.LOG_REDACT_PATTERNS ?? "")
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
      }
    }
  };
};

export class ConfigCenter {
  private config: AppInfraConfig;
  private readonly listeners = new Set<(config: AppInfraConfig) => void>();
  private readonly configFilePath: string;
  private readonly stopWatch?: () => void;

  constructor(configFilePath?: string) {
    this.configFilePath = resolve(configFilePath ?? process.env.APP_INFRA_CONFIG_PATH ?? "./config/infra.yaml");
    this.config = this.load();
    if (existsSync(this.configFilePath)) {
      const watcher = watch(this.configFilePath, () => {
        this.reload();
      });
      this.stopWatch = () => watcher.close();
    }
  }

  load() {
    const defaults = defaultConfig();
    const fromYaml = parseYamlConfig(this.configFilePath);
    const fromEnv = parseEnvConfig();
    return mergeConfig(mergeConfig(defaults, fromYaml), fromEnv);
  }

  reload() {
    this.config = this.load();
    for (const listener of this.listeners) {
      listener(this.config);
    }
  }

  getConfig() {
    return this.config;
  }

  onChange(listener: (config: AppInfraConfig) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  close() {
    this.stopWatch?.();
  }
}

export const configCenter = new ConfigCenter();
