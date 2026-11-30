import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { guardModule, canManage } from "@/lib/guard";
import { EmployeeDetailClient } from "@/components/features/employees/employee-detail-client";

export const metadata: Metadata = { title: "Employee Details" };
export const dynamic = "force-dynamic";

export default async function EmployeeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const ctx = await guardModule("employees");
  if (!ctx) {
    redirect("/dashboard");
  }

  const employee = await db.employee.findFirst({
    where: { id, isDeleted: false },
    include: {
      department: { select: { id: true, name: true } },
      position: { select: { id: true, title: true } },
      manager: { select: { id: true, firstName: true, lastName: true } },
      user: { select: { id: true, email: true, role: true, isActive: true } },
      historyRecords: {
        orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }],
      },
    },
  });
  if (!employee) notFound();

  return (
    <EmployeeDetailClient
      employee={employee}
      canManage={canManage(ctx, "employees")}
    />
  );
}
