import { NextResponse } from "next/server";
import { getHrmsUrl } from "@/lib/bff";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const res = await fetch(`${getHrmsUrl()}/api/mcp/status`, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      return NextResponse.json({
        enabled: false,
        maintenanceMessage: "Unable to verify HRMS status. Service is in maintenance mode.",
        siteName: "HRMS Pro",
      });
    }
    return NextResponse.json(await res.json());
  } catch {
    return NextResponse.json({
      enabled: false,
      maintenanceMessage: "HRMS Website is currently unreachable. Please try again shortly.",
      siteName: "HRMS Pro",
    });
  }
}
