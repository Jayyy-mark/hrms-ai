// Shifts & Holidays — server-guarded page (manage-level access only)
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { guardModule, canManage } from "@/lib/guard";
import { T } from "@/lib/i18n";
import { ShiftsClient } from "@/components/features/shifts/shifts-client";

export const metadata: Metadata = { title: "Shifts & Holidays" };
export const dynamic = "force-dynamic";

export default async function ShiftsPage() {
  // Shifts has no separate view mode — the page was historically manage-only.
  const ctx = await guardModule("shifts", "manage");
  if (!ctx) {
    redirect("/dashboard");
  }

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">
          <T k="shifts.title" />
        </h1>
      </header>
      <ShiftsClient canManage={canManage(ctx, "shifts")} />
    </div>
  );
}
