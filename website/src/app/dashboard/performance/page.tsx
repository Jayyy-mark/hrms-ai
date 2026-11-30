// Performance — server-guarded page (Growth module)
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { guardModule, canManage } from "@/lib/guard";
import { PerformanceClient } from "@/components/features/performance/performance-client";

export const metadata: Metadata = { title: "Performance" };
export const dynamic = "force-dynamic";

export default async function PerformancePage() {
  const ctx = await guardModule("performance");
  if (!ctx) {
    redirect("/dashboard");
  }

  return <PerformanceClient canManage={canManage(ctx, "performance")} />;
}
