// Companies — server-guarded page (Organization module, company-scoped)
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { guardModule } from "@/lib/guard";
import { CompaniesClient } from "@/components/features/companies/companies-client";

export const metadata: Metadata = { title: "Companies" };
export const dynamic = "force-dynamic";

export default async function CompaniesPage() {
  const ctx = await guardModule("companies");
  if (!ctx) {
    redirect("/dashboard");
  }

  return <CompaniesClient isSuperAdmin={ctx.isSuperAdmin} />;
}
