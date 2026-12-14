import type { PropsWithChildren, ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Brand } from "../../../components/Brand";
import {
  rowDirectionStyle,
  textDirectionStyle,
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
import { useThemedStyles } from "../../../theme/ThemeProvider";
import { LanguageSwitch } from "./LanguageSwitch";

interface AuthScreenProps extends PropsWithChildren {
  title: string;
  subtitle?: string;
  footer?: ReactNode;
  testID?: string;
}

export function AuthScreen({
  title,
  subtitle,
  footer,
  testID = "auth-screen",
  children,
}: AuthScreenProps) {
  const styles = useThemedStyles(createStyles);

  const { isRtl } = useI18n();
  const insets = useSafeAreaInsets();

  return (
    <KeyboardAvoidingView
      testID={`${testID}-root`}
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        testID={testID}
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + spacing.xxl,
            paddingBottom: insets.bottom + spacing.xxxl,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.inner}>
          <View style={[styles.topBar, rowDirectionStyle(isRtl)]}>
            <Brand />
            <LanguageSwitch />
          </View>

          <View style={styles.card}>
            <View style={styles.header}>
              <Text style={[styles.title, textDirectionStyle(isRtl)]}>
                {title}
              </Text>
              {subtitle ? (
                <Text style={[styles.subtitle, textDirectionStyle(isRtl)]}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            {children}
            {footer}
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.background,
    },
    scroll: {
      flex: 1,
    },
    content: {
      flexGrow: 1,
      justifyContent: "center",
      paddingHorizontal: spacing.xl,
    },
    inner: {
      width: "100%",
      maxWidth: layout.maxContentWidth,
      alignSelf: "center",
      gap: spacing.xxl,
    },
    topBar: {
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.md,
      paddingHorizontal: spacing.xs,
    },
    card: {
      gap: spacing.xl,
      padding: spacing.xxl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.xxl,
      borderCurve: "continuous",
      boxShadow: shadows.card,
    },
    header: {
      gap: spacing.sm,
    },
    title: {
      ...typography.title,
      color: colors.foreground,
    },
    subtitle: {
      ...typography.subtitle,
      color: colors.foregroundMuted,
    },
  });
}
