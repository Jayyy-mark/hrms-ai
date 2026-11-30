import React, { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { WifiOff, RefreshCw } from "lucide-react-native";
import { useAuthStore } from "@/store/auth-store";
import { useSettingsStore } from "@/store/settings-store";
import { testServerConnection } from "@/lib/api";
import { colors, shadow } from "@/theme/colors";
import { fontFamily, radius, spacing } from "@/theme/typography";

export function ConnectionStatusBanner() {
  const reachable = useAuthStore((s) => s.serverReachable);
  const serverUrl = useSettingsStore((s) => s.serverUrl);
  const [checking, setChecking] = useState(false);

  if (reachable) return null;

  const handleRetry = async () => {
    setChecking(true);
    await testServerConnection(serverUrl);
    setChecking(false);
  };

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <View style={styles.pill}>
        <WifiOff size={15} color={colors.warning} />
        <Text style={styles.text} numberOfLines={1}>
          Offline — server unreachable (logout still works)
        </Text>
        <Pressable
          onPress={handleRetry}
          disabled={checking}
          style={({ pressed }) => [styles.retryBtn, pressed && { opacity: 0.75 }]}
        >
          {checking ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <RefreshCw size={14} color={colors.primary} />
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    bottom: 84,
    left: spacing.md,
    right: spacing.md,
    alignItems: "center",
    zIndex: 900,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs + 2,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.warning,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    ...shadow.floating,
  },
  text: {
    fontSize: 12,
    fontFamily: fontFamily.semibold,
    color: colors.textPrimary,
    maxWidth: 260,
  },
  retryBtn: {
    padding: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
});
