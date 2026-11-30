// My Profile — self-service page. Nothing is fetched server-side; the client
// component loads /api/profile itself (middleware already guards /dashboard).
import type { Metadata } from "next";
import { ProfileClient } from "@/components/features/profile/profile-client";

export const metadata: Metadata = { title: "My Profile" };
export const dynamic = "force-dynamic";

export default function ProfilePage() {
  return <ProfileClient />;
}
