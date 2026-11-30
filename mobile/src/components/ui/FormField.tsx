import React from "react";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { colors } from "@/theme/colors";
import { fontFamily, lineHeightFor, radius, spacing } from "@/theme/typography";
import { useSettingsStore } from "@/store/settings-store";

export type FormFieldProps = TextInputProps & {
  label: string;
  helperText?: string;
  errorText?: string;
  leftIcon?: React.ReactNode;
  rightAccessory?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
};

export function FormField({
  label,
  helperText,
  errorText,
  leftIcon,
  rightAccessory,
  containerStyle,
  multiline,
  style,
  ...inputProps
}: FormFieldProps) {
  const lang = useSettingsStore((s) => s.lang);
  const hasError = Boolean(errorText);

  return (
    <View style={[styles.container, containerStyle]}>
      <Text
        style={[
          styles.label,
          { lineHeight: lineHeightFor(lang, 13) },
        ]}
      >
        {label}
      </Text>
      <View
        style={[
          styles.inputWrap,
          multiline && styles.inputWrapMultiline,
          hasError && styles.inputWrapError,
        ]}
      >
        {leftIcon ? <View style={styles.leftIcon}>{leftIcon}</View> : null}
        <TextInput
          placeholderTextColor={colors.textMuted}
          multiline={multiline}
          style={[
            styles.input,
            multiline && styles.inputMultiline,
            { lineHeight: lineHeightFor(lang, 15) },
            style,
          ]}
          {...inputProps}
        />
        {rightAccessory ? <View style={styles.rightAccessory}>{rightAccessory}</View> : null}
      </View>
      {errorText ? (
        <Text style={[styles.errorText, { lineHeight: lineHeightFor(lang, 12) }]}>
          {errorText}
        </Text>
      ) : helperText ? (
        <Text style={[styles.helperText, { lineHeight: lineHeightFor(lang, 12) }]}>
          {helperText}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: spacing.md,
  },
  label: {
    fontSize: 13,
    fontFamily: fontFamily.semibold,
    color: colors.textSecondary,
    marginBottom: 6,
  },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 52,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  inputWrapMultiline: {
    alignItems: "flex-start",
    paddingVertical: spacing.sm,
    minHeight: 88,
  },
  inputWrapError: {
    borderColor: colors.danger,
  },
  leftIcon: {
    justifyContent: "center",
    alignItems: "center",
  },
  rightAccessory: {
    justifyContent: "center",
    alignItems: "center",
  },
  input: {
    flex: 1,
    fontSize: 15,
    fontFamily: fontFamily.medium,
    color: colors.textPrimary,
    paddingVertical: spacing.sm,
  },
  inputMultiline: {
    minHeight: 72,
    textAlignVertical: "top",
  },
  helperText: {
    fontSize: 12,
    fontFamily: fontFamily.regular,
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
  errorText: {
    fontSize: 12,
    fontFamily: fontFamily.semibold,
    color: colors.danger,
    marginTop: spacing.xs,
  },
});
