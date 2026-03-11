import type { CanonicalMessage } from "@a2a/shared";
import { getRedisModule, type RedisModule } from "./redis-module.js";

interface PersistedSession {
  sessionId: string;
  messages: CanonicalMessage[];
  updatedAt: number;
}

const buildSessionKey = (sessionId: string) => `session:${sessionId}`;

export class RedisSessionRepository {
  constructor(
    private readonly ttlSeconds: number = 60 * 60 * 24,
    private readonly redis: RedisModule = getRedisModule()
  ) {}

  async get(sessionId: string): Promise<PersistedSession> {
    const key = buildSessionKey(sessionId);
    const raw = await this.redis.get(key);
    if (!raw) {
      return {
        sessionId,
        messages: [],
        updatedAt: Date.now()
      };
    }
    const parsed = JSON.parse(raw) as PersistedSession;
    return {
      ...parsed,
      updatedAt: Date.now()
    };
  }

  async save(session: PersistedSession, traceId?: string) {
    const key = buildSessionKey(session.sessionId);
    const value = JSON.stringify({
      ...session,
      updatedAt: Date.now()
    });
    return this.redis.set(key, value, this.ttlSeconds, traceId);
  }

  async clear(sessionId: string, traceId?: string) {
    return this.redis.del(buildSessionKey(sessionId), traceId);
  }
}

let singleton: RedisSessionRepository | null = null;

export const getSessionRepository = () => {
  if (!singleton) {
    singleton = new RedisSessionRepository();
  }
  return singleton;
};
