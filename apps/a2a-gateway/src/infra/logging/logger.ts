import { randomUUID } from "node:crypto";
import { context, trace } from "@opentelemetry/api";
import { internalBus } from "../events/bus.js";
import { configCenter, type AppInfraConfig, type LogLevel } from "../config/config-center.js";
import { ConsoleChannel, FileChannel, RemoteHttpChannel, SyslogChannel } from "./channels.js";
import { LogRedactor } from "./redactor.js";
import type { LoggerChannel, LoggerMetricsSnapshot, StructuredLogRecord } from "./types.js";

const levelScore: Record<LogLevel, number> = {
  TRACE: 10,
  DEBUG: 20,
  INFO: 30,
  WARN: 40,
  ERROR: 50,
  FATAL: 60
};

const getTrace = () => {
  const span = trace.getSpan(context.active());
  const spanContext = span?.spanContext();
  return {
    traceId: spanContext?.traceId ?? randomUUID().replace(/-/g, ""),
    spanId: spanContext?.spanId ?? randomUUID().replace(/-/g, "").slice(0, 16)
  };
};

interface LoggerOptions {
  channels?: LoggerChannel[];
  subscribeConfig?: boolean;
}

export class StructuredLogger {
  private channels: LoggerChannel[] = [];
  private queue: Array<{ payload: string; start: number }> = [];
  private flushTimer: NodeJS.Timeout | null = null;
  private metricsTimer: NodeJS.Timeout | null = null;
  private droppedCount = 0;
  private latencies: number[] = [];
  private perSecondCount = 0;
  private lps = 0;
  private currentLevel: LogLevel;
  private queueLimit: number;
  private flushIntervalMs: number;
  private redactor: LogRedactor;

  constructor(
    private config: AppInfraConfig,
    private readonly options: LoggerOptions = {}
  ) {
    this.currentLevel = config.logging.level;
    this.queueLimit = config.logging.queueLimit;
    this.flushIntervalMs = config.logging.flushIntervalMs;
    this.redactor = new LogRedactor(config.logging.redact.enabled, config.logging.redact.customPatterns);
    this.channels = options.channels ?? this.buildChannels(config);
    this.startWorkers();
    if (options.subscribeConfig !== false) {
      configCenter.onChange((next) => {
        this.reconfigure(next);
      });
    }
  }

  private buildChannels(config: AppInfraConfig) {
    const output: LoggerChannel[] = [];
    if (config.logging.channels.console.enabled) {
      output.push(new ConsoleChannel());
    }
    if (config.logging.channels.file.enabled) {
      output.push(
        new FileChannel(
          config.logging.channels.file.directory,
          config.logging.channels.file.fileBaseName,
          config.logging.channels.file.maxFileSizeMB,
          config.logging.channels.file.retentionDays,
          config.logging.channels.file.compressArchive
        )
      );
    }
    if (config.logging.channels.syslog.enabled) {
      output.push(
        new SyslogChannel(
          config.logging.channels.syslog.host,
          config.logging.channels.syslog.port,
          config.logging.channels.syslog.protocol
        )
      );
    }
    if (config.logging.channels.remoteHttp.enabled) {
      output.push(
        new RemoteHttpChannel(
          config.logging.channels.remoteHttp.endpoint,
          config.logging.channels.remoteHttp.timeoutMs,
          config.logging.channels.remoteHttp.headers
        )
      );
    }
    return output;
  }

  private reconfigure(next: AppInfraConfig) {
    this.config = next;
    this.currentLevel = next.logging.level;
    this.queueLimit = next.logging.queueLimit;
    this.flushIntervalMs = next.logging.flushIntervalMs;
    this.redactor.update(next.logging.redact.enabled, next.logging.redact.customPatterns);
    for (const channel of this.channels) {
      void channel.close();
    }
    this.channels = this.options.channels ?? this.buildChannels(next);
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.metricsTimer) {
      clearInterval(this.metricsTimer);
      this.metricsTimer = null;
    }
    this.startWorkers();
  }

  private startWorkers() {
    this.flushTimer = setInterval(() => {
      void this.flush();
    }, this.flushIntervalMs);
    this.metricsTimer = setInterval(() => {
      this.lps = this.perSecondCount;
      this.perSecondCount = 0;
      internalBus.publish("logger.metrics", {
        lps: this.lps,
        dropped: this.droppedCount,
        p99LatencyMs: this.p99Latency(),
        timestamp: new Date().toISOString()
      });
    }, 1000);
  }

  private p99Latency() {
    if (this.latencies.length === 0) {
      return 0;
    }
    const sorted = [...this.latencies].sort((a, b) => a - b);
    const index = Math.max(0, Math.floor(sorted.length * 0.99) - 1);
    return Number(sorted[index].toFixed(2));
  }

  metrics(): LoggerMetricsSnapshot {
    return {
      logsPerSecond: this.lps,
      droppedCount: this.droppedCount,
      p99LatencyMs: this.p99Latency()
    };
  }

  private allowed(level: LogLevel) {
    return levelScore[level] >= levelScore[this.currentLevel];
  }

  private enqueue(record: StructuredLogRecord) {
    if (this.queue.length >= this.queueLimit) {
      this.droppedCount += 1;
      return;
    }
    const payload = this.redactor.redact(JSON.stringify(record));
    this.queue.push({ payload, start: Date.now() });
    this.perSecondCount += 1;
  }

  private async flush() {
    if (this.queue.length === 0 || this.channels.length === 0) {
      return;
    }
    const batch = this.queue.splice(0, Math.min(200, this.queue.length));
    for (const entry of batch) {
      const start = Date.now();
      try {
        await Promise.all(this.channels.map((channel) => channel.write(entry.payload)));
      } catch {
        this.droppedCount += 1;
      } finally {
        const latency = Date.now() - start;
        this.latencies.push(latency);
        if (this.latencies.length > 20_000) {
          this.latencies = this.latencies.slice(-5_000);
        }
      }
    }
  }

  log(level: LogLevel, className: string, message: string, metadata?: Record<string, unknown>, stackTrace?: string) {
    if (!this.allowed(level)) {
      return;
    }
    const ids = getTrace();
    this.enqueue({
      "@timestamp": new Date().toISOString(),
      level,
      traceId: ids.traceId,
      spanId: ids.spanId,
      className,
      message,
      stackTrace,
      metadata
    });
  }

  trace(className: string, message: string, metadata?: Record<string, unknown>) {
    this.log("TRACE", className, message, metadata);
  }

  debug(className: string, message: string, metadata?: Record<string, unknown>) {
    this.log("DEBUG", className, message, metadata);
  }

  info(className: string, message: string, metadata?: Record<string, unknown>) {
    this.log("INFO", className, message, metadata);
  }

  warn(className: string, message: string, metadata?: Record<string, unknown>) {
    this.log("WARN", className, message, metadata);
  }

  error(className: string, message: string, error?: Error, metadata?: Record<string, unknown>) {
    this.log("ERROR", className, message, metadata, error?.stack);
  }

  fatal(className: string, message: string, error?: Error, metadata?: Record<string, unknown>) {
    this.log("FATAL", className, message, metadata, error?.stack);
  }

  async close() {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.metricsTimer) {
      clearInterval(this.metricsTimer);
      this.metricsTimer = null;
    }
    await this.flush();
    for (const channel of this.channels) {
      await channel.close();
    }
  }
}

let singleton: StructuredLogger | null = null;

export const getStructuredLogger = () => {
  if (!singleton) {
    singleton = new StructuredLogger(configCenter.getConfig());
  }
  return singleton;
};
