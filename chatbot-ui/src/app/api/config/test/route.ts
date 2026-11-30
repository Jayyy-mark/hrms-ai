import { NextRequest, NextResponse } from "next/server";
import { getDelegatedAssertion, getMcpUrl } from "@/lib/bff";

export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization") || "";
  const token = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const assertionRes = await getDelegatedAssertion(token);
  if (!assertionRes.ok) {
    return NextResponse.json({ error: assertionRes.error }, { status: assertionRes.status });
  }
  const action = req.nextUrl.searchParams.get("action") || "test";
  const companyId = req.nextUrl.searchParams.get("company_id") || "";
  const targetUrl =
    action === "rag_sync"
      ? `${getMcpUrl()}/api/rag/sync${companyId ? `?company_id=${encodeURIComponent(companyId)}` : ""}`
      : `${getMcpUrl()}/api/config/test`;

  const upstream = await fetch(targetUrl, {
    method: "POST",
    headers: { "X-HRMS-User-Assertion": assertionRes.assertion },
  });
  return NextResponse.json(await upstream.json().catch(() => ({})), { status: upstream.status });
}
