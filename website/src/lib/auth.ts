// Server-side session helpers (not edge-safe: uses next/headers + db + redis).
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isTokenIdRevoked, revokeTokenId } from "@/lib/redis";
import { getSettings } from "@/lib/settings";
import { verifyDelegatedUserAssertion, verifyMcpAccessToken } from "@/lib/mcp-oauth";
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  MOBILE_ACCESS_MAX_AGE,
  createSessionToken,
  verifySessionToken,
  type SessionPayload,
} from "./jwt";

export { SESSION_MAX_AGE, MOBILE_ACCESS_MAX_AGE, createSessionToken };
export type { SessionPayload };

export function isCookieSecure(): boolean {
  const flag = process.env.COOKIE_SECURE?.trim().toLowerCase();
  if (flag === "false" || flag === "0") return false;
  if (flag === "true" || flag === "1") return true;
  return process.env.NODE_ENV === "production";
}

/**
 * Resolve session cookie Secure flag dynamically from Website Settings (`appProtocol`),
 * falling back cleanly to `COOKIE_SECURE` env / `NODE_ENV` if settings are unavailable.
 */
export async function resolveCookieSecure(): Promise<boolean> {
  try {
    const settings = await getSettings();
    const proto = settings.appProtocol?.trim().toLowerCase();
    if (proto === "http") return false;
    if (proto === "https") return true;
  } catch {
    // Fall back to environment configuration if DB is unreachable
  }
  return isCookieSecure();
}

/**
 * Extract the real client IP cleanly behind Nginx (prefers X-Real-IP set from $remote_addr,
 * falls back to the rightmost untrusted hop or first entry in X-Forwarded-For).
 */
export function getTrustedClientIp(req: NextRequest): string {
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const first = fwd.split(",")[0]?.trim();
    if (first) return first;
  }
  return "local";
}

export async function extractRawToken(): Promise<string | undefined> {
  try {
    const hdrs = await headers();
    const authHeader = hdrs.get("authorization") ?? hdrs.get("Authorization");
    if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
      return authHeader.slice(7).trim();
    }
  } catch {
    // headers() unavailable outside request context
  }

  try {
    const store = await cookies();
    return store.get(SESSION_COOKIE)?.value;
  } catch {
    // cookies() unavailable outside request context
  }
  return undefined;
}

export const getSession = cache(async (): Promise<SessionPayload | null> => {
  // 1. Check MCP OAuth2 Client Credentials + Delegated Admin/SuperAdmin Assertion
  try {
    const hdrs = await headers();
    const authHeader = hdrs.get("authorization") ?? hdrs.get("Authorization");
    const assertionHeader = hdrs.get("x-hrms-user-assertion");
    if (authHeader?.toLowerCase().startsWith("bearer ") && assertionHeader) {
      const mcpToken = await verifyMcpAccessToken(authHeader.slice(7).trim());
      if (mcpToken) {
        const settings = await getSettings();
        if (settings.mcpEnabled !== "true") return null;

        const client = await db.oAuthClient.findUnique({
          where: { clientId: mcpToken.clientId },
          select: { isActive: true },
        });
        if (!client?.isActive) return null;

        const delegated = await verifyDelegatedUserAssertion(assertionHeader.trim());
        if (!delegated) return null;

        const user = await db.user.findUnique({
          where: { id: delegated.userId },
          select: {
            id: true,
            email: true,
            name: true,
            role: true,
            isActive: true,
            sessionVersion: true,
            employeeId: true,
          },
        });
        if (!user || !user.isActive || (user.role !== "SUPER_ADMIN" && user.role !== "ADMIN")) {
          return null;
        }
        return {
          userId: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          employeeId: user.employeeId ?? undefined,
          sessionVersion: user.sessionVersion,
        };
      }
    }
  } catch {
    // headers() unavailable outside request context
  }

  // 2. Standard browser cookie / mobile Bearer session JWT
  const token = await extractRawToken();
  if (!token) return null;

  const decoded = await verifySessionToken(token);
  if (!decoded) return null;

  // Immediate revocation check via Redis denylist
  if (await isTokenIdRevoked(decoded.jti)) {
    return null;
  }

  const user = await db.user.findUnique({
    where: { id: decoded.userId },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      sessionVersion: true,
      employeeId: true,
    },
  });

  if (!user || !user.isActive) return null;

  // Reject tokens issued before password change / deactivation / role revocation
  if (decoded.sessionVersion !== undefined && decoded.sessionVersion !== user.sessionVersion) {
    return null;
  }

  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    employeeId: user.employeeId ?? undefined,
    sessionVersion: user.sessionVersion,
    jti: decoded.jti,
    exp: decoded.exp,
  };
});

export async function setSessionCookie(payload: SessionPayload): Promise<string> {
  const token = await createSessionToken(payload, SESSION_MAX_AGE);
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: await resolveCookieSecure(),
    maxAge: SESSION_MAX_AGE,
    path: "/",
  });
  return token;
}

export async function clearSessionCookie() {
  // Revoke current token jti in Redis so stolen cookies/Bearer tokens cannot be replayed after logout
  const raw = await extractRawToken();
  if (raw) {
    const decoded = await verifySessionToken(raw);
    if (decoded?.jti) {
      const remaining = decoded.exp ? Math.max(60, decoded.exp - Math.floor(Date.now() / 1000)) : SESSION_MAX_AGE;
      await revokeTokenId(decoded.jti, remaining);
    }
  }

  const store = await cookies();
  store.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: await resolveCookieSecure(),
    maxAge: 0,
    path: "/",
  });
}

export async function logAudit(data: {
  userId?: string | null;
  userName?: string | null;
  serviceIdentity?: string | null;
  companyId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  detail?: string | null;
  ip?: string | null;
}) {
  try {
    await db.auditLog.create({ data });
  } catch (e) {
    console.error("audit log failed", e);
  }
}

// Route-handler guard. Prefer requireApiAccess() from src/lib/guard.ts for RBAC + company/dept scoping.
export async function requireAuth(roles?: string[]) {
  const session = await getSession();
  if (!session) {
    return { session: null, error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  if (roles && roles.length > 0 && !roles.includes(session.role)) {
    return { session, error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { session, error: null };
}
