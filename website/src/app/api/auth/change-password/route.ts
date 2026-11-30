import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getSession, setSessionCookie, logAudit, getTrustedClientIp } from "@/lib/auth";
import { db } from "@/lib/db";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => null);
  const currentPassword = String(body?.currentPassword ?? "");
  const newPassword = String(body?.newPassword ?? "");

  if (newPassword.length < 8) {
    return NextResponse.json({ error: "New password must be at least 8 characters." }, { status: 400 });
  }

  const user = await db.user.findUnique({ where: { id: session.userId } });
  if (!user || !user.isActive) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) {
    return NextResponse.json({ error: "Current password is incorrect." }, { status: 400 });
  }

  const passwordHash = await bcrypt.hash(newPassword, 12);

  // Bump sessionVersion & revoke all mobile refresh tokens so every other session is invalidated immediately
  const updated = await db.$transaction(async (tx) => {
    await tx.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return tx.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        sessionVersion: { increment: 1 },
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        employeeId: true,
        sessionVersion: true,
      },
    });
  });

  // Refresh the caller's own session cookie with the new sessionVersion
  const token = await setSessionCookie({
    userId: updated.id,
    email: updated.email,
    name: updated.name,
    role: updated.role,
    employeeId: updated.employeeId ?? undefined,
    sessionVersion: updated.sessionVersion,
  });

  await logAudit({
    userId: user.id,
    userName: user.name,
    action: "CHANGE_PASSWORD",
    entity: "User",
    entityId: user.id,
    ip: getTrustedClientIp(req),
  });

  return NextResponse.json({ ok: true, token });
}
