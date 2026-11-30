// Roles & Permissions — server-guarded page (SUPER_ADMIN only)
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { RolesClient } from "@/components/features/roles/roles-client";

export const metadata: Metadata = { title: "Roles & Permissions" };
export const dynamic = "force-dynamic";

export default async function RolesPage() {
  const session = await getSession();
  if (!session || session.role !== "SUPER_ADMIN") {
    redirect("/dashboard");
  }

  return <RolesClient />;
}
