// MCP AI Chatbot status endpoint (checked by chatbot-ui & mcp-server).
// Fast Redis-cached check; Website remains 100% standalone regardless of mcpEnabled.
import { NextResponse } from "next/server";
import { getSettings } from "@/lib/settings";
import { cacheGet, cacheSet } from "@/lib/redis";

export const dynamic = "force-dynamic";

type McpStatusPayload = {
  enabled: boolean;
  maintenanceMessage: string;
  siteName: string;
  siteNameMy: string;
  logoUrl: string;
};

export async function GET() {
  const cached = await cacheGet<McpStatusPayload>("mcp:status");
  if (cached) {
    return NextResponse.json(cached);
  }

  const s = await getSettings();
  const payload: McpStatusPayload = {
    enabled: s.mcpEnabled === "true",
    maintenanceMessage:
      s.mcpMaintenanceMessage ||
      "The HR AI Assistant is currently undergoing scheduled maintenance.",
    siteName: s.siteName || "HRMS Pro",
    siteNameMy: s.siteNameMy || "",
    logoUrl: s.smallLogoUrl || "/logo.svg",
  };

  await cacheSet("mcp:status", payload, 15);
  return NextResponse.json(payload);
}
