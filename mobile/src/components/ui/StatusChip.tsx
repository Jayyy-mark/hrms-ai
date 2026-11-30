import React from "react";
import { View, Text, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { statusStyles, type StatusKey } from "@/theme/colors";
import { fontFamily, lineHeightFor, radius, spacing } from "@/theme/typography";
import { useSettingsStore } from "@/store/settings-store";

export type StatusChipProps = {
  status: string;
  label?: string;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function StatusChip({ status, label, compact = false, style }: StatusChipProps) {
  const lang = useSettingsStore((s) => s.lang);
  const key = status.toUpperCase() as StatusKey;
  const spec = statusStyles[key] ?? statusStyles.DRAFT;
  const displayLabel = label ?? spec.label;
  const fontSize = compact ? 11 : 12;

  return (
    <View
      style={[
        styles.pill,
        compact && styles.pillCompact,
        { backgroundColor: spec.bg },
        style,
      ]}
      accessibilityRole="text"
      accessibilityLabel={displayLabel}
    >
      <Ionicons
        name={spec.icon as keyof typeof Ionicons.glyphMap}
        size={compact ? 13 : 14}
        color={spec.fg}
      />
      <Text
        style={[
          styles.label,
          {
            color: spec.fg,
            fontSize,
            lineHeight: lineHeightFor(lang, fontSize),
          },
        ]}
        numberOfLines={1}
      >
        {displayLabel}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: spacing.xs,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  pillCompact: {
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  label: {
    fontFamily: fontFamily.semibold,
  },
});
