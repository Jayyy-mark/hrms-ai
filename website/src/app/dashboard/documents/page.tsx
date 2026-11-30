// Documents — server-guarded page
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { guardModule, canManage } from "@/lib/guard";
import { DocumentsClient } from "@/components/features/documents/documents-client";

export const metadata: Metadata = { title: "Documents" };
export const dynamic = "force-dynamic";

export default async function DocumentsPage() {
  const ctx = await guardModule("documents");
  if (!ctx) {
    redirect("/dashboard");
  }

  return <DocumentsClient canManage={canManage(ctx, "documents")} />;
}
