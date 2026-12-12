import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { textDirectionStyle, useI18n } from "../i18n";
import { colors, spacing, typography } from "../theme/tokens";
import { Brand } from "./Brand";

export function LoadingScreen() {
  const { t, isRtl } = useI18n();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.container,
        { paddingTop: insets.top, paddingBottom: insets.bottom },
      ]}
    >
      <Brand />
      <ActivityIndicator
        accessibilityLabel={t("common.loading")}
        size="large"
        color={colors.primary}
      />
      <Text style={[styles.label, textDirectionStyle(isRtl)]}>
        {t("common.loading")}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.lg,
    paddingHorizontal: spacing.xxl,
    backgroundColor: colors.background,
  },
  label: {
    ...typography.small,
    color: colors.foregroundMuted,
  },
});
