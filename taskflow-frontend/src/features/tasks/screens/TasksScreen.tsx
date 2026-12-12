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
import {
  colors,
  layout,
  radii,
  spacing,
  typography,
} from "../../../theme/tokens";
import type { Task, TaskPriority, TaskSort, TaskStatus } from "../types";
import { TasksEmptyState } from "../components/TasksEmptyState";
import { TasksErrorState } from "../components/TasksErrorState";
import { TaskFilters } from "../components/TaskFilters";
import { TaskRow } from "../components/TaskRow";
import { useTasks } from "../hooks/useTasks";

const SEARCH_DEBOUNCE_MS = 300;

const SORT_CYCLE: TaskSort[] = ["default", "dueDate", "priority", "createdAt"];

function nextSort(current: TaskSort): TaskSort {
  const index = SORT_CYCLE.indexOf(current);
  return SORT_CYCLE[(index + 1) % SORT_CYCLE.length];
}

function Separator() {
  return <View style={styles.separator} />;
}

export function TasksScreen() {
  const { t, isRtl } = useI18n();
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

  const handleStatusChange = useCallback(
    (value: TaskStatus | null) => {
      void refresh({ status: value });
    },
    [refresh],
  );

  const handlePriorityChange = useCallback(
    (value: TaskPriority | null) => {
      void refresh({ priority: value });
    },
    [refresh],
  );

  const handleTodayToggle = useCallback(() => {
    void refresh({ today: !filters.today, overdue: false });
  }, [filters.today, refresh]);

  const handleOverdueToggle = useCallback(() => {
    void refresh({ overdue: !filters.overdue, today: false });
  }, [filters.overdue, refresh]);

  const handleSortCycle = useCallback(() => {
    void refresh({ sort: nextSort(filters.sort) });
  }, [filters.sort, refresh]);

  const handleClearAll = useCallback(() => {
    setSearchText("");
    void clearFilters();
  }, [clearFilters]);

  const renderItem = useCallback(
    ({ item }: { item: Task }) => (
      <TaskRow task={item} onPress={handleRowPress} />
    ),
    [handleRowPress],
  );

  const keyExtractor = useCallback((item: Task) => item.id, []);
  const showInitialLoading = status === "loading" && items.length === 0;
  const showInitialError = status === "error" && items.length === 0;
  const hasFilters =
    filters.query.trim().length > 0 ||
    filters.status !== null ||
    filters.priority !== null ||
    filters.today ||
    filters.overdue;

  return (
    <View
      testID="tasks-screen"
      style={[
        styles.root,
        { paddingTop: insets.top, paddingBottom: insets.bottom },
      ]}
    >
      <View style={[styles.header, rowDirectionStyle(isRtl)]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("tasks.back")}
          testID="tasks-back"
          hitSlop={8}
          onPress={() => router.back()}
          style={({ pressed }) => [
            styles.iconButton,
            pressed && styles.iconButtonPressed,
          ]}
        >
          <Text style={styles.backGlyph}>{isRtl ? "›" : "‹"}</Text>
        </Pressable>

        <View style={styles.headerText}>
          <Text style={[styles.title, textDirectionStyle(isRtl)]}>
            {t("tasks.title")}
          </Text>
          <Text style={[styles.subtitle, textDirectionStyle(isRtl)]}>
            {t("tasks.subtitle")}
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("tasks.trash.title")}
          testID="tasks-trash-link"
          hitSlop={8}
          onPress={handleTrash}
          style={({ pressed }) => [
            styles.iconButton,
            pressed && styles.iconButtonPressed,
          ]}
        >
          <Text style={styles.trashGlyph}>♻</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("tasks.add")}
          testID="tasks-add"
          hitSlop={8}
          onPress={handleAdd}
          style={({ pressed }) => [
            styles.iconButton,
            styles.addButton,
            pressed && styles.iconButtonPressed,
          ]}
        >
          <Text style={styles.addGlyph}>+</Text>
        </Pressable>
      </View>

      <View style={styles.filtersContainer}>
        <TaskFilters
          searchText={searchText}
          onSearchChange={setSearchText}
          onSearchClear={handleClearSearch}
          status={filters.status}
          onStatusChange={handleStatusChange}
          priority={filters.priority}
          onPriorityChange={handlePriorityChange}
          today={filters.today}
          overdue={filters.overdue}
          onTodayToggle={handleTodayToggle}
          onOverdueToggle={handleOverdueToggle}
          sort={filters.sort}
          onSortCycle={handleSortCycle}
          onClearAll={handleClearAll}
        />
      </View>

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
            ) : error && items.length > 0 && items.length < total ? (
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

const styles = StyleSheet.create({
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
  iconButton: {
    width: layout.minTouchTarget,
    height: layout.minTouchTarget,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.md,
  },
  addButton: {
    backgroundColor: colors.primarySoft,
  },
  iconButtonPressed: {
    opacity: 0.7,
  },
  backGlyph: {
    fontSize: 28,
    lineHeight: 32,
    color: colors.foreground,
  },
  addGlyph: {
    fontSize: 26,
    lineHeight: 30,
    fontWeight: "700",
    color: colors.primary,
  },
  trashGlyph: {
    fontSize: 20,
    lineHeight: 24,
    color: colors.foregroundMuted,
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
