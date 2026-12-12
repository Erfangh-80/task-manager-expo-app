import { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { rowDirectionStyle, textDirectionStyle, useI18n } from "../../../i18n";
import {
  layout,
  radii,
  spacing,
  typography,
  type ColorTokens,
} from "../../../theme/tokens";
import { useThemedStyles } from "../../../theme/ThemeProvider";
import type { Category } from "../types";

interface CategoryRowProps {
  category: Category;
  onPress(id: string): void;
  onCountPress(id: string): void;
}

export const CategoryRow = memo(function CategoryRow({
  category,
  onPress,
  onCountPress,
}: CategoryRowProps) {
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();
  const taskCountLabel = t("categories.taskCount", {
    count: category.taskCount,
  });

  return (
    <View style={[styles.row, rowDirectionStyle(isRtl)]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={category.name}
        accessibilityHint={t("categories.rowHint")}
        testID={`category-row-${category.id}`}
        onPress={() => onPress(category.id)}
        style={({ pressed }) => [
          styles.categoryAction,
          rowDirectionStyle(isRtl),
          pressed && styles.pressed,
        ]}
      >
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.swatch,
            category.color
              ? { backgroundColor: category.color, borderColor: category.color }
              : styles.swatchEmpty,
          ]}
        />

        <Text
          numberOfLines={2}
          style={[styles.name, textDirectionStyle(isRtl)]}
        >
          {category.name}
        </Text>

        <Text
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={styles.chevron}
        >
          {isRtl ? "‹" : "›"}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={taskCountLabel}
        accessibilityHint={t("categories.taskCountHint")}
        testID={`category-task-count-${category.id}`}
        onPress={() => onCountPress(category.id)}
        style={({ pressed }) => [
          styles.taskCountAction,
          pressed && styles.pressed,
        ]}
      >
        <Text style={[styles.taskCount, textDirectionStyle(isRtl)]}>
          {taskCountLabel}
        </Text>
      </Pressable>
    </View>
  );
});

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    row: {
      minHeight: 56,
      alignItems: "center",
      gap: spacing.sm,
      paddingVertical: spacing.xs,
      paddingHorizontal: spacing.sm,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.lg,
      borderCurve: "continuous",
    },
    categoryAction: {
      minHeight: layout.minTouchTarget,
      flex: 1,
      alignItems: "center",
      gap: spacing.md,
      paddingHorizontal: spacing.sm,
      borderRadius: radii.md,
    },
    taskCountAction: {
      minHeight: layout.minTouchTarget,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: spacing.md,
      borderRadius: radii.md,
    },
    pressed: {
      backgroundColor: colors.surfaceMuted,
    },
    swatch: {
      width: 20,
      height: 20,
      borderRadius: radii.pill,
      borderWidth: 2,
    },
    swatchEmpty: {
      backgroundColor: colors.surface,
      borderColor: colors.borderStrong,
    },
    name: {
      ...typography.body,
      flex: 1,
      fontWeight: "600",
      color: colors.foreground,
    },
    taskCount: {
      ...typography.small,
      fontWeight: "600",
      color: colors.primary,
    },
    chevron: {
      fontSize: 24,
      lineHeight: 28,
      color: colors.foregroundSubtle,
    },
  });
}
