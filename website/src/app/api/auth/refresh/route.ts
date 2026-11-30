// Rotating refresh-token endpoint for mobile clients (OWASP token family replay detection).
// POST /api/auth/refresh { refreshToken }
import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes } from "crypto";
import { db } from "@/lib/db";
import {
  createSessionToken,
  getTrustedClientIp,
  logAudit,
  MOBILE_ACCESS_MAX_AGE,
} from "@/lib/auth";
import { checkRateLimit } from "@/lib/redis";

const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export async function POST(req: NextRequest) {
  const ip = getTrustedClientIp(req);
  const limit = await checkRateLimit(`refresh:ip:${ip}`, 30, 300);
  if (limit.limited) {
    return NextResponse.json({ error: "Too many refresh requests." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const rawToken = String(body?.refreshToken ?? "").trim();
  if (!rawToken || rawToken.length < 32) {
    return NextResponse.json({ error: "Invalid refresh token." }, { status: 400 });
  }

  const tokenHash = hashToken(rawToken);
  const existing = await db.refreshToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          isActive: true,
          employeeId: true,
          sessionVersion: true,
        },
      },
    },
  });

  if (!existing) {
    return NextResponse.json({ error: "Refresh token not recognized." }, { status: 401 });
  }

  // OWASP Replay Detection: if a previously rotated/revoked token is re-presented,
  // revoke the ENTIRE token family immediately and record a security event.
  if (existing.usedAt || existing.revokedAt) {
    await db.refreshToken.updateMany({
      where: { familyId: existing.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await logAudit({
      userId: existing.userId,
      userName: existing.user.name,
      action: "REFRESH_TOKEN_REUSE_DETECTED",
      entity: "Auth",
      entityId: existing.familyId,
      detail: "Revoked entire refresh-token family due to replay attempt.",
      ip,
    });
    return NextResponse.json(
      { error: "Session invalidated for security. Please sign in again." },
      { status: 401 }
    );
  }

  if (existing.expiresAt.getTime() < Date.now() || !existing.user.isActive) {
    await db.refreshToken.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() },
    });
    return NextResponse.json({ error: "Session expired. Please sign in again." }, { status: 401 });
  }

  const nextRawRefresh = randomBytes(48).toString("base64url");
  const nextHash = hashToken(nextRawRefresh);
  const now = new Date();

  await db.$transaction([
    db.refreshToken.update({
      where: { id: existing.id },
      data: { usedAt: now },
    }),
    db.refreshToken.create({
      data: {
        userId: existing.userId,
        familyId: existing.familyId,
        tokenHash: nextHash,
        expiresAt: new Date(now.getTime() + REFRESH_TTL_MS),
        device: existing.device,
        ip,
      },
    }),
  ]);

  const accessToken = await createSessionToken(
    {
      userId: existing.user.id,
      email: existing.user.email,
      name: existing.user.name,
      role: existing.user.role,
      employeeId: existing.user.employeeId ?? undefined,
      sessionVersion: existing.user.sessionVersion,
    },
    MOBILE_ACCESS_MAX_AGE
  );

  return NextResponse.json({
    token: accessToken,
    refreshToken: nextRawRefresh,
    expiresIn: MOBILE_ACCESS_MAX_AGE,
  });
}
