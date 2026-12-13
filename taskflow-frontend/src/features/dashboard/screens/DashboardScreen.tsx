import { useCallback, useEffect, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import {
  ActivityIndicator,
  BackHandler,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Brand } from "../../../components/Brand";
import { Icon } from "../../../components/ui/Icon";
import {
  rowDirectionStyle,
  textDirectionStyle,
  useI18n,
  type MessageKey,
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
import { LanguageSwitch } from "../../auth/components/LanguageSwitch";
import { SubmitButton } from "../../auth/components/SubmitButton";
import { useAuth } from "../../auth/state/AuthProvider";
import { TaskRow } from "../../tasks/components/TaskRow";
import type { Task } from "../../tasks/types";
import { useDashboardSummary } from "../hooks/useDashboardSummary";
import type { DashboardSummary } from "../types";

const METRICS: {
  key: "total" | "completed" | "pending" | "today" | "overdue";
  label: MessageKey;
  tone: "primary" | "success" | "warning";
}[] = [
  { key: "total", label: "dashboard.metrics.total", tone: "primary" },
  {
    key: "completed",
    label: "dashboard.metrics.completed",
    tone: "success",
  },
  { key: "pending", label: "dashboard.metrics.pending", tone: "primary" },
  { key: "today", label: "dashboard.metrics.today", tone: "primary" },
  { key: "overdue", label: "dashboard.metrics.overdue", tone: "warning" },
];

function DashboardLoading() {
  const { t, isRtl } = useI18n();
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <View testID="dashboard-loading" style={styles.centered}>
      <ActivityIndicator size="large" color={theme.colors.primary} />
      <Text style={[styles.stateLabel, textDirectionStyle(isRtl)]}>
        {t("dashboard.loading")}
      </Text>
    </View>
  );
}

function DashboardError({ onRetry }: { onRetry(): void }) {
  const { t, isRtl } = useI18n();
  const styles = useThemedStyles(createStyles);

  return (
    <View testID="dashboard-error" style={styles.centered}>
      <Text
        accessibilityRole="alert"
        style={[styles.errorTitle, textDirectionStyle(isRtl)]}
      >
        {t("dashboard.errorTitle")}
      </Text>
      <Text style={[styles.stateLabel, textDirectionStyle(isRtl)]}>
        {t("dashboard.errorBody")}
      </Text>
      <SubmitButton
        label={t("common.retry")}
        onPress={onRetry}
        testID="dashboard-error-retry"
      />
    </View>
  );
}

function DashboardMetric({
  metric,
  value,
}: {
  metric: (typeof METRICS)[number];
  value: number;
}) {
  const { t, isRtl } = useI18n();
  const colors = useTheme().theme.colors;
  const styles = useThemedStyles(createStyles);
  const valueColor =
    metric.tone === "success"
      ? colors.success
      : metric.tone === "warning"
        ? colors.destructive
        : colors.primary;

  return (
    <View
      accessible
      accessibilityLabel={`${t(metric.label)}: ${value}`}
      testID={`dashboard-metric-${metric.key}`}
      style={styles.metricCard}
    >
      <Text style={[styles.metricLabel, textDirectionStyle(isRtl)]}>
        {t(metric.label)}
      </Text>
      <Text
        testID={`dashboard-metric-${metric.key}-value`}
        style={[styles.metricValue, { color: valueColor }, textDirectionStyle(isRtl)]}
      >
        {value}
      </Text>
    </View>
  );
}

function EntryCard({
  title,
  description,
  action,
  testID,
  onPress,
}: {
  title: string;
  description: string;
  action: string;
  testID: string;
  onPress(): void;
}) {
  const colors = useTheme().theme.colors;
  const styles = useThemedStyles(createStyles);
  const { isRtl } = useI18n();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${description}`}
      accessibilityHint={action}
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => [
        styles.entryCard,
        rowDirectionStyle(isRtl),
        pressed && styles.entryCardPressed,
      ]}
    >
      <View style={styles.entryText}>
        <Text style={[styles.entryTitle, textDirectionStyle(isRtl)]}>
          {title}
        </Text>
        <Text style={[styles.entryDescription, textDirectionStyle(isRtl)]}>
          {description}
        </Text>
        <Text style={[styles.entryAction, textDirectionStyle(isRtl)]}>
          {action}
        </Text>
      </View>
      <Icon
        name="chevron"
        direction={isRtl ? "start" : "end"}
        color={colors.primary}
        size={20}
      />
    </Pressable>
  );
}

function TodayTasks({
  summary,
  timeZone,
  onTaskPress,
  onSeeAll,
  onCreateTask,
}: {
  summary: DashboardSummary;
  timeZone?: string;
  onTaskPress(id: string): void;
  onSeeAll(): void;
  onCreateTask(): void;
}) {
  const { t, isRtl } = useI18n();
  const colors = useTheme().theme.colors;
  const styles = useThemedStyles(createStyles);

  const renderTask = useCallback(
    (task: Task) => (
      <TaskRow key={task.id} task={task} timeZone={timeZone} onPress={onTaskPress} />
    ),
    [onTaskPress, timeZone],
  );

  return (
    <View style={styles.section}>
      <View style={[styles.sectionHeader, rowDirectionStyle(isRtl)]}>
        <Text style={[styles.sectionTitle, textDirectionStyle(isRtl)]}>
          {t("dashboard.today.title")}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("dashboard.seeAllTasks")}
          testID="dashboard-see-all-tasks"
          onPress={onSeeAll}
          style={({ pressed }) => [
            styles.seeAllButton,
            rowDirectionStyle(isRtl),
            pressed && styles.entryCardPressed,
          ]}
        >
          <Text style={[styles.seeAllLabel, textDirectionStyle(isRtl)]}>
            {t("dashboard.seeAllTasks")}
          </Text>
          <Icon
            name="chevron"
            direction={isRtl ? "start" : "end"}
            color={colors.primary}
            size={16}
          />
        </Pressable>
      </View>

      {summary.todayTasks.length > 0 ? (
        <View style={styles.taskList}>
          {summary.todayTasks.map(renderTask)}
        </View>
      ) : (
        <View testID="dashboard-today-empty" style={styles.emptyCard}>
          <Text style={[styles.emptyTitle, textDirectionStyle(isRtl)]}>
            {t(summary.total === 0 ? "dashboard.emptyTitle" : "dashboard.today.emptyTitle")}
          </Text>
          <Text style={[styles.entryDescription, textDirectionStyle(isRtl)]}>
            {t(summary.total === 0 ? "dashboard.emptyBody" : "dashboard.today.emptyBody")}
          </Text>
          {summary.total === 0 ? (
            <SubmitButton
              label={t("dashboard.emptyAction")}
              onPress={onCreateTask}
              testID="dashboard-empty-action"
            />
          ) : null}
        </View>
      )}
    </View>
  );
}

export function DashboardScreen() {
  const styles = useThemedStyles(createStyles);
  const { t, isRtl } = useI18n();
  const { state, logout } = useAuth();
  const { theme } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { summary, status, refresh, cancel } = useDashboardSummary();
  const displayName = state.user?.displayName?.trim() ?? "";
  const email = state.user?.email ?? "";
  const initial = Array.from(displayName)[0] ?? "";
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  const openTasks = useCallback(() => {
    router.push("/(app)/tasks");
  }, [router]);
  const openCategories = useCallback(() => {
    router.push("/(app)/categories");
  }, [router]);
  const createTask = useCallback(() => {
    router.push("/(app)/tasks/new");
  }, [router]);
  const openTask = useCallback(
    (id: string) => {
      router.push({ pathname: "/(app)/tasks/[taskId]", params: { taskId: id } });
    },
    [router],
  );

  const toggleAccountMenu = useCallback(() => {
    setAccountMenuOpen((open) => !open);
  }, []);
  const dismissAccountMenu = useCallback(() => {
    setAccountMenuOpen(false);
  }, []);
  const handleLogout = useCallback(() => {
    dismissAccountMenu();
    void logout();
  }, [dismissAccountMenu, logout]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      return cancel;
    }, [cancel, refresh]),
  );

  useEffect(() => {
    if (!accountMenuOpen) {
      return undefined;
    }

    const backSubscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        dismissAccountMenu();
        return true;
      },
    );

    if (Platform.OS !== "web" || typeof window === "undefined") {
      return () => backSubscription.remove();
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        dismissAccountMenu();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      backSubscription.remove();
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [accountMenuOpen, dismissAccountMenu]);

  return (
    <View
      testID="dashboard-screen"
      style={[styles.root, { paddingTop: insets.top }]}
    >
      <View style={[styles.topBar, rowDirectionStyle(isRtl)]}>
        <Brand />
        <View
          testID="home-header-actions"
          style={[styles.topActions, rowDirectionStyle(isRtl)]}
        >
          <LanguageSwitch />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("dashboard.accountMenu")}
            accessibilityState={{ expanded: accountMenuOpen }}
            testID="home-account-menu-trigger"
            onPress={toggleAccountMenu}
            style={({ pressed }) => [
              styles.accountMenuTrigger,
              accountMenuOpen && styles.accountMenuTriggerOpen,
              pressed && styles.accountMenuTriggerPressed,
            ]}
          >
            <Icon
              name="user"
              color={accountMenuOpen ? theme.colors.primary : theme.colors.foregroundMuted}
              size={20}
            />
          </Pressable>
        </View>
      </View>

      {summary ? (
        <ScrollView
          testID="dashboard-content"
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={status === "refreshing"}
              onRefresh={() => void refresh()}
              tintColor={theme.colors.primary}
              colors={[theme.colors.primary]}
            />
          }
        >
          <View style={styles.inner}>
            <View
              testID="dashboard-hero"
              style={[styles.hero, isRtl && styles.heroRtl]}
            >
              <Text
                testID="dashboard-greeting"
                style={[styles.title, textDirectionStyle(isRtl)]}
              >
                {displayName
                  ? t("dashboard.greeting", { name: displayName })
                  : t("auth.home.welcome")}
              </Text>
              <Text style={[styles.subtitle, textDirectionStyle(isRtl)]}>
                {t("auth.home.subtitle")}
              </Text>
            </View>

            {status === "error" ? (
              <View
                testID="dashboard-refresh-error"
                style={[styles.refreshError, rowDirectionStyle(isRtl)]}
              >
                <Text
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                  style={[styles.refreshErrorLabel, textDirectionStyle(isRtl)]}
                >
                  {t("dashboard.refreshError")}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("common.retry")}
                  testID="dashboard-refresh-retry"
                  onPress={() => void refresh()}
                  style={({ pressed }) => [
                    styles.retryButton,
                    pressed && styles.entryCardPressed,
                  ]}
                >
                  <Text style={[styles.retryLabel, textDirectionStyle(isRtl)]}>
                    {t("common.retry")}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            <View style={styles.section}>
              <Text style={[styles.sectionTitle, textDirectionStyle(isRtl)]}>
                {t("dashboard.metricsTitle")}
              </Text>
              <View
                testID="dashboard-metrics-grid"
                style={[styles.metricGrid, rowDirectionStyle(isRtl)]}
              >
                {METRICS.map((metric) => (
                  <DashboardMetric
                    key={metric.key}
                    metric={metric}
                    value={summary[metric.key]}
                  />
                ))}
              </View>
            </View>

            <TodayTasks
              summary={summary}
              timeZone={state.user?.timezone}
              onTaskPress={openTask}
              onSeeAll={openTasks}
              onCreateTask={createTask}
            />

            <EntryCard
              title={t("tasks.homeEntryTitle")}
              description={t("tasks.homeEntryDescription")}
              action={t("tasks.homeEntryAction")}
              testID="home-tasks"
              onPress={openTasks}
            />
            <EntryCard
              title={t("categories.homeEntryTitle")}
              description={t("categories.homeEntryDescription")}
              action={t("categories.homeEntryAction")}
              testID="home-categories"
              onPress={openCategories}
            />

          </View>
        </ScrollView>
      ) : status === "error" ? (
        <DashboardError onRetry={() => void refresh()} />
      ) : (
        <DashboardLoading />
      )}

      {accountMenuOpen ? (
        <View
          accessibilityViewIsModal
          testID="home-account-menu-layer"
          style={styles.accountMenuLayer}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("dashboard.dismissAccountMenu")}
            testID="home-account-menu-dismiss"
            onPress={dismissAccountMenu}
            style={styles.accountMenuDismiss}
          />
          <View
            accessibilityRole="menu"
            accessibilityLabel={t("more.account.title")}
            testID="home-account-menu"
            style={[
              styles.accountMenu,
              {
                top: insets.top + spacing.lg + layout.minTouchTarget + spacing.sm,
                left: isRtl ? spacing.xl : undefined,
                right: isRtl ? undefined : spacing.xl,
              },
            ]}
          >
            <Text style={[styles.menuTitle, textDirectionStyle(isRtl)]}>
              {t("more.account.title")}
            </Text>
            <View style={[styles.menuIdentity, rowDirectionStyle(isRtl)]}>
              {displayName ? (
                <View
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  testID="home-account-avatar"
                  style={styles.avatar}
                >
                  <Text style={styles.avatarText}>{initial}</Text>
                </View>
              ) : null}
              <View style={styles.menuIdentityText}>
                {displayName ? (
                  <Text
                    testID="home-menu-signed-in-as"
                    style={[styles.name, textDirectionStyle(isRtl)]}
                  >
                    {t("auth.home.signedInAs", { name: displayName })}
                  </Text>
                ) : null}
                {email ? (
                  <Text
                    numberOfLines={2}
                    style={[styles.email, textDirectionStyle(isRtl)]}
                  >
                    {email}
                  </Text>
                ) : null}
              </View>
            </View>
            <View style={styles.menuDivider} />
            <Pressable
              accessibilityRole="menuitem"
              accessibilityLabel={t("auth.logout")}
              testID="home-menu-logout"
              onPress={handleLogout}
              style={({ pressed }) => [
                styles.menuLogout,
                rowDirectionStyle(isRtl),
                pressed && styles.menuLogoutPressed,
              ]}
            >
              <Icon name="logout" color={theme.colors.destructive} size={20} />
              <Text style={[styles.menuLogoutLabel, textDirectionStyle(isRtl)]}>
                {t("auth.logout")}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    root: {
      flex: 1,
      position: "relative",
      backgroundColor: colors.background,
    },
    topBar: {
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.md,
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.lg,
    },
    topActions: {
      alignItems: "center",
      gap: spacing.sm,
      flexShrink: 0,
    },
    accountMenuTrigger: {
      width: layout.minTouchTarget,
      height: layout.minTouchTarget,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.pill,
      backgroundColor: colors.surface,
    },
    accountMenuTriggerOpen: {
      borderColor: colors.primaryMuted,
      backgroundColor: colors.primarySoft,
    },
    accountMenuTriggerPressed: {
      opacity: 0.76,
    },
    content: {
      flexGrow: 1,
      paddingHorizontal: spacing.xl,
      paddingBottom: spacing.xxxl,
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
    heroRtl: {
      alignItems: "flex-end",
    },
    title: {
      ...typography.title,
      color: colors.foreground,
    },
    subtitle: {
      ...typography.subtitle,
      color: colors.foregroundMuted,
    },
    centered: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.md,
      padding: spacing.xl,
    },
    stateLabel: {
      ...typography.body,
      color: colors.foregroundMuted,
      textAlign: "center",
    },
    errorTitle: {
      ...typography.h3,
      color: colors.destructive,
      textAlign: "center",
    },
    section: {
      gap: spacing.md,
    },
    sectionHeader: {
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.sm,
    },
    sectionTitle: {
      ...typography.h3,
      color: colors.foreground,
    },
    metricGrid: {
      flexWrap: "wrap",
      gap: spacing.sm,
    },
    metricCard: {
      flexGrow: 1,
      flexBasis: "46%",
      minWidth: 132,
      minHeight: 88,
      justifyContent: "space-between",
      gap: spacing.sm,
      padding: spacing.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.lg,
      borderCurve: "continuous",
    },
    metricLabel: {
      ...typography.small,
      color: colors.foregroundMuted,
      fontWeight: "600",
    },
    metricValue: {
      ...typography.h2,
      fontVariant: ["tabular-nums"],
    },
    taskList: {
      gap: spacing.sm,
    },
    seeAllButton: {
      minHeight: layout.minTouchTarget,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.xs,
      paddingHorizontal: spacing.xs,
      borderRadius: radii.md,
    },
    seeAllLabel: {
      ...typography.small,
      color: colors.primary,
      fontWeight: "700",
    },
    emptyCard: {
      gap: spacing.sm,
      padding: spacing.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.lg,
      borderCurve: "continuous",
    },
    emptyTitle: {
      ...typography.body,
      color: colors.foreground,
      fontWeight: "700",
    },
    entryCard: {
      minHeight: layout.minTouchTarget,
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
    entryCardPressed: {
      backgroundColor: colors.surfaceMuted,
    },
    entryText: {
      flex: 1,
      gap: spacing.xs,
    },
    entryTitle: {
      ...typography.body,
      fontWeight: "700",
      color: colors.foreground,
    },
    entryDescription: {
      ...typography.small,
      color: colors.foregroundMuted,
    },
    entryAction: {
      ...typography.small,
      fontWeight: "700",
      color: colors.primary,
    },
    refreshError: {
      alignItems: "center",
      flexWrap: "wrap",
      justifyContent: "space-between",
      gap: spacing.sm,
      padding: spacing.md,
      backgroundColor: colors.destructiveBackground,
      borderWidth: 1,
      borderColor: colors.destructiveBorder,
      borderRadius: radii.md,
    },
    refreshErrorLabel: {
      ...typography.small,
      flex: 1,
      color: colors.destructive,
    },
    retryButton: {
      minHeight: layout.minTouchTarget,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: spacing.md,
      borderRadius: radii.sm,
    },
    retryLabel: {
      ...typography.label,
      color: colors.destructive,
    },
    accountMenuLayer: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      zIndex: 100,
      elevation: 100,
    },
    accountMenuDismiss: {
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: "transparent",
    },
    accountMenu: {
      position: "absolute",
      width: 280,
      gap: spacing.md,
      padding: spacing.lg,
      backgroundColor: colors.surfaceElevated,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.xxl,
      borderCurve: "continuous",
      boxShadow: shadows.elevated,
      zIndex: 1,
      elevation: 2,
    },
    menuTitle: {
      ...typography.label,
      color: colors.foregroundMuted,
    },
    menuIdentity: {
      alignItems: "center",
      gap: spacing.md,
    },
    menuIdentityText: {
      flex: 1,
      minWidth: 0,
      gap: spacing.xs,
    },
    menuDivider: {
      height: 1,
      backgroundColor: colors.border,
    },
    menuLogout: {
      minHeight: layout.minTouchTarget,
      alignItems: "center",
      gap: spacing.sm,
      paddingHorizontal: spacing.sm,
      borderRadius: radii.md,
    },
    menuLogoutPressed: {
      backgroundColor: colors.surfaceMuted,
    },
    menuLogoutLabel: {
      ...typography.label,
      fontWeight: "700",
      color: colors.destructive,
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
