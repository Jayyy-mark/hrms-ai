import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { guardModule } from "@/lib/guard";
import { T } from "@/lib/i18n";
import { AttendanceClient } from "@/components/features/attendance/attendance-client";

export const metadata: Metadata = { title: "Attendance" };
export const dynamic = "force-dynamic";

export default async function AttendancePage() {
  const ctx = await guardModule("attendance");
  if (!ctx) {
    redirect("/dashboard");
  }

  const canViewAll = ["SUPER_ADMIN", "ADMIN", "HR", "MANAGER"].includes(ctx.role);
  const canCorrect = ["SUPER_ADMIN", "ADMIN", "HR"].includes(ctx.role);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          <T k="attendance.title" />
        </h1>
      </div>
      <AttendanceClient
        canViewAll={canViewAll}
        canCorrect={canCorrect}
        hasProfile={Boolean(ctx.session.employeeId)}
        sessionEmployeeId={ctx.session.employeeId ?? null}
      />
    </div>
  );
}
