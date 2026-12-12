import { StyleSheet, Text, View } from "react-native";

import { rowDirectionStyle, useI18n } from "../i18n";
import {
  colors,
  radii,
  spacing,
  typography,
} from "../theme/tokens";

export function Brand() {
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

const styles = StyleSheet.create({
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
