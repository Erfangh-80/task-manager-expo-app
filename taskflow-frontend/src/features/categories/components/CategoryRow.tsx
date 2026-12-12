import { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { rowDirectionStyle, textDirectionStyle, useI18n } from "../../../i18n";
import {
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
}

export const CategoryRow = memo(function CategoryRow({
  category,
  onPress,
}: CategoryRowProps) {
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={category.name}
      accessibilityHint={t("categories.rowHint")}
      testID={`category-row-${category.id}`}
      onPress={() => onPress(category.id)}
      style={({ pressed }) => [
        styles.row,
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
  );
});

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    row: {
      minHeight: 56,
      alignItems: "center",
      gap: spacing.lg,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.lg,
      borderCurve: "continuous",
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
    chevron: {
      fontSize: 24,
      lineHeight: 28,
      color: colors.foregroundSubtle,
    },
  });
}
