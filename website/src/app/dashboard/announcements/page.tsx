// Announcements — server-guarded page (all module viewers; management can publish)
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { guardModule, canManage } from "@/lib/guard";
import { T } from "@/lib/i18n";
import { AnnouncementsClient } from "@/components/features/announcements/announcements-client";

export const metadata: Metadata = { title: "Announcements" };
export const dynamic = "force-dynamic";

export default async function AnnouncementsPage() {
  const ctx = await guardModule("announcements");
  if (!ctx) {
    redirect("/dashboard");
  }

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">
          <T k="announcements.title" />
        </h1>
      </header>
      <AnnouncementsClient canManage={canManage(ctx, "announcements")} />
    </div>
  );
}
