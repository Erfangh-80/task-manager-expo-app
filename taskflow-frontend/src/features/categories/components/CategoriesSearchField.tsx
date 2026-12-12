import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import {
  inputDirectionStyle,
  rowDirectionStyle,
  useI18n,
} from "../../../i18n";
import {
  layout,
  radii,
  shadows,
  spacing,
  typography,
  type ColorTokens,
} from "../../../theme/tokens";
import { useThemedStyles, useTheme } from "../../../theme/ThemeProvider";

interface CategoriesSearchFieldProps {
  value: string;
  onChangeText(value: string): void;
  onClear(): void;
  testID?: string;
}

export function CategoriesSearchField({
  value,
  onChangeText,
  onClear,
  testID = "categories-search",
}: CategoriesSearchFieldProps) {
  const colors = useTheme().theme.colors;
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();

  return (
    <View style={[styles.shell, rowDirectionStyle(isRtl)]}>
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChangeText}
        placeholder={t("categories.searchPlaceholder")}
        placeholderTextColor={colors.foregroundSubtle}
        selectionColor={colors.primary}
        accessibilityLabel={t("categories.searchLabel")}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        returnKeyType="search"
        style={[styles.input, inputDirectionStyle(isRtl)]}
      />

      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("categories.searchClear")}
          testID={`${testID}-clear`}
          hitSlop={8}
          onPress={onClear}
          style={({ pressed }) => [
            styles.clearButton,
            pressed && styles.clearButtonPressed,
          ]}
        >
          <Text style={styles.clearLabel}>×</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    shell: {
      minHeight: 52,
      alignItems: "center",
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.md,
      backgroundColor: colors.surface,
      borderCurve: "continuous",
      boxShadow: shadows.focus,
    },
    input: {
      ...typography.input,
      flex: 1,
      minHeight: layout.minTouchTarget,
      paddingVertical: spacing.md,
      color: colors.foreground,
      outlineWidth: 0,
    },
    clearButton: {
      minWidth: layout.minTouchTarget,
      minHeight: layout.minTouchTarget,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radii.sm,
    },
    clearButtonPressed: {
      backgroundColor: colors.primarySoft,
    },
    clearLabel: {
      fontSize: 24,
      lineHeight: 28,
      color: colors.foregroundMuted,
    },
  });
}
