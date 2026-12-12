import { memo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Icon } from "../../../components/ui/Icon";
import { rowDirectionStyle, textDirectionStyle, useI18n } from "../../../i18n";
import {
  radii,
  shadows,
  spacing,
  typography,
  type ColorTokens,
} from "../../../theme/tokens";
import { useThemedStyles, useTheme } from "../../../theme/ThemeProvider";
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
  const colors = useTheme().theme.colors;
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
      <View
        testID={`task-row-title-line-${task.id}`}
        style={[styles.titleLine, rowDirectionStyle(isRtl)]}
      >
        <Text
          numberOfLines={2}
          style={[styles.title, textDirectionStyle(isRtl)]}
        >
          {task.title}
        </Text>
        <TaskStatusBadge status={task.status} />
      </View>

      <View style={[styles.metaLine, rowDirectionStyle(isRtl)]}>
        <View style={[styles.metaPill, rowDirectionStyle(isRtl)]}>
          <Icon name="flag" color={colors.primary} size={14} />
          <Text style={[styles.priority, textDirectionStyle(isRtl)]}>
            {t(PRIORITY_LABEL_KEY[task.priority as TaskPriority])}
          </Text>
        </View>

        <View
          style={[
            styles.metaPill,
            rowDirectionStyle(isRtl),
            overdue && styles.overduePill,
          ]}
        >
          <Icon
            name="calendar"
            color={overdue ? colors.destructive : colors.foregroundMuted}
            size={14}
          />
          <Text
            style={[
              styles.due,
              textDirectionStyle(isRtl),
              overdue && styles.overdue,
            ]}
          >
            {task.dueDate
              ? `${overdue ? `${t("tasks.overdueLabel")} · ` : ""}${t("tasks.duePrefix", { date: dueLabel })}`
              : t("tasks.noDueDate")}
          </Text>
        </View>
      </View>

      {categories.length > 0 ? (
        <View style={[styles.categories, rowDirectionStyle(isRtl)]}>
          {categories.map((category) => (
            <View key={category.id} style={[styles.categoryChip, rowDirectionStyle(isRtl)]}>
              <View
                testID={`task-category-dot-${category.id}`}
                style={[
                  styles.categoryDot,
                  { backgroundColor: category.color ?? colors.foregroundSubtle },
                ]}
              />
              <Text
                numberOfLines={1}
                style={[styles.categoryLabel, textDirectionStyle(isRtl)]}
              >
                {category.name}
              </Text>
            </View>
          ))}
          {extraCategories > 0 ? (
            <Text style={[styles.categoryMore, textDirectionStyle(isRtl)]}>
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
      gap: spacing.md,
      paddingVertical: spacing.lg,
      paddingHorizontal: spacing.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.lg,
      borderCurve: "continuous",
      boxShadow: shadows.card,
    },
    pressed: {
      backgroundColor: colors.surfaceMuted,
    },
    titleLine: {
      alignItems: "flex-start",
      gap: spacing.sm,
    },
    title: {
      ...typography.body,
      flex: 1,
      minWidth: 0,
      fontWeight: "700",
      color: colors.foreground,
    },
    metaLine: {
      flexWrap: "wrap",
      alignItems: "center",
      gap: spacing.sm,
    },
    metaPill: {
      minHeight: 28,
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.xs,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xxs,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.pill,
      backgroundColor: colors.surfaceMuted,
    },
    overduePill: {
      borderColor: colors.destructiveBorder,
      backgroundColor: colors.destructiveBackground,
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
      color: colors.destructive,
      fontWeight: "700",
    },
    categories: {
      flexWrap: "wrap",
      alignItems: "center",
      gap: spacing.xs,
    },
    categoryChip: {
      maxWidth: 180,
      minHeight: 28,
      alignItems: "center",
      gap: spacing.xs,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xxs,
      borderRadius: radii.pill,
      backgroundColor: colors.surfaceMuted,
      borderWidth: 1,
      borderColor: colors.border,
    },
    categoryDot: {
      width: 8,
      height: 8,
      borderRadius: radii.pill,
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
