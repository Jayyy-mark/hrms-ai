import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { getSession, clearSessionCookie, logAudit, isCookieSecure } from "@/lib/auth";
import { SESSION_COOKIE } from "@/lib/jwt";
import { db } from "@/lib/db";

// GET /api/auth/logout — clears invalid/stale session cookies and sends user to /login.
// Safe target for Server Component redirect() calls (which cannot mutate cookies).
export async function GET(req: NextRequest) {
  const next = req.nextUrl.searchParams.get("next");
  const loginUrl = new URL("/login", req.url);
  if (next && next.startsWith("/dashboard") && !next.startsWith("//")) {
    loginUrl.searchParams.set("next", next);
  }
  const res = NextResponse.redirect(loginUrl);
  res.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isCookieSecure(),
    maxAge: 0,
    path: "/",
  });
  return res;
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  const body = await req.json().catch(() => null);
  const rawRefresh = typeof body?.refreshToken === "string" ? body.refreshToken.trim() : "";

  if (rawRefresh) {
    const tokenHash = createHash("sha256").update(rawRefresh).digest("hex");
    const row = await db.refreshToken.findUnique({ where: { tokenHash }, select: { familyId: true } });
    if (row) {
      await db.refreshToken.updateMany({
        where: { familyId: row.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  }

  if (session) {
    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "LOGOUT",
      entity: "Auth",
      entityId: session.userId,
    });
  }
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
