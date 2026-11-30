import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { createHash, randomBytes, randomUUID } from "crypto";
import { db } from "@/lib/db";
import {
  createSessionToken,
  setSessionCookie,
  SESSION_MAX_AGE,
  MOBILE_ACCESS_MAX_AGE,
  logAudit,
  getTrustedClientIp,
} from "@/lib/auth";
import { checkRateLimit } from "@/lib/redis";

const MAX_IP_ATTEMPTS = 15;
const MAX_EMAIL_ATTEMPTS = 8;
const WINDOW_SECONDS = 5 * 60; // 5 minutes

export async function POST(req: NextRequest) {
  try {
    const ip = getTrustedClientIp(req);
    const ipLimit = await checkRateLimit(`login:ip:${ip}`, MAX_IP_ATTEMPTS, WINDOW_SECONDS);
    if (ipLimit.limited) {
      return NextResponse.json(
        { error: "Too many login attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": String(ipLimit.retryAfterSeconds) } }
      );
    }

    const body = await req.json().catch(() => null);
    const email = String(body?.email ?? "").trim().toLowerCase();
    const password = String(body?.password ?? "");
    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    }

    const emailLimit = await checkRateLimit(`login:email:${email}`, MAX_EMAIL_ATTEMPTS, WINDOW_SECONDS);
    if (emailLimit.limited) {
      return NextResponse.json(
        { error: "Account temporarily locked due to too many failed attempts. Please try again shortly." },
        { status: 429, headers: { "Retry-After": String(emailLimit.retryAfterSeconds) } }
      );
    }

    const user = await db.user.findUnique({
      where: { email },
      include: {
        employee: {
          select: {
            id: true,
            employeeNo: true,
            firstName: true,
            lastName: true,
            fullNameMy: true,
            photoUrl: true,
            department: { select: { id: true, name: true, nameMy: true, companyId: true } },
            position: { select: { title: true, titleMy: true } },
          },
        },
      },
    });

    if (!user) {
      await logAudit({
        userName: email,
        action: "LOGIN_FAILED",
        entity: "Auth",
        ip,
      });
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const validPassword = await bcrypt.compare(password, user.passwordHash);
    if (!validPassword) {
      await logAudit({
        userId: user.id,
        userName: user.name,
        companyId: user.employee?.department?.companyId ?? null,
        action: "LOGIN_FAILED",
        entity: "Auth",
        entityId: user.id,
        ip,
      });
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    if (!user.isActive) {
      return NextResponse.json({ error: "Your account has been deactivated." }, { status: 403 });
    }

    await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

    const isMobileClient =
      body?.client === "mobile" || req.headers.get("x-client-type")?.toLowerCase() === "mobile";

    const sessionPayload = {
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      employeeId: user.employeeId ?? undefined,
      sessionVersion: user.sessionVersion,
    };

    let token: string;
    let refreshToken: string | undefined;
    let expiresIn = SESSION_MAX_AGE;

    if (isMobileClient) {
      token = await createSessionToken(sessionPayload, MOBILE_ACCESS_MAX_AGE);
      expiresIn = MOBILE_ACCESS_MAX_AGE;
      refreshToken = randomBytes(48).toString("base64url");
      const tokenHash = createHash("sha256").update(refreshToken).digest("hex");
      await db.refreshToken.create({
        data: {
          userId: user.id,
          familyId: randomUUID(),
          tokenHash,
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          device: typeof body?.device === "string" ? body.device.slice(0, 100) : "mobile",
          ip,
        },
      });
    } else {
      token = await setSessionCookie(sessionPayload);
    }

    await logAudit({
      userId: user.id,
      userName: user.name,
      companyId: user.employee?.department?.companyId ?? null,
      action: "LOGIN",
      entity: "Auth",
      entityId: user.id,
      ip,
    });

    return NextResponse.json({
      token,
      ...(refreshToken ? { refreshToken } : {}),
      expiresIn,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        nameMy: user.nameMy,
        role: user.role,
        employeeId: user.employeeId,
        employee: user.employee,
      },
    });
  } catch (err) {
    console.error("login error", err);
    return NextResponse.json({ error: "Internal server error." }, { status: 500 });
  }
}
