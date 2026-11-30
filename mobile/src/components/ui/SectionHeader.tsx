import React from "react";
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { colors } from "@/theme/colors";
import { fontFamily, lineHeightFor, spacing, type } from "@/theme/typography";
import { useSettingsStore } from "@/store/settings-store";

export type SectionHeaderProps = {
  title: string;
  actionLabel?: string;
  onActionPress?: () => void;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
};

export function SectionHeader({
  title,
  actionLabel,
  onActionPress,
  icon,
  style,
}: SectionHeaderProps) {
  const lang = useSettingsStore((s) => s.lang);

  return (
    <View style={[styles.row, style]}>
      <View style={styles.titleWrap}>
        {icon}
        <Text
          style={[
            styles.title,
            { lineHeight: lineHeightFor(lang, 12) },
          ]}
          numberOfLines={1}
        >
          {title}
        </Text>
      </View>

      {actionLabel && onActionPress ? (
        <Pressable
          onPress={onActionPress}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          style={({ pressed }) => [styles.actionBtn, pressed && { opacity: 0.7 }]}
        >
          <Text
            style={[
              styles.actionText,
              { lineHeight: lineHeightFor(lang, 13) },
            ]}
          >
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  titleWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    flex: 1,
  },
  title: {
    ...type.overline,
    color: colors.textSecondary,
    flexShrink: 1,
  },
  actionBtn: {
    minHeight: 32,
    justifyContent: "center",
    paddingHorizontal: spacing.xs,
  },
  actionText: {
    fontSize: 13,
    fontFamily: fontFamily.semibold,
    color: colors.link,
  },
});
