// Next.js 16 "proxy" file (formerly middleware.ts).
// Guards /dashboard behind a verified session cookie, enforces OWASP security headers,
// validates CORS against ALLOWED_ORIGINS allowlist, and checks Origin on cookie-based CSRF mutations.
import { NextRequest, NextResponse } from "next/server";
import { verifySessionToken, SESSION_COOKIE } from "@/lib/jwt";

const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function getAllowedOrigins(): Set<string> {
  const raw = process.env.ALLOWED_ORIGINS?.trim();
  const defaults =
    process.env.NODE_ENV === "production"
      ? []
      : ["http://localhost:3000", "http://localhost:3001", "http://127.0.0.1:3000"];
  const list = raw
    ? raw
        .split(",")
        .map((o) => o.trim().replace(/\/+$/, ""))
        .filter(Boolean)
    : defaults;
  return new Set(list);
}

function resolveCorsOrigin(req: NextRequest): string | null {
  const origin = req.headers.get("origin")?.trim().replace(/\/+$/, "");
  if (!origin) return null;

  // Same-origin requests are always allowed (direct or behind K8s Ingress / Nginx proxy)
  const reqOrigin = req.nextUrl.origin.replace(/\/+$/, "");
  if (origin === reqOrigin) return origin;

  const forwardedHost = (req.headers.get("x-forwarded-host") ?? req.headers.get("host"))?.split(",")[0]?.trim();
  if (forwardedHost) {
    const forwardedProto = (
      req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
      req.nextUrl.protocol.replace(":", "")
    ).toLowerCase();
    if (origin === `${forwardedProto}://${forwardedHost}`) return origin;
  }

  const allowed = getAllowedOrigins();
  if (allowed.has(origin)) return origin;

  return null;
}

function applySecurityHeaders(res: NextResponse, req: NextRequest) {
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)");
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (proto === "https" || req.nextUrl.protocol === "https:") {
    res.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
}

export default async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith("/api/")) {
    const allowedOrigin = resolveCorsOrigin(req);
    const corsHeaders: Record<string, string> = {
      "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers":
        "Content-Type, Authorization, X-Requested-With, X-Company-Scope, X-HRMS-User-Assertion",
      Vary: "Origin",
    };
    if (allowedOrigin) {
      corsHeaders["Access-Control-Allow-Origin"] = allowedOrigin;
      corsHeaders["Access-Control-Allow-Credentials"] = "true";
    }

    if (req.method === "OPTIONS") {
      return new NextResponse(null, { status: 204, headers: corsHeaders });
    }

    // OWASP CSRF protection: for cookie-authenticated state-changing requests (no Bearer token),
    // reject cross-origin requests whose Origin header is not in the allowlist.
    const hasBearer = Boolean(req.headers.get("authorization")?.toLowerCase().startsWith("bearer "));
    const originHeader = req.headers.get("origin");
    if (STATE_CHANGING_METHODS.has(req.method) && !hasBearer && originHeader && !allowedOrigin) {
      return NextResponse.json({ error: "Cross-origin request blocked (CSRF policy)." }, { status: 403 });
    }

    const res = NextResponse.next();
    for (const [key, value] of Object.entries(corsHeaders)) {
      res.headers.set(key, value);
    }
    applySecurityHeaders(res, req);
    return res;
  }

  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await verifySessionToken(token) : null;

  if (pathname.startsWith("/dashboard") && !session) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (pathname === "/login" && session) {
    return NextResponse.redirect(new URL("/dashboard", req.url));
  }

  const res = NextResponse.next();
  applySecurityHeaders(res, req);
  return res;
}

export const config = {
  matcher: ["/dashboard/:path*", "/login", "/api/:path*"],
};
