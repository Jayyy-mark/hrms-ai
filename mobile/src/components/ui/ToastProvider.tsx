import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X, type LucideIcon } from "lucide-react-native";
import { colors, shadow } from "@/theme/colors";
import { fontFamily, lineHeightFor, radius, spacing } from "@/theme/typography";
import { useSettingsStore } from "@/store/settings-store";

export type ToastVariant = "success" | "error" | "warning" | "info";

export type ToastOptions = {
  title: string;
  message?: string;
  variant?: ToastVariant;
  durationMs?: number;
};

type ActiveToast = ToastOptions & { id: number; variant: ToastVariant };

type ToastContextValue = {
  showToast: (opts: ToastOptions) => void;
  hideToast: () => void;
};

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
  hideToast: () => {},
});

export function useToast() {
  return useContext(ToastContext);
}

const VARIANT_META: Record<
  ToastVariant,
  { accent: string; bg: string; icon: LucideIcon }
> = {
  success: { accent: colors.success, bg: colors.successBg, icon: CheckCircle2 },
  error: { accent: colors.danger, bg: colors.dangerBg, icon: AlertCircle },
  warning: { accent: colors.warning, bg: colors.warningBg, icon: AlertTriangle },
  info: { accent: colors.primary, bg: colors.accentSoft, icon: Info },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const lang = useSettingsStore((s) => s.lang);
  const [toast, setToast] = useState<ActiveToast | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const translateY = useRef(new Animated.Value(-90)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  const hideToast = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: -90,
        duration: 180,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 160,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setToast(null);
    });
  }, [opacity, translateY]);

  const showToast = useCallback(
    (opts: ToastOptions) => {
      if (timerRef.current) clearTimeout(timerRef.current);
      const id = Date.now();
      setToast({
        id,
        title: opts.title,
        message: opts.message,
        variant: opts.variant ?? "info",
        durationMs: opts.durationMs ?? 3200,
      });

      translateY.setValue(-90);
      opacity.setValue(0);
      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          tension: 75,
          friction: 11,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();

      timerRef.current = setTimeout(() => {
        hideToast();
      }, opts.durationMs ?? 3200);
    },
    [hideToast, opacity, translateY]
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const meta = toast ? VARIANT_META[toast.variant] : null;
  const Icon = meta?.icon ?? Info;

  return (
    <ToastContext.Provider value={{ showToast, hideToast }}>
      {children}
      {toast && meta ? (
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.overlay,
            {
              top: insets.top + spacing.sm,
              opacity,
              transform: [{ translateY }],
            },
          ]}
        >
          <Pressable
            onPress={hideToast}
            style={({ pressed }) => [styles.card, pressed && { opacity: 0.94 }]}
            accessibilityRole="alert"
          >
            <View style={[styles.accentBar, { backgroundColor: meta.accent }]} />
            <View style={[styles.iconBox, { backgroundColor: meta.bg }]}>
              <Icon size={18} color={meta.accent} />
            </View>
            <View style={styles.textCol}>
              <Text style={[styles.title, { lineHeight: lineHeightFor(lang, 14) }]} numberOfLines={1}>
                {toast.title}
              </Text>
              {toast.message ? (
                <Text style={[styles.message, { lineHeight: lineHeightFor(lang, 12.5) }]} numberOfLines={2}>
                  {toast.message}
                </Text>
              ) : null}
            </View>
            <Pressable onPress={hideToast} hitSlop={8} style={styles.closeBtn}>
              <X size={15} color={colors.textMuted} />
            </Pressable>
          </Pressable>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    left: spacing.md,
    right: spacing.md,
    alignItems: "center",
    zIndex: 1200,
  },
  card: {
    width: "100%",
    maxWidth: 500,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingVertical: spacing.sm + 2,
    paddingRight: spacing.sm,
    paddingLeft: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
    ...shadow.floating,
  },
  accentBar: {
    width: 4,
    alignSelf: "stretch",
    borderRadius: radius.pill,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  textCol: {
    flex: 1,
  },
  title: {
    fontSize: 14,
    fontFamily: fontFamily.bold,
    color: colors.textPrimary,
  },
  message: {
    fontSize: 12.5,
    fontFamily: fontFamily.regular,
    color: colors.textSecondary,
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
  },
});
