import { NextRequest, NextResponse } from "next/server";
import { getDelegatedAssertion, getMcpUrl } from "@/lib/bff";

export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization") || "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const assertionRes = await getDelegatedAssertion(token, body.company_id ?? null);
  if (!assertionRes.ok) {
    return NextResponse.json({ error: assertionRes.error }, { status: assertionRes.status });
  }

  const upstream = await fetch(`${getMcpUrl()}/api/chat/confirm`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-HRMS-User-Assertion": assertionRes.assertion,
    },
    body: JSON.stringify(body),
  });
  const data = await upstream.json().catch(() => ({}));
  return NextResponse.json(data, { status: upstream.status });
}
