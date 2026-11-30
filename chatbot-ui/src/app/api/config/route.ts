import { NextRequest, NextResponse } from "next/server";
import { getDelegatedAssertion, getMcpUrl } from "@/lib/bff";

function extractToken(req: NextRequest): string {
  const auth = req.headers.get("authorization") || "";
  return auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
}

export async function GET(req: NextRequest) {
  const token = extractToken(req);
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const assertionRes = await getDelegatedAssertion(token);
  if (!assertionRes.ok) {
    return NextResponse.json({ error: assertionRes.error }, { status: assertionRes.status });
  }
  const upstream = await fetch(`${getMcpUrl()}/api/config`, {
    headers: { "X-HRMS-User-Assertion": assertionRes.assertion },
    cache: "no-store",
  });
  return NextResponse.json(await upstream.json().catch(() => ({})), { status: upstream.status });
}

export async function PUT(req: NextRequest) {
  const token = extractToken(req);
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const assertionRes = await getDelegatedAssertion(token);
  if (!assertionRes.ok) {
    return NextResponse.json({ error: assertionRes.error }, { status: assertionRes.status });
  }
  const body = await req.json().catch(() => ({}));
  const upstream = await fetch(`${getMcpUrl()}/api/config`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      "X-HRMS-User-Assertion": assertionRes.assertion,
    },
    body: JSON.stringify(body),
  });
  return NextResponse.json(await upstream.json().catch(() => ({})), { status: upstream.status });
}
