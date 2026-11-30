import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { guardModule, canManage } from "@/lib/guard";
import { T } from "@/lib/i18n";
import { LeaveClient, type LeaveFlags } from "@/components/features/leave/leave-client";

export const metadata: Metadata = { title: "Leave" };
export const dynamic = "force-dynamic";

const REVIEW_ROLES = ["SUPER_ADMIN", "ADMIN", "HR", "MANAGER"];

export default async function LeavePage() {
  const ctx = await guardModule("leave");
  if (!ctx) {
    redirect("/dashboard");
  }

  const flags: LeaveFlags = {
    canReview: REVIEW_ROLES.includes(ctx.role),
    canManageTypes: canManage(ctx, "leave"),
    hasProfile: !!ctx.session.employeeId,
    employeeId: ctx.session.employeeId ?? null,
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          <T k="leave.title" />
        </h1>
      </div>
      <LeaveClient flags={flags} />
    </div>
  );
}
