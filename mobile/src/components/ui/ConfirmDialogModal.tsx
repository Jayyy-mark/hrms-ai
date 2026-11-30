import React, { useEffect, useRef } from "react";
import { Animated, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { AlertTriangle, CheckCircle2, Info, LogOut, type LucideIcon } from "lucide-react-native";
import { PrimaryButton } from "./PrimaryButton";
import { colors, palette, shadow } from "@/theme/colors";
import { fontFamily, lineHeightFor, radius, spacing } from "@/theme/typography";
import { useSettingsStore } from "@/store/settings-store";

export type ConfirmDialogVariant = "danger" | "warning" | "info" | "success";

export type ConfirmDialogModalProps = {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ConfirmDialogVariant;
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
};

const VARIANT_CONFIG: Record<
  ConfirmDialogVariant,
  { color: string; bg: string; icon: LucideIcon }
> = {
  danger: { color: colors.danger, bg: colors.dangerBg, icon: LogOut },
  warning: { color: colors.warning, bg: colors.warningBg, icon: AlertTriangle },
  info: { color: colors.primary, bg: colors.primarySoft, icon: Info },
  success: { color: colors.success, bg: colors.successBg, icon: CheckCircle2 },
};

export function ConfirmDialogModal({
  visible,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  variant = "info",
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogModalProps) {
  const lang = useSettingsStore((s) => s.lang);
  const scale = useRef(new Animated.Value(0.9)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      scale.setValue(0.92);
      opacity.setValue(0);
      Animated.parallel([
        Animated.spring(scale, {
          toValue: 1,
          tension: 95,
          friction: 11,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 160,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible, opacity, scale]);

  const cfg = VARIANT_CONFIG[variant];
  const Icon = cfg.icon;

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onCancel}>
      <Animated.View style={[styles.backdrop, { opacity }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={loading ? undefined : onCancel} />
        <Animated.View style={[styles.dialog, { transform: [{ scale }] }]}>
          <View style={[styles.iconRing, { backgroundColor: cfg.bg }]}>
            <Icon size={24} color={cfg.color} />
          </View>
          <Text style={[styles.title, { lineHeight: lineHeightFor(lang, 18) }]}>{title}</Text>
          <Text style={[styles.message, { lineHeight: lineHeightFor(lang, 14) }]}>{message}</Text>

          <View style={styles.actions}>
            <PrimaryButton
              title={cancelLabel}
              onPress={onCancel}
              variant="secondary"
              disabled={loading}
              style={styles.actionBtn}
            />
            <PrimaryButton
              title={confirmLabel}
              onPress={onConfirm}
              variant={variant === "danger" ? "danger" : "primary"}
              loading={loading}
              style={styles.actionBtn}
            />
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: palette.backdrop,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
  },
  dialog: {
    width: "100%",
    maxWidth: 400,
    backgroundColor: colors.surface,
    borderRadius: 24,
    padding: spacing.xl,
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.floating,
  },
  iconRing: {
    width: 56,
    height: 56,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 18,
    fontFamily: fontFamily.bold,
    color: colors.textPrimary,
    textAlign: "center",
  },
  message: {
    fontSize: 14,
    fontFamily: fontFamily.regular,
    color: colors.textSecondary,
    textAlign: "center",
    marginTop: spacing.xs + 2,
    marginBottom: spacing.lg,
  },
  actions: {
    flexDirection: "row",
    gap: spacing.sm,
    width: "100%",
  },
  actionBtn: {
    flex: 1,
  },
});
