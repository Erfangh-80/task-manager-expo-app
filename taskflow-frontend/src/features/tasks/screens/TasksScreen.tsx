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
import type { MessageKey } from "../../../i18n";
import { useAuth } from "../../auth/state/AuthProvider";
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
import { useCategoryOptions } from "../hooks/useCategoryOptions";
import { useTasks } from "../hooks/useTasks";
import { parseJalaliDateInput } from "../jalali";

const SEARCH_DEBOUNCE_MS = 300;

const SORT_CYCLE: TaskSort[] = [
  "default",
  "dueDate",
  "-dueDate",
  "createdAt",
  "-createdAt",
  "updatedAt",
  "-updatedAt",
  "title",
  "-title",
];

function nextSort(current: TaskSort): TaskSort {
  const index = SORT_CYCLE.indexOf(current);
  return SORT_CYCLE[(index + 1) % SORT_CYCLE.length];
}

function Separator() {
  return <View style={styles.separator} />;
}

function validateDateFilters(
  dueDate: string,
  dueFrom: string,
  dueTo: string,
): MessageKey | null {
  const exactInput = dueDate.trim();
  const fromInput = dueFrom.trim();
  const toInput = dueTo.trim();
  const exact = exactInput ? parseJalaliDateInput(exactInput) : null;
  const from = fromInput ? parseJalaliDateInput(fromInput) : null;
  const to = toInput ? parseJalaliDateInput(toInput) : null;

  if (
    (exactInput && !exact) ||
    (fromInput && !from) ||
    (toInput && !to)
  ) {
    return "tasks.errors.dueDateInvalid";
  }

  if (from && to && from > to) {
    return "tasks.errors.dueRangeInvalid";
  }

  return null;
}

export function TasksScreen() {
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
  const [dueDateText, setDueDateText] = useState(filters.dueDate);
  const [dueFromText, setDueFromText] = useState(filters.dueFrom);
  const [dueToText, setDueToText] = useState(filters.dueTo);
  const [dateFilterError, setDateFilterError] = useState<MessageKey | null>(null);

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

  useEffect(() => {
    if (
      dueDateText === filters.dueDate &&
      dueFromText === filters.dueFrom &&
      dueToText === filters.dueTo
    ) {
      return;
    }

    if (validateDateFilters(dueDateText, dueFromText, dueToText)) {
      return;
    }

    const timer = setTimeout(() => {
      void refresh({
        dueDate: dueDateText,
        dueFrom: dueFromText,
        dueTo: dueToText,
      });
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [
    dueDateText,
    dueFromText,
    dueToText,
    filters.dueDate,
    filters.dueFrom,
    filters.dueTo,
    refresh,
  ]);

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

  const handleCategoryChange = useCallback(
    (value: string | null) => {
      void refresh({ categoryId: value });
    },
    [refresh],
  );

  const handleDueDateChange = useCallback(
    (value: string) => {
      setDueDateText(value);
      setDateFilterError(validateDateFilters(value, dueFromText, dueToText));
    },
    [dueFromText, dueToText],
  );

  const handleDueFromChange = useCallback(
    (value: string) => {
      setDueFromText(value);
      setDateFilterError(validateDateFilters(dueDateText, value, dueToText));
    },
    [dueDateText, dueToText],
  );

  const handleDueToChange = useCallback(
    (value: string) => {
      setDueToText(value);
      setDateFilterError(validateDateFilters(dueDateText, dueFromText, value));
    },
    [dueDateText, dueFromText],
  );

  const handleTodayToggle = useCallback(() => {
    void refresh({ today: !filters.today });
  }, [filters.today, refresh]);

  const handleOverdueToggle = useCallback(() => {
    void refresh({ overdue: !filters.overdue });
  }, [filters.overdue, refresh]);

  const handleSortCycle = useCallback(() => {
    void refresh({ sort: nextSort(filters.sort) });
  }, [filters.sort, refresh]);

  const handleClearAll = useCallback(() => {
    setSearchText("");
    setDueDateText("");
    setDueFromText("");
    setDueToText("");
    setDateFilterError(null);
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
          categoryId={filters.categoryId}
          categories={categories}
          categoriesStatus={categoriesStatus}
          onCategoryChange={handleCategoryChange}
          onRetryCategories={() => void reloadCategories()}
          dueDate={dueDateText}
          dueFrom={dueFromText}
          dueTo={dueToText}
          dateError={dateFilterError}
          onDueDateChange={handleDueDateChange}
          onDueFromChange={handleDueFromChange}
          onDueToChange={handleDueToChange}
          today={filters.today}
          overdue={filters.overdue}
          onTodayToggle={handleTodayToggle}
          onOverdueToggle={handleOverdueToggle}
          sort={filters.sort}
          onSortCycle={handleSortCycle}
          onClearAll={handleClearAll}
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
