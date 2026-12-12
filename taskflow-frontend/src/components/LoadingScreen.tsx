import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { textDirectionStyle, useI18n } from "../i18n";
import { spacing, typography, type ColorTokens } from "../theme/tokens";
import { useThemedStyles, useTheme } from "../theme/ThemeProvider";
import { Brand } from "./Brand";

export function LoadingScreen() {
  const colors = useTheme().theme.colors;
  const styles = useThemedStyles(createStyles);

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

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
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
}
