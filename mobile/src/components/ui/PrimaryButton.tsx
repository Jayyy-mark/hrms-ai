import React from "react";
import {
  ActivityIndicator,
  Pressable,
  Text,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { colors, palette } from "@/theme/colors";
import { fontFamily, lineHeightFor, radius, spacing } from "@/theme/typography";
import { useSettingsStore } from "@/store/settings-store";

export type ButtonVariant = "primary" | "secondary" | "danger" | "accent";

export type PrimaryButtonProps = {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

export function PrimaryButton({
  title,
  onPress,
  variant = "primary",
  loading = false,
  disabled = false,
  icon,
  style,
  accessibilityLabel,
}: PrimaryButtonProps) {
  const lang = useSettingsStore((s) => s.lang);
  const isDisabled = disabled || loading;

  const containerVariantStyle =
    variant === "primary"
      ? styles.primary
      : variant === "accent"
      ? styles.accent
      : variant === "danger"
      ? styles.danger
      : styles.secondary;

  const textColor =
    variant === "primary" || variant === "accent"
      ? colors.textOnPrimary
      : variant === "danger"
      ? colors.danger
      : colors.primary;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        containerVariantStyle,
        pressed && !isDisabled && styles.pressed,
        isDisabled && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : (
        <>
          {icon}
          <Text
            style={[
              styles.label,
              {
                color: textColor,
                lineHeight: lineHeightFor(lang, 15),
              },
            ]}
          >
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 52,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  primary: {
    backgroundColor: colors.primary,
  },
  accent: {
    backgroundColor: colors.accent,
  },
  secondary: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  danger: {
    backgroundColor: palette.red50,
    borderWidth: 1,
    borderColor: palette.red50,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.99 }],
  },
  disabled: {
    opacity: 0.55,
  },
  label: {
    fontSize: 15,
    fontFamily: fontFamily.semibold,
  },
});
