import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Send, Trash2, Wifi, WifiOff } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import { clearSession, createChatSocket, fetchSessionHistory, sendHello } from "./api";
import type { A2AHelloResponse, ChatMessage, ChatWsEvent, ChatWsSendPayload } from "./types";
import { Badge } from "./components/ui/badge";
import { Button } from "./components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./components/ui/card";
import { Input } from "./components/ui/input";
import { Label } from "./components/ui/label";
import { Textarea } from "./components/ui/textarea";

type Provider = string;
const providerOptions = ["qwen", "openai", "kimi"];
const makeMessageId = () => `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const makeSessionId = () => `session-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const getStoredSessionId = () => {
  const stored = window.localStorage.getItem("a2a-session-id");
  if (stored) {
    return stored;
  }
  const created = makeSessionId();
  window.localStorage.setItem("a2a-session-id", created);
  return created;
};

function App() {
  const [provider, setProvider] = useState<Provider>("qwen");
  const [input, setInput] = useState("");
  const [temperature, setTemperature] = useState("0.7");
  const [sessionId, setSessionId] = useState("");
  const [hello, setHello] = useState<A2AHelloResponse | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [connected, setConnected] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [metrics, setMetrics] = useState({
    totalTurns: 0,
    totalChars: 0
  });
  const socketRef = useRef<WebSocket | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);

  const connectSocket = () => {
    const socket = createChatSocket(
      (event) => {
        handleSocketEvent(event);
      },
      (ready) => {
        setConnected(ready);
      }
    );
    socketRef.current = socket;
  };

  const handleSocketEvent = (event: ChatWsEvent) => {
    if (event.type === "chat.start") {
      const aiMessage: ChatMessage = {
        id: makeMessageId(),
        role: "assistant",
        content: "",
        traceId: event.traceId,
        createdAt: Date.now(),
        status: "streaming"
      };
      setMessages((prev) => [...prev, aiMessage]);
      return;
    }
    if (event.type === "chat.delta") {
      setMessages((prev) =>
        prev.map((message) =>
          message.traceId === event.traceId
            ? {
                ...message,
                content: message.content + event.chunk
              }
            : message
        )
      );
      return;
    }
    if (event.type === "chat.done") {
      setSending(false);
      setMessages((prev) =>
        prev.map((message) =>
          message.traceId === event.traceId
            ? {
                ...message,
                content: event.message,
                status: "done"
              }
            : message
        )
      );
      setMetrics((prev) => ({
        totalTurns: prev.totalTurns + 1,
        totalChars: prev.totalChars + event.message.length
      }));
      return;
    }
    if (event.type === "chat.error") {
      setSending(false);
      setError(event.message);
      if (event.traceId) {
        setMessages((prev) =>
          prev.map((message) =>
            message.traceId === event.traceId
              ? {
                  ...message,
                  status: "error"
                }
              : message
          )
        );
      }
      return;
    }
    if (event.type === "session.cleared") {
      setMessages([]);
    }
  };

  useEffect(() => {
    const sid = getStoredSessionId();
    setSessionId(sid);
    connectSocket();
    void (async () => {
      try {
        const helloResponse = await sendHello({
          protocolVersion: "a2a.v0",
          traceId: `hello-${Date.now()}`,
          preferredProvider: provider
        });
        setHello(helloResponse);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "hello_failed");
      }
      try {
        const history = await fetchSessionHistory(sid);
        const loadedMessages = history.messages.map<ChatMessage>((message) => ({
          id: makeMessageId(),
          role: message.role,
          content: message.content,
          createdAt: Date.now(),
          status: "done"
        }));
        setMessages(loadedMessages);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "history_failed");
      } finally {
        setHistoryLoading(false);
      }
    })();

    return () => {
      socketRef.current?.close();
    };
  }, []);

  useEffect(() => {
    if (!viewportRef.current) {
      return;
    }
    viewportRef.current.scrollTop = viewportRef.current.scrollHeight;
  }, [messages]);

  const sendMessage = async () => {
    const content = input.trim();
    if (!content || !socketRef.current || socketRef.current.readyState !== WebSocket.OPEN || !sessionId) {
      return;
    }
    setSending(true);
    setError("");
    const userMessage: ChatMessage = {
      id: makeMessageId(),
      role: "user",
      content,
      createdAt: Date.now(),
      status: "done"
    };
    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    const payload: ChatWsSendPayload = {
      type: "chat.send",
      sessionId,
      provider,
      content,
      temperature: Number(temperature)
    };
    socketRef.current.send(JSON.stringify(payload));
  };

  const resetSession = async () => {
    try {
      await clearSession(sessionId);
      setMessages([]);
      setMetrics({
        totalTurns: 0,
        totalChars: 0
      });
      socketRef.current?.send(JSON.stringify({ type: "session.clear", sessionId }));
    } catch (clearError) {
      setError(clearError instanceof Error ? clearError.message : "clear_failed");
    }
  };

  const readyMessageCount = useMemo(() => messages.filter((message) => message.status !== "streaming").length, [messages]);

  return (
    <main className="min-h-[100dvh] bg-app-bg text-app-text-primary">
      <div className="mx-auto grid w-full max-w-7xl gap-4 p-4 md:min-h-[100dvh] md:grid-cols-12 md:p-6">
        <Card className="order-2 md:order-1 md:col-span-4 lg:col-span-3">
          <CardHeader>
            <CardTitle>Agent Chat Console</CardTitle>
            <CardDescription>多轮对话、流式响应、Markdown 代码渲染</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-2">
              <Badge variant={connected ? "secondary" : "outline"}>{connected ? "WebSocket 已连接" : "WebSocket 断开"}</Badge>
              {connected ? <Wifi className="h-4 w-4 text-app-success" aria-hidden="true" /> : <WifiOff className="h-4 w-4 text-app-danger" aria-hidden="true" />}
            </div>
            <div className="space-y-2">
              <Label htmlFor="provider">Provider</Label>
              <select
                id="provider"
                value={provider}
                onChange={(event) => setProvider(event.target.value as Provider)}
                className="flex h-10 w-full rounded-md border border-app-border bg-app-surface px-3 text-sm text-app-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-app-brand focus-visible:ring-offset-2"
              >
                {providerOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="temperature">Temperature</Label>
              <Input id="temperature" value={temperature} onChange={(event) => setTemperature(event.target.value)} aria-label="温度参数" />
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs text-app-text-secondary">
              <div className="rounded-md border border-app-border bg-app-surface p-2">Session: {sessionId || "-"}</div>
              <div className="rounded-md border border-app-border bg-app-surface p-2">消息数: {readyMessageCount}</div>
              <div className="rounded-md border border-app-border bg-app-surface p-2">轮次: {metrics.totalTurns}</div>
              <div className="rounded-md border border-app-border bg-app-surface p-2">字符: {metrics.totalChars}</div>
            </div>
            <Button className="w-full gap-2" onClick={resetSession} variant="outline">
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              清空会话
            </Button>
            {error && (
              <p role="alert" className="rounded-md border border-app-danger/30 bg-app-danger/5 px-3 py-2 text-sm text-app-danger">
                {error}
              </p>
            )}
          </CardContent>
        </Card>

        <div className="order-1 md:order-2 md:col-span-8 lg:col-span-9">
          <Card className="flex min-h-[70dvh] flex-col md:min-h-[calc(100dvh-3rem)]">
            <CardHeader>
              <CardTitle>智能体对话</CardTitle>
              <CardDescription>
                {hello ? `协议: ${hello.serverProtocolVersion} · streaming=${String(hello.capabilities.streaming)}` : "正在加载协议状态..."}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex min-h-0 flex-1 flex-col gap-3">
              <section
                ref={viewportRef}
                role="log"
                aria-live="polite"
                aria-relevant="additions text"
                aria-busy={sending}
                className="flex-1 min-h-0 space-y-3 overflow-y-auto rounded-md border border-app-border bg-app-surface p-3"
              >
                {historyLoading ? (
                  <p className="text-sm text-app-text-secondary">正在加载历史消息...</p>
                ) : messages.length === 0 ? (
                  <p className="text-sm text-app-text-secondary">开始输入你的问题，支持多轮上下文。</p>
                ) : (
                  messages.map((message) => (
                    <div
                      key={message.id}
                      className={`max-w-[92%] rounded-xl border px-3 py-2 text-sm transition-all duration-150 ease-standard ${message.role === "user" ? "ml-auto border-app-brand bg-app-brand text-white" : "border-app-border bg-app-surface text-app-text-primary"}`}
                    >
                      <div className="mb-1 flex items-center gap-2">
                        <Badge variant={message.role === "user" ? "default" : "secondary"}>{message.role}</Badge>
                        {message.status === "streaming" ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : null}
                      </div>
                      {message.role === "assistant" ? (
                        <div className="prose prose-sm max-w-none break-words prose-pre:overflow-x-auto prose-pre:rounded-md prose-pre:bg-slate-900 prose-pre:p-3 prose-pre:text-slate-100">
                          <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>
                            {message.content || "思考中..."}
                          </ReactMarkdown>
                        </div>
                      ) : (
                        <p className="whitespace-pre-wrap break-words">{message.content}</p>
                      )}
                    </div>
                  ))
                )}
              </section>
              <div className="flex flex-col gap-2 rounded-md border border-app-border bg-app-surface p-3">
                <Textarea
                  rows={3}
                  aria-label="消息输入框"
                  aria-describedby="composer-hint"
                  placeholder="输入消息，Enter 发送，Shift+Enter 换行"
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      void sendMessage();
                    }
                  }}
                  disabled={!connected || sending}
                />
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <p id="composer-hint" className="text-xs text-app-text-secondary">
                    Enter 发送，Shift+Enter 换行
                  </p>
                  <Button className="gap-2 sm:w-36" onClick={() => void sendMessage()} disabled={!connected || sending || !input.trim()}>
                    {sending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
                    {sending ? "发送中" : "发送"}
                  </Button>
                </div>
              </div>
              {!connected ? (
                <p role="alert" className="text-xs text-app-warning">
                  WebSocket 已断开，请刷新页面重连。
                </p>
              ) : (
                <p className="text-xs text-app-text-secondary">支持 Markdown、代码高亮、会话历史、流式增量渲染。</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}

export default App;
