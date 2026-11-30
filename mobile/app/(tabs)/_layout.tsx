import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  UserCircle2,
  CalendarCheck2,
  CarFront,
  Bell,
  Settings,
} from "lucide-react-native";
import { colors, palette } from "@/theme/colors";
import { fontFamily, radius, spacing } from "@/theme/typography";
import { useAuthStore } from "@/store/auth-store";
import { useTranslation } from "@/store/settings-store";

export default function TabsLayout() {
  const { t } = useTranslation();
  const unreadCount = useAuthStore((s) => s.unreadCount);
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, 8);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.textOnPrimary,
        tabBarInactiveTintColor: palette.white60,
        tabBarStyle: [
          styles.tabBar,
          {
            height: 64 + bottomInset,
            paddingBottom: bottomInset,
          },
        ],
        tabBarLabelStyle: styles.tabBarLabel,
      }}
    >
      <Tabs.Screen
        name="profile"
        options={{
          title: t("tabs.profile"),
          tabBarIcon: ({ color, focused }) => (
            <View style={[styles.iconWrap, focused && styles.iconWrapActive]}>
              <UserCircle2 size={24} color={color} strokeWidth={focused ? 2.3 : 1.9} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="attendance"
        options={{
          title: t("tabs.attendance"),
          tabBarIcon: ({ color, focused }) => (
            <View style={[styles.iconWrap, focused && styles.iconWrapActive]}>
              <CalendarCheck2 size={24} color={color} strokeWidth={focused ? 2.3 : 1.9} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="assets"
        options={{
          title: t("tabs.assets"),
          tabBarIcon: ({ color, focused }) => (
            <View style={[styles.iconWrap, focused && styles.iconWrapActive]}>
              <CarFront size={24} color={color} strokeWidth={focused ? 2.3 : 1.9} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: t("tabs.notifications"),
          tabBarIcon: ({ color, focused }) => (
            <View style={[styles.iconWrap, focused && styles.iconWrapActive]}>
              <Bell size={24} color={color} strokeWidth={focused ? 2.3 : 1.9} />
              {unreadCount > 0 ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>
                    {unreadCount > 99 ? "99+" : String(unreadCount)}
                  </Text>
                </View>
              ) : null}
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: t("tabs.settings"),
          tabBarIcon: ({ color, focused }) => (
            <View style={[styles.iconWrap, focused && styles.iconWrapActive]}>
              <Settings size={24} color={color} strokeWidth={focused ? 2.3 : 1.9} />
            </View>
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: colors.primary,
    borderTopWidth: 0,
    paddingTop: spacing.sm,
    elevation: 10,
    shadowColor: palette.navy900,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
  },
  tabBarLabel: {
    fontSize: 11.5,
    fontFamily: fontFamily.semibold,
    marginTop: 2,
  },
  iconWrap: {
    width: 44,
    height: 32,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  iconWrapActive: {
    backgroundColor: palette.white18,
  },
  badge: {
    position: "absolute",
    top: -2,
    right: 2,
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
    fontSize: 9.5,
    fontFamily: fontFamily.bold,
  },
});
