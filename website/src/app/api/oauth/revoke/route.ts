// OAuth 2.0 Token Revocation Endpoint (RFC 7009)
import { NextRequest, NextResponse } from "next/server";
import { revokeTokenId } from "@/lib/redis";
import { verifyMcpAccessToken } from "@/lib/mcp-oauth";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const token = String(body?.token ?? "").trim();
  if (!token) {
    return NextResponse.json({ ok: true });
  }
  const verified = await verifyMcpAccessToken(token);
  if (verified?.jti) {
    const remaining = verified.exp
      ? Math.max(60, verified.exp - Math.floor(Date.now() / 1000))
      : 900;
    await revokeTokenId(verified.jti, remaining);
  }
  return NextResponse.json({ ok: true });
}
