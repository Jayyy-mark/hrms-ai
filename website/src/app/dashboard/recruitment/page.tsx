// Recruitment — server-guarded page (job openings, candidates & interviews)
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { guardModule, canManage } from "@/lib/guard";
import { RecruitmentClient } from "@/components/features/recruitment/recruitment-client";

export const metadata: Metadata = { title: "Recruitment" };
export const dynamic = "force-dynamic";

export default async function RecruitmentPage() {
  const ctx = await guardModule("recruitment");
  if (!ctx) {
    redirect("/dashboard");
  }

  return <RecruitmentClient canManage={canManage(ctx, "recruitment")} />;
}
