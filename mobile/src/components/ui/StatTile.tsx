import React from "react";
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { colors, shadow } from "@/theme/colors";
import { fontFamily, lineHeightFor, radius, spacing, touch } from "@/theme/typography";
import { useSettingsStore } from "@/store/settings-store";

export type StatTileProps = {
  value: string | number;
  label: string;
  sublabel?: string;
  icon?: React.ReactNode;
  iconBg?: string;
  valueColor?: string;
  accentColor?: string;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

export function StatTile({
  value,
  label,
  sublabel,
  icon,
  iconBg = colors.primarySoft,
  valueColor = colors.textPrimary,
  accentColor,
  onPress,
  style,
  accessibilityLabel,
}: StatTileProps) {
  const lang = useSettingsStore((s) => s.lang);

  const content = (
    <>
      {accentColor ? (
        <View style={[styles.accentBar, { backgroundColor: accentColor }]} />
      ) : null}
      {icon ? (
        <View style={[styles.iconBox, { backgroundColor: iconBg }]}>{icon}</View>
      ) : null}
      <Text
        style={[
          styles.value,
          { color: valueColor, lineHeight: lineHeightFor(lang, 20) },
        ]}
        numberOfLines={1}
      >
        {String(value)}
      </Text>
      <Text
        style={[
          styles.label,
          { lineHeight: lineHeightFor(lang, 12.5) },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
      {sublabel ? (
        <Text
          style={[
            styles.sublabel,
            { lineHeight: lineHeightFor(lang, 11) },
          ]}
          numberOfLines={1}
        >
          {sublabel}
        </Text>
      ) : null}
    </>
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? `${label}: ${value}`}
        style={({ pressed }) => [styles.tile, pressed && styles.pressed, style]}
      >
        {content}
      </Pressable>
    );
  }

  return <View style={[styles.tile, style]}>{content}</View>;
}

const styles = StyleSheet.create({
  tile: {
    minHeight: touch.min,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    ...shadow.card,
  },
  pressed: {
    opacity: 0.9,
    transform: [{ scale: 0.985 }],
  },
  accentBar: {
    width: 28,
    height: 4,
    borderRadius: 2,
    marginBottom: spacing.sm,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  value: {
    fontSize: 20,
    fontFamily: fontFamily.bold,
  },
  label: {
    fontSize: 12.5,
    fontFamily: fontFamily.semibold,
    color: colors.textSecondary,
    marginTop: 2,
  },
  sublabel: {
    fontSize: 11,
    fontFamily: fontFamily.medium,
    color: colors.textMuted,
    marginTop: 2,
  },
});
