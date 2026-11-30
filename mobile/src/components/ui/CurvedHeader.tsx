import React from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { useRouter } from "expo-router";
import { Bell, Settings } from "lucide-react-native";
import { colors, palette } from "@/theme/colors";
import { fontFamily, lineHeightFor, radius, spacing, touch } from "@/theme/typography";
import { useAuthStore } from "@/store/auth-store";
import { useSettingsStore } from "@/store/settings-store";

type CurvedHeaderProps = {
  title: string;
  subtitle?: string;
  rightSlot?: React.ReactNode;
  showNotificationBell?: boolean;
  showSettingsShortcut?: boolean;
  bottomSpacing?: number;
  children?: React.ReactNode;
};

export function CurvedHeader({
  title,
  subtitle,
  rightSlot,
  showNotificationBell = true,
  showSettingsShortcut = false,
  bottomSpacing = 20,
  children,
}: CurvedHeaderProps) {
  const router = useRouter();
  const unreadCount = useAuthStore((s) => s.unreadCount);
  const lang = useSettingsStore((s) => s.lang);

  return (
    <View style={[styles.container, { paddingBottom: bottomSpacing }]}>
      <View pointerEvents="none" style={styles.decorCircleLarge} />
      <View pointerEvents="none" style={styles.decorCircleSmall} />

      <View style={styles.innerContent}>
        <View style={styles.topRow}>
          <View style={styles.titleBlock}>
            <Text
              style={[styles.title, { lineHeight: lineHeightFor(lang, 20) }]}
              numberOfLines={1}
            >
              {title}
            </Text>
            {subtitle ? (
              <Text
                style={[styles.subtitle, { lineHeight: lineHeightFor(lang, 13) }]}
                numberOfLines={1}
              >
                {subtitle}
              </Text>
            ) : null}
          </View>

          <View style={styles.actionsRow}>
            {rightSlot}
            {showSettingsShortcut ? (
              <Pressable
                style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed]}
                onPress={() => router.push("/(tabs)/settings")}
                accessibilityRole="button"
                accessibilityLabel="Open settings"
              >
                <Settings size={20} color={colors.textOnPrimary} />
              </Pressable>
            ) : null}
            {showNotificationBell ? (
              <Pressable
                style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed]}
                onPress={() => router.push("/(tabs)/notifications")}
                accessibilityRole="button"
                accessibilityLabel={
                  unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"
                }
              >
                <Bell size={20} color={colors.textOnPrimary} />
                {unreadCount > 0 ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>
                      {unreadCount > 99 ? "99+" : String(unreadCount)}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            ) : null}
          </View>
        </View>

        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.primary,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.lg,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    overflow: "hidden",
    position: "relative",
  },
  innerContent: {
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
  },
  decorCircleLarge: {
    position: "absolute",
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: palette.white08,
    top: -65,
    right: -45,
  },
  decorCircleSmall: {
    position: "absolute",
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: palette.white08,
    bottom: -40,
    left: -25,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    minHeight: touch.min,
  },
  titleBlock: {
    flex: 1,
    minWidth: 120,
  },
  title: {
    fontSize: 20,
    fontFamily: fontFamily.bold,
    color: colors.textOnPrimary,
  },
  subtitle: {
    fontSize: 13,
    fontFamily: fontFamily.medium,
    color: colors.textOnPrimaryMuted,
    marginTop: 2,
  },
  actionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    flexShrink: 0,
  },
  iconBtn: {
    width: touch.min,
    height: touch.min,
    borderRadius: radius.pill,
    backgroundColor: palette.white12,
    borderWidth: 1,
    borderColor: palette.white18,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  iconBtnPressed: {
    opacity: 0.8,
  },
  badge: {
    position: "absolute",
    top: 4,
    right: 4,
    minWidth: 18,
    height: 18,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  badgeText: {
    color: colors.textOnPrimary,
    fontSize: 10,
    fontFamily: fontFamily.bold,
  },
});
