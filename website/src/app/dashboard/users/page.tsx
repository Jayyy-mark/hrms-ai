// Users & Permissions — server-guarded page (SUPER_ADMIN only)
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { UsersClient } from "@/components/features/users/users-client";

export const metadata: Metadata = { title: "Users" };
export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const session = await getSession();
  if (!session || session.role !== "SUPER_ADMIN") {
    redirect("/dashboard");
  }

  return <UsersClient currentUserId={session.userId} />;
}
