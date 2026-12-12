import { useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Brand } from "../../../components/Brand";
import { Icon } from "../../../components/ui/Icon";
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
import { useTheme, useThemedStyles } from "../../../theme/ThemeProvider";
import { LanguageSwitch } from "../components/LanguageSwitch";
import { SubmitButton } from "../components/SubmitButton";
import { useAuth } from "../state/AuthProvider";

export function HomeScreen() {
  const colors = useTheme().theme.colors;
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();
  const { state, logout } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const name = state.user?.displayName ?? state.user?.email ?? "";
  const email = state.user?.email ?? "";
  const initial = name.trim().charAt(0) || "T";

  return (
    <View
      style={[
        styles.root,
        { paddingTop: insets.top },
      ]}
    >
      <View style={[styles.topBar, rowDirectionStyle(isRtl)]}>
        <Brand />
        <LanguageSwitch />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.inner}>
          <View style={styles.hero}>
            <Text style={[styles.title, textDirectionStyle(isRtl)]}>
              {t("auth.home.welcome")}
            </Text>
            <Text style={[styles.subtitle, textDirectionStyle(isRtl)]}>
              {t("auth.home.subtitle")}
            </Text>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t("tasks.homeEntryTitle")}. ${t(
              "tasks.homeEntryDescription",
            )}`}
            accessibilityHint={t("tasks.homeEntryAction")}
            testID="home-tasks"
            onPress={() => router.push("/(app)/tasks")}
            style={({ pressed }) => [
              styles.categoriesCard,
              rowDirectionStyle(isRtl),
              pressed && styles.categoriesCardPressed,
            ]}
          >
            <View style={styles.categoriesText}>
              <Text style={[styles.categoriesTitle, textDirectionStyle(isRtl)]}>
                {t("tasks.homeEntryTitle")}
              </Text>
              <Text
                style={[
                  styles.categoriesDescription,
                  textDirectionStyle(isRtl),
                ]}
              >
                {t("tasks.homeEntryDescription")}
              </Text>
              <Text style={[styles.categoriesAction, textDirectionStyle(isRtl)]}>
                {t("tasks.homeEntryAction")}
              </Text>
            </View>
            <Icon
              name="chevron"
              direction={isRtl ? "start" : "end"}
              color={colors.primary}
              size={20}
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t("categories.homeEntryTitle")}. ${t(
              "categories.homeEntryDescription",
            )}`}
            accessibilityHint={t("categories.homeEntryAction")}
            testID="home-categories"
            onPress={() => router.push("/(app)/categories")}
            style={({ pressed }) => [
              styles.categoriesCard,
              rowDirectionStyle(isRtl),
              pressed && styles.categoriesCardPressed,
            ]}
          >
            <View style={styles.categoriesText}>
              <Text style={[styles.categoriesTitle, textDirectionStyle(isRtl)]}>
                {t("categories.homeEntryTitle")}
              </Text>
              <Text
                style={[
                  styles.categoriesDescription,
                  textDirectionStyle(isRtl),
                ]}
              >
                {t("categories.homeEntryDescription")}
              </Text>
              <Text style={[styles.categoriesAction, textDirectionStyle(isRtl)]}>
                {t("categories.homeEntryAction")}
              </Text>
            </View>
            <Icon
              name="chevron"
              direction={isRtl ? "start" : "end"}
              color={colors.primary}
              size={20}
            />
          </Pressable>

          <View style={styles.accountCard}>
            <View style={[styles.identity, rowDirectionStyle(isRtl)]}>
              <View
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={styles.avatar}
              >
                <Text style={styles.avatarText}>{initial}</Text>
              </View>
              <View style={styles.identityText}>
                {name ? (
                  <Text
                    testID="home-signed-in-as"
                    style={[styles.name, textDirectionStyle(isRtl)]}
                  >
                    {t("auth.home.signedInAs", { name })}
                  </Text>
                ) : null}
                {email ? (
                  <Text style={[styles.email, textDirectionStyle(isRtl)]}>
                    {email}
                  </Text>
                ) : null}
              </View>
            </View>

            <SubmitButton
              label={t("auth.logout")}
              onPress={() => void logout()}
              variant="secondary"
              testID="home-logout"
            />
          </View>
        </View>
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
    topBar: {
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.md,
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.lg,
    },
    content: {
      flexGrow: 1,
      justifyContent: "center",
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.xxxl,
    },
    inner: {
      width: "100%",
      maxWidth: layout.maxContentWidth,
      alignSelf: "center",
      gap: spacing.xxl,
    },
    hero: {
      gap: spacing.sm,
      alignItems: "flex-start",
    },
    title: {
      ...typography.title,
      color: colors.foreground,
    },
    subtitle: {
      ...typography.subtitle,
      color: colors.foregroundMuted,
    },
    categoriesCard: {
      alignItems: "center",
      gap: spacing.lg,
      padding: spacing.xxl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.primaryMuted,
      borderRadius: radii.xxl,
      borderCurve: "continuous",
      boxShadow: shadows.card,
    },
    categoriesCardPressed: {
      backgroundColor: colors.surfaceMuted,
    },
    categoriesText: {
      flex: 1,
      gap: spacing.xs,
    },
    categoriesTitle: {
      ...typography.body,
      fontWeight: "700",
      color: colors.foreground,
    },
    categoriesDescription: {
      ...typography.small,
      color: colors.foregroundMuted,
    },
    categoriesAction: {
      ...typography.small,
      fontWeight: "700",
      color: colors.primary,
    },
    accountCard: {
      gap: spacing.xxl,
      padding: spacing.xxl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.xxl,
      borderCurve: "continuous",
      boxShadow: shadows.card,
    },
    identity: {
      alignItems: "center",
      gap: spacing.lg,
    },
    avatar: {
      width: 48,
      height: 48,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radii.pill,
      backgroundColor: colors.primarySoft,
    },
    avatarText: {
      color: colors.primary,
      fontSize: 20,
      fontWeight: "800",
    },
    identityText: {
      flex: 1,
      gap: spacing.xs,
    },
    name: {
      ...typography.body,
      fontWeight: "700",
      color: colors.foreground,
    },
    email: {
      ...typography.small,
      color: colors.foregroundMuted,
    },
  });
}
