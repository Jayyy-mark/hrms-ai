import { NextRequest, NextResponse } from "next/server";
import { getHrmsUrl } from "@/lib/bff";

const ALLOWED_ROLES = new Set(["SUPER_ADMIN", "ADMIN"]);

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const res = await fetch(`${getHrmsUrl()}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: body?.email,
      password: body?.password,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return NextResponse.json({ error: data.error || "Login failed" }, { status: res.status });
  }

  // Enforce strict role gate: ONLY SUPER_ADMIN & ADMIN may access Chatbot UI
  if (!ALLOWED_ROLES.has(data.user?.role)) {
    return NextResponse.json(
      { error: "Access restricted: only Super Admin and Admin users may access the AI Assistant." },
      { status: 403 }
    );
  }

  return NextResponse.json(data);
}
