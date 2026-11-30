// Training — server-guarded page (Growth module, manage-level access only)
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { guardModule } from "@/lib/guard";
import { TrainingClient } from "@/components/features/training/training-client";

export const metadata: Metadata = { title: "Training" };
export const dynamic = "force-dynamic";

export default async function TrainingPage() {
  // Training page was historically restricted to management roles.
  const ctx = await guardModule("training", "manage");
  if (!ctx) {
    redirect("/dashboard");
  }

  return <TrainingClient />;
}
