import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { guardModule, canManage } from "@/lib/guard";
import { EmployeesClient } from "@/components/features/employees/employees-client";

export const metadata: Metadata = { title: "Employees" };
export const dynamic = "force-dynamic";

export default async function EmployeesPage() {
  const ctx = await guardModule("employees");
  if (!ctx) {
    redirect("/dashboard");
  }

  return (
    <EmployeesClient
      canManage={canManage(ctx, "employees")}
      currentEmployeeId={ctx.session.employeeId ?? null}
    />
  );
}
