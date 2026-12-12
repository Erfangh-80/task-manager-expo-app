import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "expo-router";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconButton } from "../../../components/ui/IconButton";
import {
  rowDirectionStyle,
  textDirectionStyle,
  useI18n,
} from "../../../i18n";
import { createTasksApi } from "../../tasks/api/tasks-api";
import type { Task, TaskPriority } from "../../tasks/types";
import { formatJalaliDate } from "../../tasks/jalali";
import { taskStatusLabelKey } from "../../tasks/components/TaskStatusBadge";
import { useAuth } from "../../auth/state/AuthProvider";
import { CategoriesErrorState } from "../components/CategoriesErrorState";
import { useCategory } from "../hooks/useCategory";
import {
  layout,
  radii,
  spacing,
  typography,
  type ColorTokens,
} from "../../../theme/tokens";
import { useThemedStyles, useTheme } from "../../../theme/ThemeProvider";

const PREVIEW_PAGE_SIZE = 50;

const PRIORITY_LABEL_KEY = {
  LOW: "tasks.priority.low",
  MEDIUM: "tasks.priority.medium",
  HIGH: "tasks.priority.high",
  URGENT: "tasks.priority.urgent",
} as const;

interface CategoryTasksPreviewProps {
  categoryId: string;
  reviewDeletion?: boolean;
}

export function CategoryTasksPreview({
  categoryId,
  reviewDeletion = false,
}: CategoryTasksPreviewProps) {
  const colors = useTheme().theme.colors;
  const styles = useThemedStyles(createStyles);

  const { t, isRtl, locale } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { requestWithAuth } = useAuth();
  const api = useMemo(
    () => createTasksApi(requestWithAuth),
    [requestWithAuth],
  );
  const {
    category,
    status: categoryStatus,
    reload: reloadCategory,
  } = useCategory(categoryId);

  const [items, setItems] = useState<Task[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const requestIdRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);

  const loadPage = useCallback(
    async (nextPage = 1) => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;

      if (nextPage === 1) {
        setStatus("loading");
        setLoadMoreError(false);
      } else {
        setLoadingMore(true);
        setLoadMoreError(false);
      }

      try {
        const response = await api.listCategoryTasks(
          categoryId,
          nextPage,
          PREVIEW_PAGE_SIZE,
          controller.signal,
        );

        if (requestId !== requestIdRef.current) {
          return;
        }

        setItems((current) => {
          if (nextPage === 1) {
            return response.items;
          }

          const seen = new Set(current.map((task) => task.id));
          return [
            ...current,
            ...response.items.filter((task) => !seen.has(task.id)),
          ];
        });
        setTotal(response.total);
        setPage(response.page);
        setStatus("success");
      } catch {
        if (controller.signal.aborted || requestId !== requestIdRef.current) {
          return;
        }

        if (nextPage === 1) {
          setStatus("error");
        } else {
          setLoadMoreError(true);
        }
      } finally {
        if (requestId === requestIdRef.current) {
          setLoadingMore(false);
        }
      }
    },
    [api, categoryId],
  );

  useEffect(() => {
    // The category task list is an external read; keep the latest request scoped
    // to this category and ignore any result after the screen is left.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadPage(1);

    return () => {
      requestIdRef.current += 1;
      controllerRef.current?.abort();
    };
  }, [loadPage]);

  const retry = useCallback(() => {
    void reloadCategory();
    void loadPage(1);
  }, [loadPage, reloadCategory]);

  const loadMore = useCallback(() => {
    if (!loadingMore && items.length < total) {
      void loadPage(page + 1);
    }
  }, [items.length, loadPage, loadingMore, page, total]);

  const initialLoading = status === "loading" || categoryStatus === "loading";
  const initialError = status === "error" || categoryStatus === "error";
  const warningCount = status === "success" ? total : category?.taskCount ?? 0;

  return (
    <View
      testID="category-tasks-preview"
      style={[
        styles.root,
        { paddingTop: insets.top, paddingBottom: insets.bottom },
      ]}
    >
      <View style={[styles.header, rowDirectionStyle(isRtl)]}>
        <IconButton
          name="chevron"
          direction={isRtl ? "end" : "start"}
          label={t("categories.back")}
          testID="category-tasks-back"
          onPress={() => router.back()}
        />
        <View style={styles.headerText}>
          <Text style={[styles.title, textDirectionStyle(isRtl)]}>
            {category
              ? t("categories.preview.title", { name: category.name })
              : t("categories.preview.genericTitle")}
          </Text>
          {status === "success" ? (
            <Text
              testID="category-tasks-count"
              style={[styles.count, textDirectionStyle(isRtl)]}
            >
              {t("categories.preview.count", { count: total })}
            </Text>
          ) : null}
        </View>
      </View>

      {reviewDeletion ? (
        <View
          testID="category-tasks-delete-warning"
          accessibilityRole="alert"
          style={[styles.warning, rowDirectionStyle(isRtl)]}
        >
          <Text style={[styles.warningText, textDirectionStyle(isRtl)]}>
            {t("categories.preview.deleteWarning", { count: warningCount })}
          </Text>
        </View>
      ) : null}

      {initialLoading ? (
        <View testID="category-tasks-loading" style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.stateText, textDirectionStyle(isRtl)]}>
            {t("categories.preview.loading")}
          </Text>
        </View>
      ) : initialError ? (
        <CategoriesErrorState
          title={t("categories.preview.errorTitle")}
          body={t("categories.preview.errorBody")}
          retryLabel={t("categories.preview.retry")}
          onRetry={retry}
          testID="category-tasks-error"
        />
      ) : items.length === 0 ? (
        <View testID="category-tasks-empty" style={styles.centered}>
          <Text style={[styles.emptyTitle, textDirectionStyle(isRtl)]}>
            {t("categories.preview.emptyTitle")}
          </Text>
          <Text style={[styles.stateText, textDirectionStyle(isRtl)]}>
            {t("categories.preview.emptyBody")}
          </Text>
        </View>
      ) : (
        <ScrollView
          testID="category-tasks-list"
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        >
          {items.map((task) => (
            <PreviewTaskCard
              key={task.id}
              task={task}
              locale={locale}
            />
          ))}

          {loadMoreError ? (
            <Text
              accessibilityRole="alert"
              style={[styles.loadMoreError, textDirectionStyle(isRtl)]}
            >
              {t("categories.preview.loadMoreError")}
            </Text>
          ) : null}

          {items.length < total ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: loadingMore, busy: loadingMore }}
              testID="category-tasks-load-more"
              disabled={loadingMore}
              onPress={loadMore}
              style={({ pressed }) => [
                styles.loadMore,
                pressed && !loadingMore && styles.pressed,
                loadingMore && styles.disabled,
              ]}
            >
              {loadingMore ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : null}
              <Text style={styles.loadMoreLabel}>
                {t(
                  loadingMore
                    ? "categories.preview.loading"
                    : "categories.preview.loadMore",
                )}
              </Text>
            </Pressable>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

function PreviewTaskCard({
  task,
  locale,
}: {
  task: Task;
  locale: "en" | "fa";
}) {
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();
  const dueDate = task.dueDate ? formatJalaliDate(task.dueDate, locale) : null;
  const priorityKey = PRIORITY_LABEL_KEY[task.priority as TaskPriority];
  const categoryNames = task.categories.map(({ name }) => name).join("، ");

  return (
    <View testID={`category-task-${task.id}`} style={styles.taskCard}>
      <View style={[styles.taskHeader, rowDirectionStyle(isRtl)]}>
        <Text style={[styles.taskTitle, textDirectionStyle(isRtl)]}>
          {task.title}
        </Text>
        {task.deletedAt ? (
          <Text style={[styles.trashed, textDirectionStyle(isRtl)]}>
            {t("categories.preview.trashed")}
          </Text>
        ) : null}
      </View>

      <View style={[styles.taskMeta, rowDirectionStyle(isRtl)]}>
        <Text style={[styles.metaText, textDirectionStyle(isRtl)]}>
          {t(taskStatusLabelKey(task.status))}
        </Text>
        <Text style={[styles.metaText, textDirectionStyle(isRtl)]}>
          {t(priorityKey)}
        </Text>
        <Text style={[styles.metaText, textDirectionStyle(isRtl)]}>
          {dueDate
            ? t("categories.preview.dueDate", { date: dueDate })
            : t("categories.preview.noDueDate")}
        </Text>
      </View>

      <Text style={[styles.description, textDirectionStyle(isRtl)]}>
        {task.description ?? t("categories.preview.descriptionMissing")}
      </Text>

      {categoryNames ? (
        <Text style={[styles.categoryNames, textDirectionStyle(isRtl)]}>
          {t("categories.preview.categories", { names: categoryNames })}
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
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    headerText: {
      flex: 1,
      gap: spacing.xxs,
    },
    title: {
      ...typography.title,
      color: colors.foreground,
    },
    count: {
      ...typography.small,
      color: colors.foregroundMuted,
    },
    warning: {
      alignItems: "flex-start",
      gap: spacing.sm,
      marginHorizontal: spacing.lg,
      marginBottom: spacing.md,
      padding: spacing.md,
      borderWidth: 1,
      borderColor: colors.errorBorder,
      borderRadius: radii.md,
      backgroundColor: colors.errorBackground,
    },
    warningText: {
      ...typography.body,
      fontWeight: "600",
      color: colors.error,
    },
    centered: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.md,
      padding: spacing.xl,
    },
    stateText: {
      ...typography.body,
      color: colors.foregroundMuted,
      textAlign: "center",
    },
    emptyTitle: {
      ...typography.title,
      color: colors.foreground,
      textAlign: "center",
    },
    listContent: {
      gap: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      paddingBottom: spacing.xxl,
    },
    taskCard: {
      gap: spacing.sm,
      padding: spacing.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.lg,
      borderCurve: "continuous",
    },
    taskHeader: {
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: spacing.sm,
    },
    taskTitle: {
      ...typography.body,
      flex: 1,
      fontWeight: "700",
      color: colors.foreground,
    },
    trashed: {
      ...typography.small,
      fontWeight: "700",
      color: colors.error,
    },
    taskMeta: {
      flexWrap: "wrap",
      gap: spacing.md,
    },
    metaText: {
      ...typography.small,
      fontWeight: "600",
      color: colors.primary,
    },
    description: {
      ...typography.body,
      color: colors.foregroundMuted,
    },
    categoryNames: {
      ...typography.small,
      color: colors.foregroundSubtle,
    },
    loadMore: {
      minHeight: layout.minTouchTarget,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.md,
      backgroundColor: colors.surface,
    },
    loadMoreLabel: {
      ...typography.button,
      color: colors.primary,
    },
    loadMoreError: {
      ...typography.small,
      color: colors.error,
    },
    pressed: {
      backgroundColor: colors.surfaceMuted,
    },
    disabled: {
      opacity: 0.6,
    },
  });
}
