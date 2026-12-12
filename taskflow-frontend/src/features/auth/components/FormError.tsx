import { StyleSheet, Text, View } from "react-native";

import {
  rowDirectionStyle,
  textDirectionStyle,
  useI18n,
} from "../../../i18n";
import type { MessageKey } from "../../../i18n";
import {
  radii,
  spacing,
  typography,
  type ColorTokens,
} from "../../../theme/tokens";
import { useThemedStyles } from "../../../theme/ThemeProvider";

interface FormErrorProps {
  message: MessageKey | null;
  testID?: string;
  tone?: "error" | "success";
}

export function FormError({
  message,
  testID,
  tone = "error",
}: FormErrorProps) {
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();

  if (!message) {
    return null;
  }

  const isSuccess = tone === "success";

  return (
    <View
      testID={testID}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[
        styles.container,
        isSuccess ? styles.successContainer : styles.errorContainer,
        rowDirectionStyle(isRtl),
      ]}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.bar, isSuccess ? styles.successBar : styles.errorBar]}
      />
      <Text
        style={[
          styles.message,
          isSuccess ? styles.successText : styles.errorText,
          textDirectionStyle(isRtl),
        ]}
      >
        {t(message)}
      </Text>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: {
      alignItems: "stretch",
      gap: spacing.md,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      borderWidth: 1,
      borderRadius: radii.md,
      borderCurve: "continuous",
    },
    errorContainer: {
      backgroundColor: colors.errorBackground,
      borderColor: colors.errorBorder,
    },
    successContainer: {
      backgroundColor: colors.successBackground,
      borderColor: colors.successBorder,
    },
    bar: {
      width: 3,
      borderRadius: radii.pill,
    },
    errorBar: {
      backgroundColor: colors.error,
    },
    successBar: {
      backgroundColor: colors.success,
    },
    message: {
      ...typography.small,
      flex: 1,
    },
    errorText: {
      color: colors.error,
    },
    successText: {
      color: colors.success,
    },
  });
}
