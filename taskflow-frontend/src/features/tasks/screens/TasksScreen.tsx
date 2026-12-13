import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { rowDirectionStyle, textDirectionStyle, useI18n } from "../../../i18n";
import { IconButton } from "../../../components/ui/IconButton";
import { useAuth } from "../../auth/state/AuthProvider";
import {
  layout,
  radii,
  spacing,
  typography,
  type ColorTokens,
} from "../../../theme/tokens";
import { useThemedStyles, useTheme } from "../../../theme/ThemeProvider";
import type { Task } from "../types";
import { TasksEmptyState } from "../components/TasksEmptyState";
import { TasksErrorState } from "../components/TasksErrorState";
import {
  TaskFilters,
  type TaskFilterSelection,
} from "../components/TaskFilters";
import { TaskRow } from "../components/TaskRow";
import { useCategoryOptions } from "../hooks/useCategoryOptions";
import { useTasks } from "../hooks/useTasks";
const SEARCH_DEBOUNCE_MS = 300;

function Separator() {
  const styles = useThemedStyles(createStyles);

  return <View style={styles.separator} />;
}

export function TasksScreen() {
  const colors = useTheme().theme.colors;
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();
  const { state: authState } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    items,
    status,
    error,
    filters,
    total,
    isLoadingMore,
    refresh,
    loadMore,
    clearFilters,
  } = useTasks();
  const {
    items: categories,
    status: categoriesStatus,
    reload: reloadCategories,
  } = useCategoryOptions();
  const [searchText, setSearchText] = useState(filters.query);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  useEffect(() => {
    if (searchText === filters.query) {
      return;
    }

    const timer = setTimeout(() => {
      void refresh({ query: searchText });
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [filters.query, refresh, searchText]);

  const handleRowPress = useCallback(
    (id: string) => {
      router.push({
        pathname: "/(app)/tasks/[taskId]",
        params: { taskId: id },
      });
    },
    [router],
  );

  const handleAdd = useCallback(() => {
    router.push("/(app)/tasks/new");
  }, [router]);

  const handleTrash = useCallback(() => {
    router.push("/(app)/tasks/trash");
  }, [router]);

  const handleClearSearch = useCallback(() => {
    setSearchText("");
    void refresh({ query: "" });
  }, [refresh]);

  const handleApplyFilters = useCallback(
    (selection: TaskFilterSelection) => {
      void refresh({ ...selection, query: searchText });
    },
    [refresh, searchText],
  );

  const handleClearAll = useCallback(() => {
    setSearchText("");
    void clearFilters();
  }, [clearFilters]);

  const accountTimeZone = authState.user?.timezone;
  const renderItem = useCallback(
    ({ item }: { item: Task }) => (
      <TaskRow
        task={item}
        timeZone={accountTimeZone}
        onPress={handleRowPress}
      />
    ),
    [accountTimeZone, handleRowPress],
  );

  const keyExtractor = useCallback((item: Task) => item.id, []);
  const showInitialLoading = status === "loading" && items.length === 0;
  const showInitialError = status === "error" && items.length === 0;
  const hasFilters =
    filters.query.trim().length > 0 ||
    filters.status !== null ||
    filters.priority !== null ||
    filters.categoryId !== null ||
    filters.dueDate.trim().length > 0 ||
    filters.dueFrom.trim().length > 0 ||
    filters.dueTo.trim().length > 0 ||
    filters.today ||
    filters.overdue;

  return (
    <View
      testID="tasks-screen"
      style={[
        styles.root,
        { paddingTop: insets.top },
      ]}
    >
      <View style={[styles.header, rowDirectionStyle(isRtl)]}>
        <IconButton
          name="chevron"
          direction={isRtl ? "end" : "start"}
          label={t("tasks.back")}
          testID="tasks-back"
          onPress={() => router.back()}
        />

        <View style={styles.headerText}>
          <Text style={[styles.title, textDirectionStyle(isRtl)]}>
            {t("tasks.title")}
          </Text>
          <Text style={[styles.subtitle, textDirectionStyle(isRtl)]}>
            {t("tasks.subtitle")}
          </Text>
        </View>

        <IconButton
          name="trash"
          label={t("tasks.trash.title")}
          testID="tasks-trash-link"
          onPress={handleTrash}
        />

      </View>

      <View style={styles.filtersContainer}>
        <TaskFilters
          searchText={searchText}
          onSearchChange={setSearchText}
          onSearchClear={handleClearSearch}
          appliedFilters={{
            status: filters.status,
            priority: filters.priority,
            categoryId: filters.categoryId,
            dueDate: filters.dueDate,
            dueFrom: filters.dueFrom,
            dueTo: filters.dueTo,
            today: filters.today,
            overdue: filters.overdue,
            sort: filters.sort,
          }}
          categories={categories}
          categoriesStatus={categoriesStatus}
          onRetryCategories={() => void reloadCategories()}
          onApplyFilters={handleApplyFilters}
          onResetFilters={handleClearAll}
        />
      </View>

      {status === "error" && items.length > 0 ? (
        <View
          testID="tasks-refresh-error"
          style={[styles.refreshError, rowDirectionStyle(isRtl)]}
        >
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[styles.refreshErrorLabel, textDirectionStyle(isRtl)]}
          >
            {t("tasks.refreshError")}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.retry")}
            testID="tasks-refresh-error-retry"
            onPress={() => void refresh()}
            style={({ pressed }) => [
              styles.refreshErrorRetry,
              pressed && styles.iconButtonPressed,
            ]}
          >
            <Text style={[styles.refreshErrorRetryLabel, textDirectionStyle(isRtl)]}>
              {t("common.retry")}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {showInitialLoading ? (
        <View testID="tasks-loading" style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingLabel, textDirectionStyle(isRtl)]}>
            {t("tasks.loading")}
          </Text>
        </View>
      ) : showInitialError ? (
        <TasksErrorState
          title={t("tasks.errorTitle")}
          body={t("tasks.errorBody")}
          retryLabel={t("common.retry")}
          onRetry={() => void refresh()}
        />
      ) : (
        <FlatList
          testID="tasks-list"
          data={items}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          ItemSeparatorComponent={Separator}
          contentContainerStyle={[
            styles.listContent,
            items.length === 0 && styles.listContentEmpty,
          ]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              testID="tasks-refresh"
              refreshing={status === "refreshing"}
              onRefresh={() => void refresh()}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.4}
          ListHeaderComponent={
            items.length > 0 ? (
              <Text style={[styles.summary, textDirectionStyle(isRtl)]}>
                {t("tasks.summary", { shown: items.length, total })}
              </Text>
            ) : undefined
          }
          ListEmptyComponent={
            hasFilters ? (
              <TasksEmptyState
                title={t("tasks.noResultsTitle")}
                body={t("tasks.noResultsBody")}
                actionLabel={t("tasks.noResultsAction")}
                onAction={handleClearAll}
                testID="tasks-no-results"
              />
            ) : (
              <TasksEmptyState
                title={t("tasks.emptyTitle")}
                body={t("tasks.emptyBody")}
                actionLabel={t("tasks.emptyAction")}
                onAction={handleAdd}
              />
            )
          }
          ListFooterComponent={
            isLoadingMore ? (
              <View testID="tasks-load-more" style={styles.footer}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={[styles.footerLabel, textDirectionStyle(isRtl)]}>
                  {t("tasks.loadingMore")}
                </Text>
              </View>
            ) : status !== "error" && error && items.length > 0 && items.length < total ? (
              <View style={styles.footer}>
                <Text style={[styles.footerLabel, textDirectionStyle(isRtl)]}>
                  {t("tasks.loadMoreError")}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("common.retry")}
                  testID="tasks-load-more-retry"
                  onPress={() => void loadMore()}
                  style={({ pressed }) => [
                    styles.retryButton,
                    pressed && styles.iconButtonPressed,
                  ]}
                >
                  <Text style={styles.retryLabel}>{t("common.retry")}</Text>
                </Pressable>
              </View>
            ) : undefined
          }
        />
      )}

      {status === "refreshing" ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.refreshNotice, textDirectionStyle(isRtl)]}
        >
          {t("tasks.loading")}
        </Text>
      ) : null}
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      alignItems: "center",
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    headerText: {
      flex: 1,
      gap: spacing.xxs,
    },
    title: {
      ...typography.title,
      fontSize: 24,
      lineHeight: 32,
      color: colors.foreground,
    },
    subtitle: {
      ...typography.small,
      color: colors.foregroundMuted,
    },
    iconButtonPressed: {
      opacity: 0.7,
    },
    filtersContainer: {
      paddingHorizontal: spacing.xl,
      paddingBottom: spacing.md,
    },
    centered: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.md,
      padding: spacing.xl,
    },
    refreshError: {
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.md,
      marginHorizontal: spacing.xl,
      marginBottom: spacing.sm,
      padding: spacing.md,
      borderWidth: 1,
      borderColor: colors.errorBorder,
      borderRadius: radii.md,
      backgroundColor: colors.errorBackground,
    },
    refreshErrorLabel: {
      ...typography.small,
      flex: 1,
      color: colors.error,
    },
    refreshErrorRetry: {
      minHeight: layout.minTouchTarget,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: spacing.lg,
      borderRadius: radii.md,
      backgroundColor: colors.surface,
    },
    refreshErrorRetryLabel: {
      ...typography.small,
      fontWeight: "700",
      color: colors.primary,
    },
    loadingLabel: {
      ...typography.body,
      color: colors.foregroundMuted,
    },
    listContent: {
      paddingHorizontal: spacing.xl,
      paddingBottom: spacing.xxxl,
      paddingTop: spacing.sm,
    },
    listContentEmpty: {
      flexGrow: 1,
      justifyContent: "center",
    },
    summary: {
      ...typography.small,
      color: colors.foregroundMuted,
      marginBottom: spacing.sm,
    },
    separator: {
      height: spacing.md,
    },
    footer: {
      alignItems: "center",
      gap: spacing.sm,
      paddingVertical: spacing.xl,
    },
    footerLabel: {
      ...typography.small,
      color: colors.foregroundMuted,
      textAlign: "center",
    },
    retryButton: {
      minHeight: layout.minTouchTarget,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: spacing.xl,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    retryLabel: {
      ...typography.small,
      fontWeight: "700",
      color: colors.primary,
    },
    refreshNotice: {
      ...typography.small,
      paddingHorizontal: spacing.xl,
      paddingBottom: spacing.sm,
      color: colors.foregroundMuted,
    },
  });
}
