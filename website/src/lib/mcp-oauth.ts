// OAuth 2.0 Machine-to-Machine & Delegated User Assertion helpers for MCP integration.
// Separate signing secret (MCP_OAUTH_SECRET) and distinct iss/aud so browser session JWTs
// and MCP OAuth tokens are strictly mutually rejected (per mcp_setup_for_production.md).
import { SignJWT, jwtVerify } from "jose";
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "crypto";
import { isTokenIdRevoked } from "@/lib/redis";

const OAUTH_ISSUER = "hrms-oauth";
const OAUTH_AUDIENCE = "hrms-mcp";
const ASSERTION_ISSUER = "hrms-user-assertion";
const ASSERTION_AUDIENCE = "hrms-mcp-delegated";

export const MCP_ALLOWED_ROLES = new Set(["SUPER_ADMIN", "ADMIN"]);

export const ALL_MCP_SCOPES = [
  "companies:read",
  "departments:read",
  "departments:write",
  "positions:read",
  "employees:read",
  "employees:write",
  "attendance:read",
  "attendance:write",
  "leave:read",
  "leave:write",
  "shifts:read",
  "shifts:write",
  "payroll:read",
  "payroll:write",
  "recruitment:read",
  "performance:read",
  "training:read",
  "documents:read",
  "assets:read",
  "assets:write",
  "announcements:read",
  "announcements:write",
  "reports:read",
  "audit:read",
  "search:read",
] as const;

export type McpScope = (typeof ALL_MCP_SCOPES)[number];

function getOAuthSecret(): Uint8Array {
  const raw = process.env.MCP_OAUTH_SECRET?.trim() ?? "";
  if (process.env.NODE_ENV === "production" && raw.length < 32) {
    throw new Error("MCP_OAUTH_SECRET must be at least 32 characters in production.");
  }
  return new TextEncoder().encode(
    raw || "dev-only-mcp-oauth-secret-change-in-production-0000"
  );
}

export type McpTokenPayload = {
  clientId: string;
  scopes: string[];
  jti: string;
  exp?: number;
};

export type DelegatedUserAssertion = {
  userId: string;
  email: string;
  name: string;
  role: string;
  companyId: string | null;
  selectedCompanyId: string | null;
  jti: string;
};

export async function createMcpAccessToken(params: {
  clientId: string;
  scopes: string[];
  ttlSeconds?: number;
}): Promise<{ accessToken: string; expiresIn: number; jti: string }> {
  const ttlSeconds = params.ttlSeconds ?? 900; // 15 minutes short-lived token
  const jti = randomUUID();
  const accessToken = await new SignJWT({
    client_id: params.clientId,
    scope: params.scopes.join(" "),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(OAUTH_ISSUER)
    .setAudience(OAUTH_AUDIENCE)
    .setSubject(params.clientId)
    .setJti(jti)
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(getOAuthSecret());

  return { accessToken, expiresIn: ttlSeconds, jti };
}

export async function verifyMcpAccessToken(token: string): Promise<McpTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getOAuthSecret(), {
      algorithms: ["HS256"],
      issuer: OAUTH_ISSUER,
      audience: OAUTH_AUDIENCE,
    });
    const clientId = typeof payload.client_id === "string" ? payload.client_id : "";
    const jti = typeof payload.jti === "string" ? payload.jti : "";
    const scopeStr = typeof payload.scope === "string" ? payload.scope : "";
    if (!clientId || !jti) return null;
    if (await isTokenIdRevoked(jti)) return null;
    return {
      clientId,
      scopes: scopeStr.split(/\s+/).filter(Boolean),
      jti,
      exp: typeof payload.exp === "number" ? payload.exp : undefined,
    };
  } catch {
    return null;
  }
}

export async function createDelegatedUserAssertion(params: {
  userId: string;
  email: string;
  name: string;
  role: string;
  companyId: string | null;
  selectedCompanyId: string | null;
}): Promise<string> {
  if (!MCP_ALLOWED_ROLES.has(params.role)) {
    throw new Error("Only SUPER_ADMIN and ADMIN roles may access the MCP AI Assistant.");
  }
  return await new SignJWT({
    userId: params.userId,
    email: params.email,
    name: params.name,
    role: params.role,
    companyId: params.companyId,
    selectedCompanyId: params.selectedCompanyId,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(ASSERTION_ISSUER)
    .setAudience(ASSERTION_AUDIENCE)
    .setJti(randomUUID())
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(getOAuthSecret());
}

export async function verifyDelegatedUserAssertion(
  token: string
): Promise<DelegatedUserAssertion | null> {
  try {
    const { payload } = await jwtVerify(token, getOAuthSecret(), {
      algorithms: ["HS256"],
      issuer: ASSERTION_ISSUER,
      audience: ASSERTION_AUDIENCE,
    });
    if (
      typeof payload.userId !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.name !== "string" ||
      typeof payload.role !== "string" ||
      !MCP_ALLOWED_ROLES.has(payload.role)
    ) {
      return null;
    }
    return {
      userId: payload.userId,
      email: payload.email,
      name: payload.name,
      role: payload.role,
      companyId: typeof payload.companyId === "string" ? payload.companyId : null,
      selectedCompanyId:
        typeof payload.selectedCompanyId === "string" ? payload.selectedCompanyId : null,
      jti: typeof payload.jti === "string" ? payload.jti : "",
    };
  } catch {
    return null;
  }
}

// ── AES-256-GCM Encryption for AI Provider API Keys stored in Postgres ───────

function deriveAesKey(): Buffer {
  const raw =
    process.env.AI_ENCRYPTION_KEY?.trim() ||
    process.env.MCP_OAUTH_SECRET?.trim() ||
    "dev-only-ai-encryption-key";
  return createHash("sha256").update(raw).digest();
}

export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveAesKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptSecret(ciphertext: string | null | undefined): string | null {
  if (!ciphertext) return null;
  try {
    const [ivB64, tagB64, dataB64] = ciphertext.split(":");
    if (!ivB64 || !tagB64 || !dataB64) return null;
    const decipher = createDecipheriv("aes-256-gcm", deriveAesKey(), Buffer.from(ivB64, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}
