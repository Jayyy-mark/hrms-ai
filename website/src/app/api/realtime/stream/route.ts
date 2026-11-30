import { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { verifySessionToken } from "@/lib/jwt";
import { isTokenIdRevoked } from "@/lib/redis";
import { db } from "@/lib/db";
import { realtimeBus, type RealtimePayload } from "@/lib/realtime";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function resolveStreamUser(req: NextRequest) {
  const session = await getSession();
  let userId = session?.userId;

  if (!userId) {
    // Fallback query token for browser EventSource with explicit JWT
    const queryToken = req.nextUrl.searchParams.get("token");
    if (!queryToken) return null;
    const decoded = await verifySessionToken(queryToken);
    if (!decoded || (await isTokenIdRevoked(decoded.jti))) return null;
    userId = decoded.userId;
  }

  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      employeeId: true,
      employee: {
        select: {
          departmentId: true,
          department: { select: { companyId: true } },
        },
      },
    },
  });
  if (!user || !user.isActive) return null;

  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    employeeId: user.employeeId ?? undefined,
    companyId: user.employee?.department?.companyId ?? null,
    departmentId: user.employee?.departmentId ?? null,
  };
}

export async function GET(req: NextRequest) {
  const session = await resolveStreamUser(req);
  if (!session) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const encoder = new TextEncoder();
  const subId = `${session.userId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;

  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;

      const safeEnqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
          cleanup?.();
        }
      };

      const sendEvent = (payload: RealtimePayload) => {
        safeEnqueue(`event: ${payload.type}\ndata: ${JSON.stringify(payload)}\n\n`);
      };

      const unsubscribe = realtimeBus.register({
        id: subId,
        userId: session.userId,
        role: session.role,
        companyId: session.companyId,
        departmentId: session.departmentId,
        send: sendEvent,
      });

      safeEnqueue(
        `retry: 3000\nevent: connected\ndata: ${JSON.stringify({
          ok: true,
          userId: session.userId,
          timestamp: new Date().toISOString(),
        })}\n\n`
      );

      const heartbeat = setInterval(() => {
        safeEnqueue(`: ping ${Date.now()}\n\n`);
      }, 20000);

      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      req.signal.addEventListener("abort", () => {
        cleanup?.();
      });
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
