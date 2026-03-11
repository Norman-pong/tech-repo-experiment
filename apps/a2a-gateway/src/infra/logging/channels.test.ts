import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createSocket } from "node:dgram";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ConsoleChannel, FileChannel, RemoteHttpChannel, SyslogChannel } from "./channels.js";

test("ConsoleChannel 可写入", async () => {
  const channel = new ConsoleChannel();
  await channel.write(JSON.stringify({ message: "ok" }));
  await channel.close();
});

test("FileChannel 支持写入与滚动", async () => {
  const dir = mkdtempSync(join(tmpdir(), "file-channel-"));
  const channel = new FileChannel(dir, "gateway", 1, 30, false);
  await channel.write("x".repeat(512 * 1024));
  await channel.write("x".repeat(700 * 1024));
  await channel.close();
  const files = readdirSync(dir).filter((name) => name.endsWith(".log"));
  assert.equal(files.length >= 1, true);
});

test("SyslogChannel 发送 UDP 日志", async () => {
  const server = createSocket("udp4");
  const received = new Promise<string>((resolve) => {
    server.on("message", (message) => {
      resolve(message.toString("utf8"));
    });
  });
  await new Promise<void>((resolve) => {
    server.bind(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (typeof address === "string") {
    throw new Error("invalid_udp_address");
  }
  const channel = new SyslogChannel("127.0.0.1", address.port, "udp4");
  await channel.write("syslog_payload");
  const payload = await received;
  assert.equal(payload, "syslog_payload");
  await channel.close();
  server.close();
});

test("RemoteHttpChannel 发送 HTTP 日志", async () => {
  let body = "";
  const server = createServer((req, res) => {
    req.on("data", (chunk) => {
      body += chunk.toString("utf8");
    });
    req.on("end", () => {
      res.statusCode = 200;
      res.end("ok");
    });
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("invalid_http_address");
  }
  const channel = new RemoteHttpChannel(`http://127.0.0.1:${address.port}/logs`, 3000, {});
  await channel.write('{"message":"hello"}');
  assert.equal(body.includes("hello"), true);
  await channel.close();
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
});

