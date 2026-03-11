import { createGzip } from "node:zlib";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { createSocket, type Socket } from "node:dgram";
import type { LoggerChannel } from "./types.js";

export class ConsoleChannel implements LoggerChannel {
  async write(payload: string) {
    process.stdout.write(`${payload}\n`);
  }

  async close() {}
}

export class FileChannel implements LoggerChannel {
  private stream: ReturnType<typeof createWriteStream> | null = null;
  private currentDate = "";
  private currentSizeBytes = 0;

  constructor(
    private readonly directory: string,
    private readonly fileBaseName: string,
    private readonly maxFileSizeMB: number,
    private readonly retentionDays: number,
    private readonly compressArchive: boolean
  ) {
    if (!existsSync(directory)) {
      mkdirSync(directory, { recursive: true });
    }
  }

  private getFilePath(dateKey: string, index: number) {
    return join(this.directory, `${this.fileBaseName}-${dateKey}-${index}.log`);
  }

  private nowDateKey() {
    return new Date().toISOString().slice(0, 10);
  }

  private ensureStream() {
    const dateKey = this.nowDateKey();
    const maxBytes = this.maxFileSizeMB * 1024 * 1024;
    if (!this.stream || this.currentDate !== dateKey || this.currentSizeBytes >= maxBytes) {
      this.stream?.end();
      this.currentDate = dateKey;
      let index = 1;
      while (existsSync(this.getFilePath(dateKey, index))) {
        index += 1;
      }
      const filePath = this.getFilePath(dateKey, index);
      this.stream = createWriteStream(filePath, { flags: "a" });
      this.currentSizeBytes = existsSync(filePath) ? statSync(filePath).size : 0;
      this.cleanup();
    }
  }

  private cleanup() {
    const files = readdirSync(this.directory)
      .filter((name) => name.startsWith(`${this.fileBaseName}-`) && (name.endsWith(".log") || name.endsWith(".gz")))
      .map((name) => join(this.directory, name));
    const cutoff = Date.now() - this.retentionDays * 24 * 60 * 60 * 1000;
    for (const filePath of files) {
      const stats = statSync(filePath);
      if (stats.mtimeMs < cutoff) {
        unlinkSync(filePath);
        continue;
      }
      if (this.compressArchive && filePath.endsWith(".log")) {
        const sameDay = filePath.includes(this.nowDateKey());
        const alreadyCompressed = existsSync(`${filePath}.gz`);
        if (!sameDay && !alreadyCompressed) {
          const gzipPath = `${filePath}.gz`;
          const source = createWriteStream(gzipPath);
          const gzip = createGzip();
          const input = createReadStream(filePath);
          input.pipe(gzip).pipe(source);
          source.on("finish", () => {
            unlinkSync(filePath);
          });
        }
      }
    }
  }

  async write(payload: string) {
    this.ensureStream();
    const bytes = Buffer.byteLength(`${payload}\n`);
    this.currentSizeBytes += bytes;
    await new Promise<void>((resolve, reject) => {
      this.stream?.write(`${payload}\n`, (error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
  }

  async close() {
    this.stream?.end();
    this.stream = null;
  }
}

export class SyslogChannel implements LoggerChannel {
  private readonly socket: Socket;

  constructor(
    private readonly host: string,
    private readonly port: number,
    protocol: "udp4" | "udp6"
  ) {
    this.socket = createSocket(protocol);
  }

  async write(payload: string) {
    await new Promise<void>((resolve, reject) => {
      this.socket.send(Buffer.from(payload), this.port, this.host, (error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
  }

  async close() {
    this.socket.close();
  }
}

export class RemoteHttpChannel implements LoggerChannel {
  constructor(
    private readonly endpoint: string,
    private readonly timeoutMs: number,
    private readonly headers: Record<string, string>
  ) {}

  async write(payload: string) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await fetch(this.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...this.headers
        },
        body: payload,
        signal: controller.signal
      });
      if (!response.ok) {
        throw new Error(`remote_http_status_${response.status}`);
      }
    } finally {
      clearTimeout(timeout);
    }
  }

  async close() {}
}
