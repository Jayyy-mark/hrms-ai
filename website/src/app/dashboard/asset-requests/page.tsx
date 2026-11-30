import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { guardModule, canUpdate } from "@/lib/guard";
import {
  AssetRequestsClient,
  type AssetRequestFlags,
} from "@/components/features/asset-requests/asset-requests-client";

export const metadata: Metadata = { title: "Asset Requests" };
export const dynamic = "force-dynamic";

const REVIEW_ROLES = ["SUPER_ADMIN", "ADMIN", "HR", "MANAGER"];

export default async function AssetRequestsPage() {
  const ctx = await guardModule("assetRequests");
  if (!ctx) {
    redirect("/dashboard");
  }

  const flags: AssetRequestFlags = {
    canReview: REVIEW_ROLES.includes(ctx.role) || canUpdate(ctx, "assetRequests"),
    hasProfile: !!ctx.session.employeeId,
    employeeId: ctx.session.employeeId ?? null,
  };

  return <AssetRequestsClient flags={flags} />;
}

