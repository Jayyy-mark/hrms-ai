import React from "react";
import { View, Text, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { colors } from "@/theme/colors";
import { fontFamily, lineHeightFor, radius, spacing } from "@/theme/typography";
import { useSettingsStore } from "@/store/settings-store";
import { Card } from "./Card";
import { PrimaryButton } from "./PrimaryButton";

export type EmptyStateProps = {
  icon: React.ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  onActionPress?: () => void;
  style?: StyleProp<ViewStyle>;
};

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onActionPress,
  style,
}: EmptyStateProps) {
  const lang = useSettingsStore((s) => s.lang);

  return (
    <Card style={[styles.container, style]}>
      <View style={styles.iconCircle}>{icon}</View>
      <Text
        style={[
          styles.title,
          { lineHeight: lineHeightFor(lang, 16) },
        ]}
      >
        {title}
      </Text>
      {description ? (
        <Text
          style={[
            styles.description,
            { lineHeight: lineHeightFor(lang, 13.5) },
          ]}
        >
          {description}
        </Text>
      ) : null}
      {actionLabel && onActionPress ? (
        <PrimaryButton
          title={actionLabel}
          onPress={onActionPress}
          variant="primary"
          style={styles.actionBtn}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 16,
    fontFamily: fontFamily.semibold,
    color: colors.textPrimary,
    textAlign: "center",
  },
  description: {
    fontSize: 13.5,
    fontFamily: fontFamily.regular,
    color: colors.textSecondary,
    textAlign: "center",
    marginTop: spacing.xs,
  },
  actionBtn: {
    marginTop: spacing.lg,
    alignSelf: "stretch",
  },
});
