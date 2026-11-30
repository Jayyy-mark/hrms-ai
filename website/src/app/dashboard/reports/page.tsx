import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { guardModule } from "@/lib/guard";
import { getServerLang, makeT } from "@/lib/i18n/server";
import { ReportsClient } from "@/components/features/reports/reports-client";

export const metadata: Metadata = { title: "Reports" };
export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const ctx = await guardModule("reports");
  if (!ctx) {
    redirect("/dashboard");
  }

  const lang = await getServerLang();
  const t = makeT(lang);
  const mm = lang === "my" ? "mm-text" : "";

  return (
    <div className="mx-auto w-full max-w-[1200px] space-y-6">
      <header>
        <h1 className={`text-2xl font-semibold tracking-tight ${mm}`}>{t("reports.title")}</h1>
      </header>
      <ReportsClient />
    </div>
  );
}
