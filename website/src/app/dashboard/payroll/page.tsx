// Payroll — server-guarded page (manage-level access only)
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { guardModule } from "@/lib/guard";
import { PayrollClient } from "@/components/features/payroll/payroll-client";

export const metadata: Metadata = { title: "Payroll" };
export const dynamic = "force-dynamic";

export default async function PayrollPage() {
  // Payroll has no separate view mode — the page was historically manage-only.
  const ctx = await guardModule("payroll", "manage");
  if (!ctx) {
    redirect("/dashboard");
  }

  return <PayrollClient />;
}
