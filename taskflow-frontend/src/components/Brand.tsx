import { StyleSheet, Text, View } from "react-native";

import { rowDirectionStyle, useI18n } from "../i18n";
import {
  radii,
  spacing,
  typography,
  type ColorTokens,
} from "../theme/tokens";
import { useThemedStyles } from "../theme/ThemeProvider";

export function Brand() {
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();

  return (
    <View style={[styles.container, rowDirectionStyle(isRtl)]}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.mark}
      >
        <Text style={styles.markText}>T</Text>
      </View>
      <Text style={styles.name}>{t("app.name")}</Text>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: {
      alignItems: "center",
      gap: spacing.sm,
    },
    mark: {
      width: 34,
      height: 34,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radii.md,
      backgroundColor: colors.primary,
      borderCurve: "continuous",
    },
    markText: {
      color: colors.onPrimary,
      fontSize: 19,
      fontWeight: "800",
    },
    name: {
      ...typography.brand,
      color: colors.foreground,
    },
  });
}
