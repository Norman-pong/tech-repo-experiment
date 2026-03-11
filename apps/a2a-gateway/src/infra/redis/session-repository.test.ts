import test from "node:test";
import assert from "node:assert/strict";
import type { RedisModule } from "./redis-module.js";
import { RedisSessionRepository } from "./session-repository.js";

class FakeRedis {
  private readonly data = new Map<string, string>();

  async get(key: string) {
    return this.data.get(key) ?? null;
  }

  async set(key: string, value: string) {
    this.data.set(key, value);
    return {
      statusCode: 0,
      success: true,
      elapsedMs: 1
    };
  }

  async del(key: string) {
    const deleted = this.data.delete(key) ? 1 : 0;
    return {
      statusCode: 0,
      success: true,
      elapsedMs: 1,
      data: deleted
    };
  }
}

test("RedisSessionRepository 数据一致性场景", async () => {
  const fake = new FakeRedis();
  const repository = new RedisSessionRepository(3600, fake as unknown as RedisModule);
  const sessionId = "s-consistency";
  const base = await repository.get(sessionId);
  assert.equal(base.messages.length, 0);
  base.messages.push({ role: "user", content: "hello" });
  await repository.save(base, "trace-1");
  const loaded = await repository.get(sessionId);
  assert.equal(loaded.messages.length, 1);
  assert.equal(loaded.messages[0].content, "hello");
  await repository.clear(sessionId, "trace-2");
  const cleared = await repository.get(sessionId);
  assert.equal(cleared.messages.length, 0);
});

