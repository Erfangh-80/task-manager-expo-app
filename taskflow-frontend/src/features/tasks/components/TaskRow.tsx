import { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { rowDirectionStyle, textDirectionStyle, useI18n } from "../../../i18n";
import { radii, spacing, typography, type ColorTokens } from "../../../theme/tokens";
import { useThemedStyles } from "../../../theme/ThemeProvider";
import { formatJalaliDate, todayGregorianDateOnly } from "../jalali";
import type { Task, TaskPriority } from "../types";
import { TaskStatusBadge, taskStatusLabelKey } from "./TaskStatusBadge";

const PRIORITY_LABEL_KEY = {
  LOW: "tasks.priority.low",
  MEDIUM: "tasks.priority.medium",
  HIGH: "tasks.priority.high",
  URGENT: "tasks.priority.urgent",
} as const;

interface TaskRowProps {
  task: Task;
  timeZone?: string;
  onPress(id: string): void;
}

export const TaskRow = memo(function TaskRow({
  task,
  timeZone,
  onPress,
}: TaskRowProps) {
  const styles = useThemedStyles(createStyles);

  const { t, isRtl, locale } = useI18n();
  const accountToday = timeZone
    ? todayGregorianDateOnly(new Date(), timeZone)
    : "";
  const overdue =
    accountToday.length > 0 &&
    task.dueDate !== null &&
    task.status !== "DONE" &&
    task.dueDate < accountToday;
  const dueLabel = task.dueDate ? formatJalaliDate(task.dueDate, locale) : "";
  const categories = task.categories.slice(0, 2);
  const extraCategories = task.categories.length - categories.length;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("tasks.rowLabel", {
        title: task.title,
        status: t(taskStatusLabelKey(task.status)),
      })}
      accessibilityHint={t("tasks.rowHint")}
      testID={`task-row-${task.id}`}
      onPress={() => onPress(task.id)}
      style={({ pressed }) => [
        styles.row,
        pressed && styles.pressed,
      ]}
    >
      <Text
        numberOfLines={2}
        style={[styles.title, textDirectionStyle(isRtl)]}
      >
        {task.title}
      </Text>
      <TaskStatusBadge status={task.status} />

      <View style={[styles.metaLine, rowDirectionStyle(isRtl)]}>
        <Text style={[styles.priority, textDirectionStyle(isRtl)]}>
          {t(PRIORITY_LABEL_KEY[task.priority as TaskPriority])}
        </Text>

        {task.dueDate ? (
          <Text
            style={[
              styles.due,
              textDirectionStyle(isRtl),
              overdue && styles.overdue,
            ]}
          >
            {overdue ? `${t("tasks.overdueLabel")} · ` : ""}
            {t("tasks.duePrefix", { date: dueLabel })}
          </Text>
        ) : (
          <Text style={[styles.due, textDirectionStyle(isRtl)]}>
            {t("tasks.noDueDate")}
          </Text>
        )}
      </View>

      {categories.length > 0 ? (
        <View style={[styles.categories, rowDirectionStyle(isRtl)]}>
          {categories.map((category) => (
            <View key={category.id} style={styles.categoryChip}>
              <Text
                numberOfLines={1}
                style={[styles.categoryLabel, textDirectionStyle(isRtl)]}
              >
                {category.name}
              </Text>
            </View>
          ))}
          {extraCategories > 0 ? (
            <Text style={styles.categoryMore}>
              {t("tasks.categoriesMore", { count: extraCategories })}
            </Text>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );
});

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    row: {
      gap: spacing.sm,
      paddingVertical: spacing.lg,
      paddingHorizontal: spacing.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.lg,
      borderCurve: "continuous",
    },
    pressed: {
      backgroundColor: colors.surfaceMuted,
    },
    title: {
      ...typography.body,
      flex: 1,
      fontWeight: "700",
      color: colors.foreground,
    },
    metaLine: {
      flexWrap: "wrap",
      alignItems: "center",
      gap: spacing.sm,
    },
    priority: {
      ...typography.small,
      fontWeight: "700",
      color: colors.primary,
    },
    due: {
      ...typography.small,
      color: colors.foregroundMuted,
    },
    overdue: {
      color: colors.error,
      fontWeight: "700",
    },
    categories: {
      flexWrap: "wrap",
      alignItems: "center",
      gap: spacing.xs,
    },
    categoryChip: {
      maxWidth: 140,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xxs,
      borderRadius: radii.pill,
      backgroundColor: colors.surfaceMuted,
      borderWidth: 1,
      borderColor: colors.border,
    },
    categoryLabel: {
      ...typography.small,
      color: colors.foregroundMuted,
    },
    categoryMore: {
      ...typography.small,
      color: colors.foregroundSubtle,
    },
  });
}
