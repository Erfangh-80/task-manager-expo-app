import { Pressable, StyleSheet, Text } from "react-native";

import { useI18n } from "../../../i18n";
import {
  colors,
  radii,
  spacing,
  typography,
} from "../../../theme/tokens";

export function LanguageSwitch() {
  const { locale, setLocale, t } = useI18n();
  const isPersian = locale === "fa";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(
        isPersian
          ? "language.switchToEnglishLabel"
          : "language.switchToPersianLabel",
      )}
      testID="language-toggle"
      hitSlop={8}
      onPress={() => setLocale(isPersian ? "en" : "fa")}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Text style={styles.label}>
        {t(isPersian ? "language.switchToEnglish" : "language.switchToPersian")}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
  },
  pressed: {
    backgroundColor: colors.primarySoft,
  },
  label: {
    ...typography.label,
    fontWeight: "700",
    color: colors.primary,
  },
});
