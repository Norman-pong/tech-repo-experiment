import type {
  A2AErrorResponse,
  A2AHelloRequest,
  A2AHelloResponse,
  A2ATaskRequest,
  A2ATaskResult,
  ChatWsEvent
} from "./types";

const baseURL = import.meta.env.VITE_A2A_BASE_URL ?? "http://localhost:3000";
const wsURL = import.meta.env.VITE_A2A_WS_URL ?? baseURL.replace("http", "ws");

const parseJSON = async <T>(response: Response): Promise<T> => {
  if (!response.ok) {
    const errorBody = (await response.json().catch(() => null)) as A2AErrorResponse | null;
    throw new Error(errorBody?.message ?? `request_failed:${response.status}`);
  }
  return (await response.json()) as T;
};

export const sendHello = async (payload: A2AHelloRequest) => {
  const response = await fetch(`${baseURL}/a2a/hello`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  return parseJSON<A2AHelloResponse>(response);
};

export const sendTask = async (payload: A2ATaskRequest) => {
  const response = await fetch(`${baseURL}/a2a/task`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  return parseJSON<A2ATaskResult>(response);
};

export const fetchSessionHistory = async (sessionId: string) => {
  const response = await fetch(`${baseURL}/a2a/session/${sessionId}`);
  return parseJSON<{ sessionId: string; messages: Array<{ role: "user" | "assistant"; content: string }> }>(response);
};

export const clearSession = async (sessionId: string) => {
  const response = await fetch(`${baseURL}/a2a/session/${sessionId}`, {
    method: "DELETE"
  });
  return parseJSON<{ sessionId: string; cleared: boolean }>(response);
};

export const createChatSocket = (onEvent: (event: ChatWsEvent) => void, onOpenState: (ready: boolean) => void) => {
  const socket = new WebSocket(`${wsURL}/a2a/ws/chat`);
  socket.onopen = () => onOpenState(true);
  socket.onclose = () => onOpenState(false);
  socket.onerror = () => onOpenState(false);
  socket.onmessage = (event) => {
    const parsed = JSON.parse(event.data) as ChatWsEvent;
    onEvent(parsed);
  };
  return socket;
};
