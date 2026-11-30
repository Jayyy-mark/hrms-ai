import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { guardModule, canManage } from "@/lib/guard";
import { getSettings } from "@/lib/settings";
import { T } from "@/lib/i18n";
import { SettingsClient } from "@/components/features/settings/settings-client";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const ctx = await guardModule("settings");
  if (!ctx) {
    redirect("/dashboard");
  }

  // Site settings are editable by manage-level roles; other module viewers
  // see the page with permanently disabled inputs instead of being redirected.
  const settings = await getSettings();

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          <T k="settings.title" />
        </h1>
      </div>
      <SettingsClient initialSettings={settings} canEdit={canManage(ctx, "settings")} />
    </div>
  );
}
