import { NextRequest, NextResponse } from "next/server";
import { getDelegatedAssertion, getMcpUrl } from "@/lib/bff";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization") || "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const assertionRes = await getDelegatedAssertion(token, body.company_id ?? null);
  if (!assertionRes.ok) {
    return NextResponse.json(
      { error: assertionRes.error, maintenance: assertionRes.maintenance },
      { status: assertionRes.status }
    );
  }

  const upstream = await fetch(`${getMcpUrl()}/api/chat/stream`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-HRMS-User-Assertion": assertionRes.assertion,
    },
    body: JSON.stringify(body),
  });

  if (!upstream.ok || !upstream.body) {
    const err = await upstream.text().catch(() => "MCP stream failed");
    return NextResponse.json({ error: err }, { status: upstream.status || 502 });
  }

  return new Response(upstream.body, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
