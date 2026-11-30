// Assets — server-guarded page (manage-level access only)
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { guardModule } from "@/lib/guard";
import { AssetsClient } from "@/components/features/assets/assets-client";

export const metadata: Metadata = { title: "Assets" };
export const dynamic = "force-dynamic";

export default async function AssetsPage() {
  // Assets has no separate view mode — the page was historically manage-only.
  const ctx = await guardModule("assets", "manage");
  if (!ctx) {
    redirect("/dashboard");
  }

  return <AssetsClient />;
}
