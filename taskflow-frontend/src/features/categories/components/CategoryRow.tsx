import { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "../../../components/ui/Icon";
import { rowDirectionStyle, textDirectionStyle, useI18n } from "../../../i18n";
import {
  layout,
  radii,
  shadows,
  spacing,
  typography,
  type ColorTokens,
} from "../../../theme/tokens";
import { useThemedStyles, useTheme } from "../../../theme/ThemeProvider";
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
  const colors = useTheme().theme.colors;
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();
  const taskCountLabel = t("categories.taskCount", {
    count: category.taskCount,
  });

  return (
    <View
      testID={`category-row-card-${category.id}`}
      style={[styles.row, rowDirectionStyle(isRtl)]}
    >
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

        <Icon
          name="chevron"
          direction={isRtl ? "start" : "end"}
          color={colors.foregroundSubtle}
          size={18}
        />
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={taskCountLabel}
        accessibilityHint={t("categories.taskCountHint")}
        testID={`category-task-count-${category.id}`}
        onPress={() => onCountPress(category.id)}
        style={({ pressed }) => [
          styles.taskCountAction,
          rowDirectionStyle(isRtl),
          pressed && styles.taskCountActionPressed,
        ]}
      >
        <Icon name="tasks" color={colors.primary} size={16} />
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
      minHeight: 72,
      alignItems: "center",
      gap: spacing.sm,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.sm,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.lg,
      borderCurve: "continuous",
      boxShadow: shadows.card,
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
      gap: spacing.xs,
      paddingHorizontal: spacing.md,
      borderWidth: 1,
      borderColor: colors.primaryMuted,
      borderRadius: radii.pill,
      backgroundColor: colors.primarySoft,
    },
    taskCountActionPressed: {
      opacity: 0.8,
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
      backgroundColor: colors.primarySoft,
      borderColor: colors.primaryMuted,
    },
    name: {
      ...typography.body,
      flex: 1,
      minWidth: 0,
      fontWeight: "700",
      color: colors.foreground,
    },
    taskCount: {
      ...typography.small,
      fontWeight: "700",
      color: colors.primary,
    },
  });
}
