// Departments — server-guarded page (Organization module, company-scoped)
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { guardModule, canManage } from "@/lib/guard";
import { DepartmentsClient } from "@/components/features/departments/departments-client";

export const metadata: Metadata = { title: "Departments" };
export const dynamic = "force-dynamic";

export default async function DepartmentsPage() {
  const ctx = await guardModule("departments");
  if (!ctx) {
    redirect("/dashboard");
  }

  return (
    <DepartmentsClient
      canManage={canManage(ctx, "departments")}
      isSuperAdmin={ctx.isSuperAdmin}
      ownCompanyId={ctx.companyId}
    />
  );
}
