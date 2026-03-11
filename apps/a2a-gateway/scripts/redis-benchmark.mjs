import Redis from "ioredis";
import { cpus } from "node:os";

const host = process.env.REDIS_HOST ?? "127.0.0.1";
const port = Number(process.env.REDIS_PORT ?? "6379");
const total = Number(process.env.REDIS_BENCH_TOTAL ?? "10000");
const concurrency = Number(process.env.REDIS_BENCH_CONCURRENCY ?? "100");
const useMock = process.env.REDIS_BENCH_USE_MOCK === "true";
const client = useMock
  ? new (await import("ioredis-mock")).default()
  : new Redis({
      host,
      port,
      connectTimeout: 3000
    });

const startHr = process.hrtime.bigint();
const startCpu = process.cpuUsage();
let cursor = 0;

const runWorker = async () => {
  while (cursor < total) {
    const current = cursor;
    cursor += 1;
    const key = `bench:${current}`;
    await client.set(key, `value-${current}`);
    await client.get(key);
  }
};

await Promise.all(Array.from({ length: concurrency }, () => runWorker()));
const elapsedNs = Number(process.hrtime.bigint() - startHr);
const elapsedSec = elapsedNs / 1_000_000_000;
const cpu = process.cpuUsage(startCpu);
const coreCount = Math.max(1, cpus().length);
const cpuPercent = Number((((cpu.user + cpu.system) / 1000) / (elapsedSec * 1000) * 100 / coreCount).toFixed(2));
const opsPerSec = Number((total / elapsedSec).toFixed(2));

await client.quit();
process.stdout.write(
  JSON.stringify(
    {
      totalOps: total,
      elapsedSec: Number(elapsedSec.toFixed(3)),
      opsPerSec,
      cpuPercent,
      mode: useMock ? "mock" : "real"
    },
    null,
    2
  ) + "\n"
);
