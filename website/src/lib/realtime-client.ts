"use client";

import { useEffect } from "react";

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

const listeners = new Map<RealtimeEventType, Set<Listener>>([
  ["notification", new Set()],
  ["asset_request", new Set()],
  ["leave_request", new Set()],
]);

let eventSource: EventSource | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let subscriberCount = 0;

function dispatch(type: RealtimeEventType, raw: string) {
  let payload: RealtimePayload;
  try {
    payload = JSON.parse(raw) as RealtimePayload;
  } catch {
    payload = { type, action: "UPDATED", timestamp: new Date().toISOString() };
  }
  const set = listeners.get(type);
  if (!set) return;
  for (const fn of set) {
    try {
      fn(payload);
    } catch {
      // ignore subscriber errors
    }
  }
}

function connect() {
  if (typeof window === "undefined" || eventSource) return;

  const es = new EventSource("/api/realtime/stream");
  eventSource = es;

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
    es.close();
    if (eventSource === es) {
      eventSource = null;
    }
    if (subscriberCount > 0 && !reconnectTimer) {
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (subscriberCount > 0) connect();
      }, 3000);
    }
  };
}

function disconnectIfIdle() {
  if (subscriberCount > 0) return;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
}

export function subscribeWebsiteRealtime(
  type: RealtimeEventType,
  callback: Listener
): () => void {
  const set = listeners.get(type)!;
  set.add(callback);
  subscriberCount += 1;
  connect();

  return () => {
    set.delete(callback);
    subscriberCount = Math.max(0, subscriberCount - 1);
    disconnectIfIdle();
  };
}

export function useWebsiteRealtime(type: RealtimeEventType, callback: Listener) {
  useEffect(() => subscribeWebsiteRealtime(type, callback), [type, callback]);
}
