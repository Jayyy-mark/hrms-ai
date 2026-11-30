// Issues a short-lived signed Delegated User Assertion for authenticated SUPER_ADMIN / ADMIN users
// accessing the MCP AI Chatbot UI. Rejects all other roles with 403 and rejects when mcpEnabled=false.
import { NextRequest, NextResponse } from "next/server";
import { getAccessContext, readRequestedCompanyId } from "@/lib/guard";
import { getSettings } from "@/lib/settings";
import { createDelegatedUserAssertion, MCP_ALLOWED_ROLES } from "@/lib/mcp-oauth";

export async function POST(req: NextRequest) {
  const settings = await getSettings();
  if (settings.mcpEnabled !== "true") {
    return NextResponse.json(
      {
        error: "MCP AI Chatbot is currently in maintenance mode.",
        maintenance: true,
        maintenanceMessage: settings.mcpMaintenanceMessage,
      },
      { status: 503 }
    );
  }

  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!MCP_ALLOWED_ROLES.has(ctx.role)) {
    return NextResponse.json(
      { error: "Access restricted: only Super Admin and Admin users can access the AI Assistant." },
      { status: 403 }
    );
  }

  const body = await req.json().catch(() => null);
  const requestedCompanyId =
    (typeof body?.companyId === "string" ? body.companyId : null) ??
    readRequestedCompanyId(req);

  const selectedCompanyId = ctx.isSuperAdmin
    ? requestedCompanyId || "__all__"
    : ctx.companyId;

  const assertion = await createDelegatedUserAssertion({
    userId: ctx.session.userId,
    email: ctx.session.email,
    name: ctx.session.name,
    role: ctx.role,
    companyId: ctx.companyId,
    selectedCompanyId,
  });

  return NextResponse.json({
    assertion,
    expiresIn: 300,
    user: {
      id: ctx.session.userId,
      name: ctx.session.name,
      email: ctx.session.email,
      role: ctx.role,
      isSuperAdmin: ctx.isSuperAdmin,
      companyId: ctx.companyId,
    },
  });
}
