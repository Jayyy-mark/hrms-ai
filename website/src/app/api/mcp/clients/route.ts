// SUPER_ADMIN endpoint to manage MCP OAuth 2.0 machine clients & toggle mcpEnabled kill switch.
import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import { db } from "@/lib/db";
import { requireAuth, logAudit, getTrustedClientIp } from "@/lib/auth";
import { ALL_MCP_SCOPES } from "@/lib/mcp-oauth";
import { cacheDel } from "@/lib/redis";
import { getSettings, updateSettings } from "@/lib/settings";

export async function GET() {
  const { error } = await requireAuth(["SUPER_ADMIN"]);
  if (error) return error;

  const clients = await db.oAuthClient.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      clientId: true,
      name: true,
      description: true,
      scopes: true,
      isActive: true,
      lastUsedAt: true,
      createdAt: true,
    },
  });

  return NextResponse.json({ clients, availableScopes: ALL_MCP_SCOPES });
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth(["SUPER_ADMIN"]);
  if (error) return error;

  const body = await req.json().catch(() => null);
  const action = String(body?.action ?? "create");

  // Quick 1-click OAuth readiness check (does not rotate or alter secrets)
  if (action === "test_oauth") {
    const targetClientId = String(body?.clientId ?? "hr-mcp-production").trim();
    const [settings, client] = await Promise.all([
      getSettings(),
      db.oAuthClient.findUnique({
        where: { clientId: targetClientId },
        select: { clientId: true, isActive: true, scopes: true, lastUsedAt: true },
      }),
    ]);
    const mcpEnabled = settings.mcpEnabled === "true";
    const clientExists = Boolean(client);
    const clientActive = Boolean(client?.isActive);
    const scopesCount = client?.scopes ? client.scopes.split(/\s+/).filter(Boolean).length : 0;
    const ok = mcpEnabled && clientExists && clientActive && scopesCount > 0;
    const message = !clientExists
      ? `OAuth client "${targetClientId}" is not provisioned in PostgreSQL yet. Run \`npm run setup:oauth\` (or \`npm run k8s:sync-oauth\`) or Issue a secret below.`
      : !clientActive
        ? `OAuth client "${targetClientId}" exists but is inactive.`
        : !mcpEnabled
          ? `OAuth client "${targetClientId}" is ready (${scopesCount} scopes), but MCP AI toggle is currently Maintenance (Off). Save with Active (Enabled) to allow tokens.`
          : `OAuth 2.0 ready: "${targetClientId}" is active with ${scopesCount} scopes.`;
    return NextResponse.json({
      ok,
      mcpEnabled,
      clientExists,
      clientActive,
      scopesCount,
      lastUsedAt: client?.lastUsedAt ?? null,
      message,
    });
  }

  // Quick toggle for master MCP kill switch from Website Settings
  if (action === "toggle_mcp") {
    const enabled = Boolean(body?.enabled);
    const maintenanceMessage =
      typeof body?.maintenanceMessage === "string" ? body.maintenanceMessage.trim() : undefined;
    await updateSettings({
      mcpEnabled: enabled ? "true" : "false",
      ...(maintenanceMessage !== undefined ? { mcpMaintenanceMessage: maintenanceMessage } : {}),
    });
    await cacheDel("mcp:status");
    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: enabled ? "MCP_ENABLED" : "MCP_DISABLED",
      entity: "Setting",
      detail: `MCP AI Chatbot ${enabled ? "enabled" : "set to maintenance mode"}`,
      ip: getTrustedClientIp(req),
    });
    return NextResponse.json({ ok: true, mcpEnabled: enabled });
  }

  // Create or rotate OAuth client credentials (plaintext secret returned ONCE)
  const clientId = String(body?.clientId ?? "hr-mcp-production").trim();
  const name = String(body?.name ?? "HRMS MCP Production Server").trim();
  const scopes = Array.isArray(body?.scopes)
    ? body.scopes.filter((s: unknown): s is string => typeof s === "string").join(" ")
    : ALL_MCP_SCOPES.join(" ");

  const rawSecret = `hrms_mcp_${randomBytes(32).toString("base64url")}`;
  const secretHash = await bcrypt.hash(rawSecret, 12);

  const client = await db.oAuthClient.upsert({
    where: { clientId },
    update: { name, scopes, secretHash, isActive: true },
    create: { clientId, name, scopes, secretHash, isActive: true },
    select: { id: true, clientId: true, name: true, scopes: true, isActive: true },
  });

  await logAudit({
    userId: session.userId,
    userName: session.name,
    action: "OAUTH_CLIENT_ROTATED",
    entity: "OAuthClient",
    entityId: client.id,
    detail: `Issued/rotated secret for OAuth client "${client.clientId}"`,
    ip: getTrustedClientIp(req),
  });

  return NextResponse.json({ client, clientSecret: rawSecret }, { status: 201 });
}
