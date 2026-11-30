import React from "react";
import { Redirect } from "expo-router";
import { useAuthStore } from "@/store/auth-store";

export default function IndexScreen() {
  const hydrated = useAuthStore((s) => s.hydrated);
  const token = useAuthStore((s) => s.token);
  if (!hydrated) return null;
  if (token) {
    return <Redirect href="/(tabs)/profile" />;
  }
  return <Redirect href="/login" />;
}
