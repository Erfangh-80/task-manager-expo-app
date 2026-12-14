import type { ReactNode } from "react";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SubmitButton } from "../components/SubmitButton";
import { useAuth } from "../state/AuthProvider";
import {
  rowDirectionStyle,
  textDirectionStyle,
  useI18n,
  type Locale,
  type MessageKey,
} from "../../../i18n";
import {
  layout,
  radii,
  spacing,
  typography,
  type ColorTokens,
  type ThemeMode,
} from "../../../theme/tokens";
import { useTheme, useThemedStyles } from "../../../theme/ThemeProvider";

const LANGUAGE_OPTIONS: { value: Locale; label: MessageKey }[] = [
  { value: "fa", label: "language.persian" },
  { value: "en", label: "language.english" },
];

const THEME_OPTIONS: { value: ThemeMode; label: MessageKey }[] = [
  { value: "system", label: "more.theme.system" },
  { value: "light", label: "more.theme.light" },
  { value: "dark", label: "more.theme.dark" },
];

function PreferenceSection({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  const { isRtl } = useI18n();
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, textDirectionStyle(isRtl)]}>
          {title}
        </Text>
        <Text style={[styles.sectionDescription, textDirectionStyle(isRtl)]}>
          {description}
        </Text>
      </View>
      {children}
    </View>
  );
}

export function MoreScreen() {
  const { t, locale, setLocale, isRtl } = useI18n();
  const { mode, setMode } = useTheme();
  const { logout, state } = useAuth();
  const router = useRouter();
  const displayName = state.user?.displayName?.trim() ?? "";
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles(createStyles);

  return (
    <View
      testID="more-screen"
      style={[styles.root, { paddingTop: insets.top }]}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: spacing.xxxl },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text style={[styles.title, textDirectionStyle(isRtl)]}>
            {t("more.title")}
          </Text>
          <Text style={[styles.subtitle, textDirectionStyle(isRtl)]}>
            {t("more.subtitle")}
          </Text>
        </View>

        <PreferenceSection
          title={t("more.language.title")}
          description={t("more.language.description")}
        >
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel={t("more.language.title")}
            style={[styles.options, rowDirectionStyle(isRtl)]}
          >
            {LANGUAGE_OPTIONS.map((option) => {
              const selected = locale === option.value;

              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityLabel={t(option.label)}
                  accessibilityState={{ selected }}
                  testID={`language-option-${option.value}`}
                  onPress={() => setLocale(option.value)}
                  style={({ pressed }) => [
                    styles.option,
                    selected && styles.optionSelected,
                    pressed && styles.optionPressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.optionLabel,
                      selected && styles.optionLabelSelected,
                    ]}
                  >
                    {t(option.label)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </PreferenceSection>

        <PreferenceSection
          title={t("more.theme.title")}
          description={t("more.theme.description")}
        >
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel={t("more.theme.title")}
            style={[styles.options, rowDirectionStyle(isRtl)]}
          >
            {THEME_OPTIONS.map((option) => {
              const selected = mode === option.value;

              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityLabel={t(option.label)}
                  accessibilityState={{ selected }}
                  testID={`theme-option-${option.value}`}
                  onPress={() => setMode(option.value)}
                  style={({ pressed }) => [
                    styles.option,
                    selected && styles.optionSelected,
                    pressed && styles.optionPressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.optionLabel,
                      selected && styles.optionLabelSelected,
                    ]}
                  >
                    {t(option.label)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </PreferenceSection>

        <PreferenceSection
          title={t("more.notifications.title")}
          description={t("more.notifications.description")}
        >
          <SubmitButton
            label={t("notifications.inbox.title")}
            onPress={() => router.push("/(app)/more/notifications-inbox")}
            variant="secondary"
            testID="more-notification-inbox"
          />
          <SubmitButton
            label={t("notifications.settings.title")}
            onPress={() => router.push("/(app)/more/notifications")}
            variant="secondary"
            testID="more-notification-settings"
          />
        </PreferenceSection>

        <PreferenceSection
          title={t("more.account.title")}
          description={state.user?.email ?? ""}
        >
          {displayName ? (
            <Text
              testID="more-account-display-name"
              style={[styles.accountName, textDirectionStyle(isRtl)]}
            >
              {displayName}
            </Text>
          ) : null}
          <SubmitButton
            label={t("more.changePassword")}
            onPress={() => router.push("/(app)/more/change-password")}
            variant="secondary"
            testID="more-change-password"
          />
          <SubmitButton
            label={t("more.sessions")}
            onPress={() => router.push("/(app)/more/sessions")}
            variant="secondary"
            testID="more-sessions"
          />
          <SubmitButton
            label={t("more.logout")}
            onPress={() => void logout()}
            variant="secondary"
            testID="more-logout"
          />
        </PreferenceSection>
      </ScrollView>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      flexGrow: 1,
      gap: spacing.xl,
      paddingHorizontal: spacing.xl,
      paddingTop: spacing.xl,
    },
    header: {
      gap: spacing.xs,
      paddingBottom: spacing.xs,
    },
    title: {
      ...typography.title,
      color: colors.foreground,
    },
    subtitle: {
      ...typography.body,
      color: colors.foregroundMuted,
    },
    section: {
      gap: spacing.lg,
      padding: spacing.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.xl,
      borderCurve: "continuous",
    },
    sectionHeader: {
      gap: spacing.xs,
    },
    sectionTitle: {
      ...typography.h3,
      color: colors.foreground,
    },
    sectionDescription: {
      ...typography.bodySmall,
      color: colors.foregroundMuted,
    },
    accountName: {
      ...typography.body,
      fontWeight: "700",
      color: colors.foreground,
    },
    options: {
      flexWrap: "wrap",
      gap: spacing.sm,
    },
    option: {
      minHeight: layout.minTouchTarget,
      flexGrow: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: spacing.lg,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.md,
      backgroundColor: colors.surfaceMuted,
    },
    optionSelected: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    optionPressed: {
      opacity: 0.78,
    },
    optionLabel: {
      ...typography.label,
      color: colors.foregroundMuted,
    },
    optionLabelSelected: {
      color: colors.primary,
      fontWeight: "700",
    },
  });
}
