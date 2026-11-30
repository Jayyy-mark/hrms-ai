import { NextRequest, NextResponse } from "next/server";
import { getSettings } from "@/lib/settings";

export async function GET(req: NextRequest) {
  const s = await getSettings();
  const target = s.faviconUrl || "/logo.svg";
  if (target.startsWith("/") || target.startsWith("http")) {
    return NextResponse.redirect(new URL(target, req.url));
  }
  return NextResponse.redirect(new URL("/logo.svg", req.url));
}
