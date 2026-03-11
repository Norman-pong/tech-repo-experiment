export type StructuredLogLevel = "TRACE" | "DEBUG" | "INFO" | "WARN" | "ERROR" | "FATAL";

export interface StructuredLogRecord {
  "@timestamp": string;
  level: StructuredLogLevel;
  traceId: string;
  spanId: string;
  className: string;
  message: string;
  stackTrace?: string;
  metadata?: Record<string, unknown>;
}

export interface LoggerChannel {
  write(payload: string): Promise<void>;
  close(): Promise<void>;
}

export interface LoggerMetricsSnapshot {
  logsPerSecond: number;
  droppedCount: number;
  p99LatencyMs: number;
}

