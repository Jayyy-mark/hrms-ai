import React from "react";
import { View, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { palette } from "@/theme/colors";
import { radius, spacing } from "@/theme/typography";
import { Card } from "./Card";

export type SkeletonProps = {
  width?: number | `${number}%`;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
};

export function Skeleton({
  width = "100%",
  height = 16,
  borderRadius = radius.sm,
  style,
}: SkeletonProps) {
  return (
    <View
      style={[
        styles.block,
        { width, height, borderRadius },
        style,
      ]}
    />
  );
}

export function SkeletonCard({ rows = 3, style }: { rows?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <Card style={[styles.card, style]}>
      <View style={styles.headerRow}>
        <Skeleton width={42} height={42} borderRadius={radius.md} />
        <View style={styles.headerText}>
          <Skeleton width="62%" height={15} />
          <Skeleton width="38%" height={12} style={{ marginTop: spacing.sm }} />
        </View>
      </View>
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton
          key={i}
          width={i === rows - 1 ? "72%" : "100%"}
          height={13}
          style={{ marginTop: spacing.sm }}
        />
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  block: {
    backgroundColor: palette.neutral100,
  },
  card: {
    marginTop: spacing.md,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginBottom: spacing.sm,
  },
  headerText: {
    flex: 1,
  },
});
