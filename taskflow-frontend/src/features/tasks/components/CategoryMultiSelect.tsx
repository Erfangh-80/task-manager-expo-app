import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { rowDirectionStyle, textDirectionStyle, useI18n } from "../../../i18n";
import { layout, radii, spacing, typography, type ColorTokens } from "../../../theme/tokens";
import { useThemedStyles, useTheme } from "../../../theme/ThemeProvider";
import type { Category } from "../../categories/types";
import type { CategoryOptionsStatus } from "../hooks/useCategoryOptions";

interface CategoryMultiSelectProps {
  categories: Category[];
  selectedIds: string[];
  onToggle(id: string): void;
  status: CategoryOptionsStatus;
  onRetry(): void;
  disabled?: boolean;
  testID?: string;
}

export function CategoryMultiSelect({
  categories,
  selectedIds,
  onToggle,
  status,
  onRetry,
  disabled = false,
  testID = "task-categories",
}: CategoryMultiSelectProps) {
  const colors = useTheme().theme.colors;
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();
  const selected = new Set(selectedIds);

  return (
    <View
      testID={testID}
      style={styles.container}
    >
      {/* Android's accessibilityRole rejects "group"; expose the field label as a heading. */}
      <Text
        accessibilityRole="header"
        style={[styles.label, textDirectionStyle(isRtl)]}
      >
        {t("tasks.fields.categories")}
      </Text>

      {status === "loading" ? (
        <View style={styles.inline} testID={`${testID}-loading`}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={[styles.helper, textDirectionStyle(isRtl)]}>
            {t("tasks.categoryOptions.loading")}
          </Text>
        </View>
      ) : status === "error" ? (
        <View style={styles.inline} testID={`${testID}-error`}>
          <Text
            accessibilityRole="alert"
            style={[styles.errorText, textDirectionStyle(isRtl)]}
          >
            {t("tasks.categoryOptions.error")}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("tasks.categoryOptions.retry")}
            testID={`${testID}-retry`}
            onPress={onRetry}
            style={({ pressed }) => [
              styles.retryButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.retryLabel}>{t("common.retry")}</Text>
          </Pressable>
        </View>
      ) : categories.length === 0 ? (
        <Text style={[styles.helper, textDirectionStyle(isRtl)]}>
          {t("tasks.categoryOptions.empty")}
        </Text>
      ) : (
        <View style={styles.options}>
          {categories.map((category) => {
            const isSelected = selected.has(category.id);

            return (
              <Pressable
                key={category.id}
                accessibilityRole="checkbox"
                accessibilityLabel={category.name}
                accessibilityState={{ checked: isSelected, disabled }}
                testID={`${testID}-option-${category.id}`}
                disabled={disabled}
                onPress={() => onToggle(category.id)}
                style={({ pressed }) => [
                  styles.option,
                  rowDirectionStyle(isRtl),
                  isSelected && styles.optionSelected,
                  pressed && styles.pressed,
                ]}
              >
                <View style={[styles.check, isSelected && styles.checkSelected]}>
                  {isSelected ? <Text style={styles.checkMark}>✓</Text> : null}
                </View>
                <Text
                  numberOfLines={1}
                  style={[styles.optionLabel, textDirectionStyle(isRtl)]}
                >
                  {category.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      <Text style={[styles.helper, textDirectionStyle(isRtl)]}>
        {t("tasks.helpers.categories")}
      </Text>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: {
      gap: spacing.sm,
    },
    label: {
      ...typography.label,
      color: colors.foreground,
    },
    options: {
      gap: spacing.xs,
    },
    option: {
      minHeight: layout.minTouchTarget,
      alignItems: "center",
      gap: spacing.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    optionSelected: {
      borderColor: colors.primaryMuted,
      backgroundColor: colors.primarySoft,
    },
    pressed: {
      opacity: 0.85,
    },
    check: {
      width: 22,
      height: 22,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radii.sm,
      borderWidth: 2,
      borderColor: colors.borderStrong,
      backgroundColor: colors.surface,
    },
    checkSelected: {
      borderColor: colors.primary,
      backgroundColor: colors.primary,
    },
    checkMark: {
      color: colors.onPrimary,
      fontSize: 14,
      fontWeight: "800",
    },
    optionLabel: {
      ...typography.body,
      flex: 1,
      color: colors.foreground,
    },
    inline: {
      alignItems: "center",
      gap: spacing.sm,
    },
    helper: {
      ...typography.small,
      color: colors.foregroundMuted,
    },
    errorText: {
      ...typography.small,
      color: colors.error,
    },
    retryButton: {
      minHeight: layout.minTouchTarget,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: spacing.xl,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    retryLabel: {
      ...typography.small,
      fontWeight: "700",
      color: colors.primary,
    },
  });
}
