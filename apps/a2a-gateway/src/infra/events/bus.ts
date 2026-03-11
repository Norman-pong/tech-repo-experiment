import { EventEmitter } from "node:events";

export type KeyspaceAction = "create" | "update" | "delete" | "batch";

export interface KeyspaceChangedEvent {
  key: string;
  action: KeyspaceAction;
  traceId?: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

export interface InternalBusEvents {
  "keyspace.changed": KeyspaceChangedEvent;
  "redis.health.changed": { healthy: boolean; reason?: string; timestamp: string };
  "logger.metrics": { lps: number; dropped: number; p99LatencyMs: number; timestamp: string };
}

export class InternalMessageBus {
  private readonly emitter = new EventEmitter();

  publish<T extends keyof InternalBusEvents>(topic: T, payload: InternalBusEvents[T]) {
    this.emitter.emit(topic, payload);
  }

  subscribe<T extends keyof InternalBusEvents>(topic: T, listener: (payload: InternalBusEvents[T]) => void) {
    this.emitter.on(topic, listener);
    return () => {
      this.emitter.off(topic, listener);
    };
  }
}

export const internalBus = new InternalMessageBus();

