import { NextRequest, NextResponse } from "next/server";
import { requireAuth, logAudit } from "@/lib/auth";
import { getSettings, updateSettings } from "@/lib/settings";
import { cacheDel } from "@/lib/redis";

export async function GET() {
  const { error } = await requireAuth(["SUPER_ADMIN", "ADMIN", "HR"]);
  if (error) return error;
  const settings = await getSettings();
  return NextResponse.json({ settings });
}

const SUPER_ADMIN_ONLY_KEYS = new Set([
  "appProtocol",
  "publicBaseUrl",
  "mcpEnabled",
  "mcpMaintenanceMessage",
  "mcpChatbotUrl",
]);

export async function PUT(req: NextRequest) {
  const { session, error } = await requireAuth(["SUPER_ADMIN", "ADMIN"]);
  if (error) return error;

  const body = await req.json();
  if (typeof body.settings !== "object" || body.settings === null) {
    return NextResponse.json({ error: "settings object required" }, { status: 400 });
  }

  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(body.settings)) {
    if (typeof v === "string" && v.length <= 5000) clean[k] = v;
  }

  if (Object.keys(clean).some((k) => SUPER_ADMIN_ONLY_KEYS.has(k)) && session!.role !== "SUPER_ADMIN") {
    return NextResponse.json(
      { error: "Only SUPER_ADMIN may modify transport protocol or MCP integration settings." },
      { status: 403 }
    );
  }

  if ("appProtocol" in clean && clean.appProtocol !== "http" && clean.appProtocol !== "https") {
    return NextResponse.json({ error: "appProtocol must be 'http' or 'https'" }, { status: 400 });
  }

  const settings = await updateSettings(clean);
  if ("mcpEnabled" in clean || "mcpMaintenanceMessage" in clean || "siteName" in clean) {
    await cacheDel("mcp:status");
  }
  await logAudit({
    userId: session!.userId,
    userName: session!.name,
    action: "UPDATE",
    entity: "Settings",
    detail: `Updated keys: ${Object.keys(clean).join(", ")}`,
  });

  return NextResponse.json({ settings });
}
