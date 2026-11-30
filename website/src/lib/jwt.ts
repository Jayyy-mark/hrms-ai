// Edge-safe JWT helpers (used by proxy.ts AND server routes).
// Hardened per OWASP: no production fallback secret, pinned HS256, strict iss/aud,
// jti for immediate revocation, sessionVersion (sv), and strict claim type validation.
import { SignJWT, jwtVerify } from "jose";

const JWT_ISSUER = "hrms-web";
const JWT_AUDIENCE = "hrms-user";
const MIN_SECRET_LENGTH = 32;

function getSigningSecret(): Uint8Array {
  const raw = process.env.AUTH_SECRET?.trim() ?? "";
  if (process.env.NODE_ENV === "production") {
    if (raw.length < MIN_SECRET_LENGTH || raw === "hrms-dev-secret-change-in-production") {
      throw new Error(
        "CRITICAL SECURITY ERROR: AUTH_SECRET must be set to a strong random string (>= 32 chars) in production."
      );
    }
    return new TextEncoder().encode(raw);
  }
  if (!raw) {
    console.warn("[auth] AUTH_SECRET is not set; using ephemeral development-only secret.");
    return new TextEncoder().encode("dev-only-ephemeral-hrms-secret-do-not-use-in-prod-0000");
  }
  return new TextEncoder().encode(raw);
}

export const SESSION_COOKIE = "hrms_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days (web cookie)
export const MOBILE_ACCESS_MAX_AGE = 60 * 30; // 30 minutes (mobile access token paired with rotating refresh token)

export type SessionPayload = {
  userId: string;
  email: string;
  name: string;
  role: string;
  employeeId?: string;
  sessionVersion?: number;
  jti?: string;
  exp?: number;
};

function generateJti(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export async function createSessionToken(
  payload: SessionPayload,
  expiresInSeconds: number = SESSION_MAX_AGE
): Promise<string> {
  const jti = payload.jti ?? generateJti();
  return await new SignJWT({
    userId: payload.userId,
    email: payload.email,
    name: payload.name,
    role: payload.role,
    ...(payload.employeeId ? { employeeId: payload.employeeId } : {}),
    sv: payload.sessionVersion ?? 1,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setJti(jti)
    .setIssuedAt()
    .setExpirationTime(`${expiresInSeconds}s`)
    .sign(getSigningSecret());
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getSigningSecret(), {
      algorithms: ["HS256"],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });

    // Strict claim type validation (never coerce undefined into "undefined")
    if (
      typeof payload.userId !== "string" ||
      !payload.userId ||
      typeof payload.email !== "string" ||
      !payload.email ||
      typeof payload.name !== "string" ||
      typeof payload.role !== "string" ||
      !payload.role
    ) {
      return null;
    }

    return {
      userId: payload.userId,
      email: payload.email,
      name: payload.name,
      role: payload.role,
      employeeId: typeof payload.employeeId === "string" && payload.employeeId ? payload.employeeId : undefined,
      sessionVersion: typeof payload.sv === "number" ? payload.sv : 1,
      jti: typeof payload.jti === "string" ? payload.jti : undefined,
      exp: typeof payload.exp === "number" ? payload.exp : undefined,
    };
  } catch {
    return null;
  }
}
