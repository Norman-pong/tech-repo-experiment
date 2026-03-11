const targetUrl = process.env.BENCH_WS_URL ?? "ws://localhost:3000/a2a/ws/chat";
const rounds = Number(process.env.BENCH_ROUNDS ?? "20");
const provider = process.env.BENCH_PROVIDER ?? "qwen";
const sessionId = `bench-${Date.now()}`;

const runRound = (index) =>
  new Promise((resolve, reject) => {
    const socket = new WebSocket(targetUrl);
    const start = Date.now();
    let traceId = "";

    socket.onopen = () => {
      socket.send(
        JSON.stringify({
          type: "chat.send",
          sessionId,
          provider,
          content: `benchmark round ${index + 1}`
        })
      );
    };

    socket.onerror = () => {
      reject(new Error("ws_error"));
    };

    socket.onmessage = (event) => {
      const payload = JSON.parse(event.data);
      if (payload.type === "chat.start") {
        traceId = payload.traceId;
      }
      if (payload.type === "chat.done" && payload.traceId === traceId) {
        const latency = Date.now() - start;
        socket.close();
        resolve(latency);
      }
      if (payload.type === "chat.error") {
        reject(new Error(payload.message ?? "chat_error"));
      }
    };
  });

const main = async () => {
  const latencies = [];
  for (let i = 0; i < rounds; i += 1) {
    const latency = await runRound(i);
    latencies.push(latency);
  }
  const total = latencies.reduce((sum, current) => sum + current, 0);
  const average = Number((total / latencies.length).toFixed(2));
  const p95 = latencies.sort((a, b) => a - b)[Math.floor(latencies.length * 0.95) - 1] ?? latencies[latencies.length - 1];
  process.stdout.write(
    JSON.stringify(
      {
        rounds,
        averageMs: average,
        p95Ms: p95,
        minMs: Math.min(...latencies),
        maxMs: Math.max(...latencies)
      },
      null,
      2
    ) + "\n"
  );
};

await main();
