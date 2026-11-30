// OAuth 2.0 Client Credentials Token Endpoint for MCP Server (RFC 6749 §4.4).
// POST /api/oauth/token (supports application/x-www-form-urlencoded or JSON)
import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { getTrustedClientIp, logAudit } from "@/lib/auth";
import { checkRateLimit } from "@/lib/redis";
import { createMcpAccessToken } from "@/lib/mcp-oauth";

export async function POST(req: NextRequest) {
  const ip = getTrustedClientIp(req);
  const limit = await checkRateLimit(`oauth:token:${ip}`, 30, 300);
  if (limit.limited) {
    return NextResponse.json(
      { error: "rate_limited", error_description: "Too many token requests." },
      { status: 429 }
    );
  }

  // Master Website kill switch — if MCP is disabled, reject token issuance with 503
  const settings = await getSettings();
  if (settings.mcpEnabled !== "true") {
    return NextResponse.json(
      {
        error: "service_unavailable",
        error_description: settings.mcpMaintenanceMessage || "MCP AI service is currently disabled.",
      },
      { status: 503 }
    );
  }

  let grantType = "";
  let clientId = "";
  let clientSecret = "";
  let requestedScope = "";

  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.includes("application/x-www-form-urlencoded")) {
    const form = await req.formData();
    grantType = String(form.get("grant_type") ?? "");
    clientId = String(form.get("client_id") ?? "");
    clientSecret = String(form.get("client_secret") ?? "");
    requestedScope = String(form.get("scope") ?? "");
  } else {
    const body = await req.json().catch(() => null);
    grantType = String(body?.grant_type ?? "");
    clientId = String(body?.client_id ?? "");
    clientSecret = String(body?.client_secret ?? "");
    requestedScope = String(body?.scope ?? "");
  }

  // Support HTTP Basic auth header per RFC 6749 §2.3.1
  const authHeader = req.headers.get("authorization");
  if ((!clientId || !clientSecret) && authHeader?.toLowerCase().startsWith("basic ")) {
    const decoded = Buffer.from(authHeader.slice(6).trim(), "base64").toString("utf8");
    const idx = decoded.indexOf(":");
    if (idx > 0) {
      clientId = decoded.slice(0, idx);
      clientSecret = decoded.slice(idx + 1);
    }
  }

  if (grantType !== "client_credentials") {
    return NextResponse.json(
      { error: "unsupported_grant_type", error_description: "Only client_credentials is supported." },
      { status: 400 }
    );
  }

  if (!clientId || !clientSecret) {
    return NextResponse.json(
      { error: "invalid_client", error_description: "Missing client credentials." },
      { status: 401 }
    );
  }

  const client = await db.oAuthClient.findUnique({ where: { clientId } });
  if (!client || !client.isActive) {
    return NextResponse.json(
      { error: "invalid_client", error_description: "Client is unknown or disabled." },
      { status: 401 }
    );
  }

  const valid = await bcrypt.compare(clientSecret, client.secretHash);
  if (!valid) {
    await logAudit({
      serviceIdentity: clientId,
      action: "OAUTH_TOKEN_FAILED",
      entity: "OAuthClient",
      entityId: client.id,
      ip,
    });
    return NextResponse.json(
      { error: "invalid_client", error_description: "Invalid client credentials." },
      { status: 401 }
    );
  }

  const allowedScopes = client.scopes.split(/\s+/).filter(Boolean);
  const requestedList = requestedScope.split(/\s+/).filter(Boolean);
  const grantedScopes =
    requestedList.length > 0
      ? requestedList.filter((s) => allowedScopes.includes(s))
      : allowedScopes;

  if (requestedList.length > 0 && grantedScopes.length === 0) {
    return NextResponse.json(
      { error: "invalid_scope", error_description: "Requested scopes are not permitted for this client." },
      { status: 403 }
    );
  }

  await db.oAuthClient.update({
    where: { id: client.id },
    data: { lastUsedAt: new Date() },
  });

  const { accessToken, expiresIn } = await createMcpAccessToken({
    clientId: client.clientId,
    scopes: grantedScopes,
    ttlSeconds: 900,
  });

  await logAudit({
    serviceIdentity: client.clientId,
    action: "OAUTH_TOKEN_ISSUED",
    entity: "OAuthClient",
    entityId: client.id,
    detail: `Scopes: ${grantedScopes.join(" ")}`,
    ip,
  });

  return NextResponse.json(
    {
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: expiresIn,
      scope: grantedScopes.join(" "),
    },
    { headers: { "Cache-Control": "no-store", Pragma: "no-cache" } }
  );
}
