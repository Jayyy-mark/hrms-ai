import { NextRequest, NextResponse } from "next/server";
import { getHrmsUrl } from "@/lib/bff";

export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization") || "";
  const res = await fetch(`${getHrmsUrl()}/api/companies`, {
    headers: { Authorization: auth, Accept: "application/json" },
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({ companies: [] }));
  return NextResponse.json(data, { status: res.status });
}
