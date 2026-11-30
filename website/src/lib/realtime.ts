// Redis Pub/Sub-backed Realtime SSE Bus with company/department isolation.
// Works seamlessly across multi-replica Docker Swarm deployments and degrades to
// local in-memory delivery when REDIS_URL is not configured.
import { getRedis, getRedisSubscriber } from "@/lib/redis";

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

type Subscriber = {
  id: string;
  userId: string;
  role: string;
  companyId?: string | null;
  departmentId?: string | null;
  send: (payload: RealtimePayload) => void;
};

type BroadcastEnvelope = {
  userIds: string[];
  reviewerBroadcast: boolean;
  companyId?: string | null;
  departmentId?: string | null;
  payload: RealtimePayload;
};

const REALTIME_CHANNEL = "hrms:realtime:events";
const REVIEW_ROLES = new Set(["SUPER_ADMIN", "ADMIN", "HR", "MANAGER"]);

class RealtimeBus {
  private subscribers = new Map<string, Subscriber>();
  private subscribedToRedis = false;

  private ensureRedisSubscription(): void {
    if (this.subscribedToRedis) return;
    const sub = getRedisSubscriber();
    if (!sub) return;
    this.subscribedToRedis = true;

    sub.subscribe(REALTIME_CHANNEL).catch((err) => {
      console.warn("[realtime] Redis subscribe failed, using local delivery:", err?.message);
      this.subscribedToRedis = false;
    });

    sub.on("message", (channel, message) => {
      if (channel !== REALTIME_CHANNEL) return;
      try {
        const envelope = JSON.parse(message) as BroadcastEnvelope;
        this.deliverLocal(envelope);
      } catch {
        // ignore malformed message
      }
    });
  }

  private deliverLocal(envelope: BroadcastEnvelope): void {
    const targetUsers = new Set(envelope.userIds);

    for (const sub of this.subscribers.values()) {
      const matchesUser = targetUsers.has(sub.userId);

      // Reviewer broadcast is strictly company-scoped (SUPER_ADMIN sees all companies;
      // ADMIN/HR/MANAGER only receive events for their own company when companyId is specified).
      let matchesReviewer = false;
      if (envelope.reviewerBroadcast && REVIEW_ROLES.has(sub.role)) {
        if (sub.role === "SUPER_ADMIN") {
          matchesReviewer = true;
        } else if (envelope.companyId && sub.companyId === envelope.companyId) {
          matchesReviewer = true;
        }
      }

      if (!matchesUser && !matchesReviewer) continue;
      try {
        sub.send(envelope.payload);
      } catch {
        this.subscribers.delete(sub.id);
      }
    }
  }

  register(sub: Subscriber): () => void {
    this.ensureRedisSubscription();
    this.subscribers.set(sub.id, sub);
    return () => {
      this.subscribers.delete(sub.id);
    };
  }

  emit(options: {
    userIds?: Array<string | null | undefined>;
    reviewerBroadcast?: boolean;
    companyId?: string | null;
    departmentId?: string | null;
    payload: Omit<RealtimePayload, "timestamp">;
  }): void {
    const userIds = (options.userIds ?? []).filter(
      (id): id is string => typeof id === "string" && id.length > 0
    );

    const fullPayload: RealtimePayload = {
      ...options.payload,
      eventId:
        options.payload.eventId ??
        `${options.payload.type}:${options.payload.id ?? "na"}:${Date.now()}:${Math.random()
          .toString(36)
          .slice(2, 7)}`,
      timestamp: new Date().toISOString(),
    };

    const envelope: BroadcastEnvelope = {
      userIds,
      reviewerBroadcast: options.reviewerBroadcast === true,
      companyId: options.companyId ?? null,
      departmentId: options.departmentId ?? null,
      payload: fullPayload,
    };

    const pub = getRedis();
    if (pub && this.subscribedToRedis) {
      pub.publish(REALTIME_CHANNEL, JSON.stringify(envelope)).catch(() => {
        this.deliverLocal(envelope);
      });
    } else {
      this.deliverLocal(envelope);
    }
  }
}

const g = globalThis as unknown as { __hrmsRealtimeBus?: RealtimeBus };
export const realtimeBus = g.__hrmsRealtimeBus ?? (g.__hrmsRealtimeBus = new RealtimeBus());
