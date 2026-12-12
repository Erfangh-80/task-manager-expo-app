import { Pressable, StyleSheet, Text, View } from "react-native";

import type { MessageKey } from "../../../i18n";
import {
  rowDirectionStyle,
  textDirectionStyle,
  useI18n,
} from "../../../i18n";
import {
  categoryPalette,
  layout,
  radii,
  spacing,
  typography,
  type ColorTokens,
} from "../../../theme/tokens";
import { useThemedStyles } from "../../../theme/ThemeProvider";

interface ColorPickerProps {
  value: string | null;
  onChange(value: string | null): void;
  error?: MessageKey | null;
  testID?: string;
}

export function ColorPicker({
  value,
  onChange,
  error,
  testID = "category-color",
}: ColorPickerProps) {
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();

  return (
    <View style={styles.field}>
      <Text style={[styles.label, textDirectionStyle(isRtl)]}>
        {t("categories.fields.color")}
      </Text>

      <View
        testID={testID}
        accessibilityRole="radiogroup"
        accessibilityLabel={t("categories.fields.color")}
        style={[styles.options, rowDirectionStyle(isRtl)]}
      >
        <Pressable
          accessibilityRole="radio"
          accessibilityLabel={t("categories.colors.none")}
          accessibilityState={{ selected: value === null }}
          testID={`${testID}-none`}
          onPress={() => onChange(null)}
          style={({ pressed }) => [
            styles.noColor,
            value === null && styles.selected,
            pressed && styles.pressed,
          ]}
        >
          <View style={styles.noColorDot} />
          <Text style={styles.noColorLabel}>{t("categories.colors.none")}</Text>
        </Pressable>

        {categoryPalette.map((color) => {
          const selected = value?.toUpperCase() === color.value;
          const label = t(`categories.colors.${color.key}` as MessageKey);

          return (
            <Pressable
              key={color.key}
              accessibilityRole="radio"
              accessibilityLabel={label}
              accessibilityState={{ selected }}
              testID={`${testID}-${color.key}`}
              onPress={() => onChange(color.value)}
              style={({ pressed }) => [
                styles.swatch,
                { backgroundColor: color.value },
                selected && styles.selected,
                pressed && styles.pressed,
              ]}
            >
              {selected ? (
                <View
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  style={styles.selectedDot}
                />
              ) : null}
            </Pressable>
          );
        })}
      </View>

      {error ? (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={[styles.error, textDirectionStyle(isRtl)]}
        >
          {t(error)}
        </Text>
      ) : null}
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    field: {
      gap: spacing.sm,
    },
    label: {
      ...typography.label,
      color: colors.foreground,
    },
    options: {
      flexWrap: "wrap",
      alignItems: "center",
      gap: spacing.md,
    },
    swatch: {
      width: layout.minTouchTarget,
      height: layout.minTouchTarget,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radii.pill,
      borderWidth: 2,
      borderColor: "transparent",
    },
    selected: {
      borderColor: colors.foreground,
    },
    pressed: {
      opacity: 0.8,
    },
    selectedDot: {
      width: 10,
      height: 10,
      borderRadius: radii.pill,
      backgroundColor: colors.surface,
    },
    noColor: {
      minHeight: layout.minTouchTarget,
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      borderRadius: radii.pill,
      borderWidth: 2,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
    },
    noColorDot: {
      width: 16,
      height: 16,
      borderRadius: radii.pill,
      borderWidth: 2,
      borderColor: colors.foregroundSubtle,
      backgroundColor: colors.surface,
    },
    noColorLabel: {
      ...typography.small,
      fontWeight: "600",
      color: colors.foreground,
    },
    error: {
      ...typography.small,
      color: colors.error,
    },
  });
}
