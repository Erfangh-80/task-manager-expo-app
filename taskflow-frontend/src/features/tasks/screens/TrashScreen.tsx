import { useFocusEffect, useRouter } from "expo-router";
import { memo, useCallback } from "react";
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
  layout,
  radii,
  spacing,
  typography,
  type ColorTokens,
} from "../../../theme/tokens";
import { useThemedStyles, useTheme } from "../../../theme/ThemeProvider";
import { formatJalaliInstant } from "../jalali";
import { TasksEmptyState } from "../components/TasksEmptyState";
import { TasksErrorState } from "../components/TasksErrorState";
import { useTrashTasks } from "../hooks/useTrashTasks";
import type { Task } from "../types";
import { taskErrorKey } from "../error-message";

interface TrashRowProps {
  task: Task;
  onRestore(id: string): void;
  restoring: boolean;
}

const TrashRow = memo(function TrashRow({
  task,
  onRestore,
  restoring,
}: TrashRowProps) {
  const colors = useTheme().theme.colors;
  const styles = useThemedStyles(createStyles);

  const { t, isRtl, locale } = useI18n();
  const deletedLabel = task.deletedAt
    ? formatJalaliInstant(task.deletedAt, locale)
    : "";

  return (
    <View style={[styles.row, rowDirectionStyle(isRtl)]}>
      <View style={styles.rowText}>
        <Text
          numberOfLines={2}
          style={[styles.rowTitle, textDirectionStyle(isRtl)]}
        >
          {task.title}
        </Text>
        {deletedLabel ? (
          <Text style={[styles.rowMeta, textDirectionStyle(isRtl)]}>
            {t("tasks.trash.deletedPrefix", { date: deletedLabel })}
          </Text>
        ) : null}
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("tasks.trash.restore")}
        accessibilityHint={task.title}
        accessibilityState={{ disabled: restoring, busy: restoring }}
        testID={`trash-restore-${task.id}`}
        disabled={restoring}
        onPress={() => onRestore(task.id)}
        style={({ pressed }) => [
          styles.restoreButton,
          restoring && styles.disabled,
          pressed && styles.pressed,
        ]}
      >
        {restoring ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : null}
        <Text style={styles.restoreLabel}>
          {t(restoring ? "tasks.trash.restoring" : "tasks.trash.restore")}
        </Text>
      </Pressable>
    </View>
  );
});

function Separator() {
  const styles = useThemedStyles(createStyles);

  return <View style={styles.separator} />;
}

export function TrashScreen() {
  const colors = useTheme().theme.colors;
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    items,
    status,
    error,
    total,
    isLoadingMore,
    restoringId,
    restoreError,
    refresh,
    loadMore,
    restore,
  } = useTrashTasks();

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  const handleRestore = useCallback(
    (id: string) => {
      void restore(id);
    },
    [restore],
  );

  const renderItem = useCallback(
    ({ item }: { item: Task }) => (
      <TrashRow
        task={item}
        onRestore={handleRestore}
        restoring={restoringId === item.id}
      />
    ),
    [handleRestore, restoringId],
  );

  const keyExtractor = useCallback((item: Task) => item.id, []);
  const showInitialLoading = status === "loading" && items.length === 0;
  const showInitialError = status === "error" && items.length === 0;

  return (
    <View
      testID="trash-screen"
      style={[
        styles.root,
        { paddingTop: insets.top, paddingBottom: insets.bottom },
      ]}
    >
      <View style={[styles.header, rowDirectionStyle(isRtl)]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("tasks.trash.back")}
          testID="trash-back"
          hitSlop={8}
          onPress={() => router.back()}
          style={({ pressed }) => [
            styles.iconButton,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.backGlyph}>{isRtl ? "›" : "‹"}</Text>
        </Pressable>

        <View style={styles.headerText}>
          <Text style={[styles.title, textDirectionStyle(isRtl)]}>
            {t("tasks.trash.title")}
          </Text>
          <Text style={[styles.subtitle, textDirectionStyle(isRtl)]}>
            {t("tasks.trash.subtitle")}
          </Text>
        </View>
      </View>

      {restoreError ? (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={[styles.notice, styles.noticeError, textDirectionStyle(isRtl)]}
        >
          {t(taskErrorKey(restoreError))}
        </Text>
      ) : null}

      {showInitialLoading ? (
        <View testID="trash-loading" style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingLabel, textDirectionStyle(isRtl)]}>
            {t("tasks.trash.loading")}
          </Text>
        </View>
      ) : showInitialError ? (
        <TasksErrorState
          title={t("tasks.trash.errorTitle")}
          body={t("tasks.trash.errorBody")}
          retryLabel={t("common.retry")}
          onRetry={() => void refresh()}
          testID="trash-error"
        />
      ) : (
        <FlatList
          testID="trash-list"
          data={items}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          ItemSeparatorComponent={Separator}
          contentContainerStyle={[
            styles.listContent,
            items.length === 0 && styles.listContentEmpty,
          ]}
          refreshControl={
            <RefreshControl
              testID="trash-refresh"
              refreshing={status === "refreshing"}
              onRefresh={() => void refresh()}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.4}
          ListEmptyComponent={
            <TasksEmptyState
              title={t("tasks.trash.emptyTitle")}
              body={t("tasks.trash.emptyBody")}
              testID="trash-empty"
            />
          }
          ListFooterComponent={
            isLoadingMore ? (
              <View testID="trash-load-more" style={styles.footer}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={[styles.footerLabel, textDirectionStyle(isRtl)]}>
                  {t("tasks.trash.loading")}
                </Text>
              </View>
            ) : error && items.length > 0 && items.length < total ? (
              <View style={styles.footer}>
                <Text style={[styles.footerLabel, textDirectionStyle(isRtl)]}>
                  {t("tasks.trash.loadMoreError")}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("common.retry")}
                  testID="trash-load-more-retry"
                  onPress={() => void loadMore()}
                  style={({ pressed }) => [
                    styles.retryButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.retryLabel}>{t("common.retry")}</Text>
                </Pressable>
              </View>
            ) : undefined
          }
        />
      )}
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
    backGlyph: {
      fontSize: 28,
      lineHeight: 32,
      color: colors.foreground,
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
    notice: {
      ...typography.small,
      marginHorizontal: spacing.xl,
      marginBottom: spacing.sm,
      padding: spacing.md,
      borderRadius: radii.md,
      borderWidth: 1,
    },
    noticeError: {
      color: colors.error,
      backgroundColor: colors.errorBackground,
      borderColor: colors.errorBorder,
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
    row: {
      alignItems: "center",
      gap: spacing.md,
      padding: spacing.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.lg,
      borderCurve: "continuous",
    },
    rowText: {
      flex: 1,
      gap: spacing.xs,
    },
    rowTitle: {
      ...typography.body,
      fontWeight: "700",
      color: colors.foreground,
    },
    rowMeta: {
      ...typography.small,
      color: colors.foregroundMuted,
    },
    restoreButton: {
      minHeight: layout.minTouchTarget,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    restoreLabel: {
      ...typography.small,
      fontWeight: "700",
      color: colors.primary,
    },
    disabled: {
      opacity: 0.6,
    },
    pressed: {
      opacity: 0.8,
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
  });
}
