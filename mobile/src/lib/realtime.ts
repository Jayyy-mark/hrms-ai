import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { useAuthStore } from "@/store/auth-store";
import { useSettingsStore } from "@/store/settings-store";

export type RealtimeEventType = "notification" | "asset_request" | "leave_request";
export type NotificationCategory = "ASSET_REQUEST" | "LEAVE_REQUEST" | "ANNOUNCEMENT" | "SYSTEM";

export type RealtimePayload = {
  type: RealtimeEventType;
  action: string;
  eventId?: string;
  id?: string;
  title?: string;
  body?: string;
  link?: string;
  category?: NotificationCategory;
  notificationType?: string;
  silent?: boolean;
  timestamp: string;
};

type Listener = (payload: RealtimePayload) => void;
type StatusListener = (connected: boolean) => void;

const listeners = new Map<RealtimeEventType, Set<Listener>>([
  ["notification", new Set()],
  ["asset_request", new Set()],
  ["leave_request", new Set()],
]);

const statusListeners = new Set<StatusListener>();

let isConnected = false;
let isRunning = false;
let retryDelayMs = 1500;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let activeXhr: XMLHttpRequest | null = null;
let activeEventSource: EventSource | null = null;

function setConnected(next: boolean) {
  if (isConnected === next) return;
  isConnected = next;
  for (const fn of statusListeners) {
    try {
      fn(next);
    } catch {
      // ignore
    }
  }
}

function dispatch(type: RealtimeEventType, rawData: string) {
  let payload: RealtimePayload;
  try {
    payload = JSON.parse(rawData) as RealtimePayload;
  } catch {
    payload = { type, action: "UPDATED", timestamp: new Date().toISOString() };
  }
  const set = listeners.get(type);
  if (!set) return;
  for (const fn of set) {
    try {
      fn(payload);
    } catch {
      // ignore listener errors
    }
  }
}

function processSseBlock(block: string) {
  let eventName = "message";
  const dataLines: string[] = [];

  for (const line of block.split("\n")) {
    if (!line || line.startsWith(":")) continue;
    if (line.startsWith("event:")) {
      eventName = line.slice(6).trim();
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trimStart());
    }
  }

  if (eventName === "connected") {
    retryDelayMs = 1500;
    setConnected(true);
    return;
  }

  if (
    eventName === "notification" ||
    eventName === "asset_request" ||
    eventName === "leave_request"
  ) {
    dispatch(eventName, dataLines.join("\n"));
  }
}

function cleanupTransport() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (activeXhr) {
    try {
      activeXhr.abort();
    } catch {
      // ignore
    }
    activeXhr = null;
  }
  if (activeEventSource) {
    try {
      activeEventSource.close();
    } catch {
      // ignore
    }
    activeEventSource = null;
  }
  setConnected(false);
}

function scheduleReconnect() {
  if (!isRunning || reconnectTimer) return;
  const delay = retryDelayMs;
  retryDelayMs = Math.min(8000, Math.round(retryDelayMs * 1.6));
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (isRunning) connectNow();
  }, delay);
}

function connectNow() {
  cleanupTransport();
  if (!isRunning) return;

  const token = useAuthStore.getState().token;
  const baseUrl = useSettingsStore.getState().serverUrl;
  if (!token || !baseUrl) return;

  if (Platform.OS === "web" && typeof EventSource !== "undefined") {
    const streamUrl = `${baseUrl}/api/realtime/stream?token=${encodeURIComponent(token)}`;
    const es = new EventSource(streamUrl);
    activeEventSource = es;

    es.addEventListener("connected", () => {
      retryDelayMs = 1500;
      setConnected(true);
    });
    es.addEventListener("notification", (ev) => {
      dispatch("notification", (ev as MessageEvent<string>).data);
    });
    es.addEventListener("asset_request", (ev) => {
      dispatch("asset_request", (ev as MessageEvent<string>).data);
    });
    es.addEventListener("leave_request", (ev) => {
      dispatch("leave_request", (ev as MessageEvent<string>).data);
    });
    es.onerror = () => {
      if (activeEventSource === es) {
        es.close();
        activeEventSource = null;
        setConnected(false);
        scheduleReconnect();
      }
    };
    return;
  }

  // React Native Android / iOS streaming SSE via XMLHttpRequest
  const xhr = new XMLHttpRequest();
  activeXhr = xhr;
  let processedLength = 0;
  let buffer = "";

  xhr.open("GET", `${baseUrl}/api/realtime/stream`, true);
  xhr.setRequestHeader("Authorization", `Bearer ${token}`);
  xhr.setRequestHeader("Accept", "text/event-stream");
  xhr.setRequestHeader("Cache-Control", "no-cache");

  const consumeChunk = () => {
    if (activeXhr !== xhr) return;
    const text = xhr.responseText || "";
    if (text.length <= processedLength) return;

    const delta = text.slice(processedLength).replace(/\r\n/g, "\n");
    processedLength = text.length;
    buffer += delta;

    let sepIndex = buffer.indexOf("\n\n");
    while (sepIndex !== -1) {
      const block = buffer.slice(0, sepIndex);
      buffer = buffer.slice(sepIndex + 2);
      if (block.trim().length > 0) {
        processSseBlock(block);
      }
      sepIndex = buffer.indexOf("\n\n");
    }

    // Recycle stream cleanly if buffered responseText exceeds 512KB
    if (processedLength > 512 * 1024) {
      cleanupTransport();
      retryDelayMs = 100;
      scheduleReconnect();
    }
  };

  xhr.onprogress = consumeChunk;
  xhr.onreadystatechange = () => {
    if (activeXhr !== xhr) return;
    if (xhr.readyState === 3) {
      consumeChunk();
    } else if (xhr.readyState === 4) {
      consumeChunk();
      if (activeXhr === xhr) {
        activeXhr = null;
        setConnected(false);
        scheduleReconnect();
      }
    }
  };

  xhr.onerror = () => {
    if (activeXhr === xhr) {
      activeXhr = null;
      setConnected(false);
      scheduleReconnect();
    }
  };

  xhr.send();
}

export function startMobileRealtime() {
  isRunning = true;
  retryDelayMs = 1500;
  connectNow();
}

export function stopMobileRealtime() {
  isRunning = false;
  cleanupTransport();
}

export function ensureMobileRealtimeConnected() {
  if (!isRunning) return;
  if (!isConnected && !activeXhr && !activeEventSource) {
    retryDelayMs = 1500;
    connectNow();
  }
}

export function subscribeMobileRealtime(
  type: RealtimeEventType,
  callback: Listener
): () => void {
  const set = listeners.get(type)!;
  set.add(callback);
  return () => {
    set.delete(callback);
  };
}

export function useMobileRealtime(type: RealtimeEventType, callback: Listener) {
  useEffect(() => subscribeMobileRealtime(type, callback), [type, callback]);
}

export function useRealtimeStatus(): boolean {
  const [connected, setLocalConnected] = useState(isConnected);
  useEffect(() => {
    setLocalConnected(isConnected);
    statusListeners.add(setLocalConnected);
    return () => {
      statusListeners.delete(setLocalConnected);
    };
  }, []);
  return connected;
}
