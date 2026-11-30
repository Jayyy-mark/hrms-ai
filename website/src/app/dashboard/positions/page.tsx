// Positions — server-guarded page (Organization module)
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { guardModule, canManage } from "@/lib/guard";
import { PositionsClient } from "@/components/features/positions/positions-client";

export const metadata: Metadata = { title: "Positions" };
export const dynamic = "force-dynamic";

export default async function PositionsPage() {
  const ctx = await guardModule("positions");
  if (!ctx) {
    redirect("/dashboard");
  }

  return <PositionsClient canManage={canManage(ctx, "positions")} />;
}
