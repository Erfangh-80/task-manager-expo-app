import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import type { MessageKey } from "../../../i18n";
import {
  inputDirectionStyle,
  rowDirectionStyle,
  textDirectionStyle,
  useI18n,
} from "../../../i18n";
import {
  layout,
  radii,
  spacing,
  typography,
  type ColorTokens,
} from "../../../theme/tokens";
import { useThemedStyles, useTheme } from "../../../theme/ThemeProvider";
import { SubmitButton } from "../../auth/components/SubmitButton";
import type { Category } from "../../categories/types";
import type { CategoryOptionsStatus } from "../hooks/useCategoryOptions";
import type { TaskPriority, TaskSort, TaskStatus } from "../types";

const STATUS_OPTIONS: { value: TaskStatus | null; key: MessageKey }[] = [
  { value: null, key: "tasks.status.all" },
  { value: "TODO", key: "tasks.status.todo" },
  { value: "IN_PROGRESS", key: "tasks.status.inProgress" },
  { value: "DONE", key: "tasks.status.done" },
];

const PRIORITY_OPTIONS: { value: TaskPriority | null; key: MessageKey }[] = [
    { value: null, key: "tasks.priority.any" },
    { value: "LOW", key: "tasks.priority.low" },
    { value: "MEDIUM", key: "tasks.priority.medium" },
    { value: "HIGH", key: "tasks.priority.high" },
    { value: "URGENT", key: "tasks.priority.urgent" },
  ];

interface ChipProps {
  label: string;
  selected: boolean;
  onPress(): void;
  testID: string;
}

function Chip({ label, selected, onPress, testID }: ChipProps) {
  const styles = useThemedStyles(createStyles);

  const { isRtl } = useI18n();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        selected && styles.chipSelected,
        pressed && styles.chipPressed,
      ]}
    >
      <Text
        style={[
          styles.chipLabel,
          textDirectionStyle(isRtl),
          selected && styles.chipLabelSelected,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

interface TaskFiltersProps {
  searchText: string;
  onSearchChange(value: string): void;
  onSearchClear(): void;
  status: TaskStatus | null;
  onStatusChange(value: TaskStatus | null): void;
  priority: TaskPriority | null;
  onPriorityChange(value: TaskPriority | null): void;
  categoryId: string | null;
  categories: Category[];
  categoriesStatus: CategoryOptionsStatus;
  onCategoryChange(value: string | null): void;
  onRetryCategories(): void;
  dueDate: string;
  dueFrom: string;
  dueTo: string;
  dateError?: MessageKey | null;
  onDueDateChange(value: string): void;
  onDueFromChange(value: string): void;
  onDueToChange(value: string): void;
  today: boolean;
  overdue: boolean;
  onTodayToggle(): void;
  onOverdueToggle(): void;
  sort: TaskSort;
  onSortCycle(): void;
  onClearAll(): void;
  testID?: string;
}

export function TaskFilters({
  searchText,
  onSearchChange,
  onSearchClear,
  status,
  onStatusChange,
  priority,
  onPriorityChange,
  categoryId,
  categories,
  categoriesStatus,
  onCategoryChange,
  onRetryCategories,
  dueDate,
  dueFrom,
  dueTo,
  dateError,
  onDueDateChange,
  onDueFromChange,
  onDueToChange,
  today,
  overdue,
  onTodayToggle,
  onOverdueToggle,
  sort,
  onSortCycle,
  onClearAll,
  testID = "tasks-filters",
}: TaskFiltersProps) {
  const colors = useTheme().theme.colors;
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();
  const hasAdvancedFilters =
    categoryId !== null ||
    dueDate.trim().length > 0 ||
    dueFrom.trim().length > 0 ||
    dueTo.trim().length > 0 ||
    today ||
    overdue ||
    sort !== "default";
  const hasActiveFilters =
    searchText.trim().length > 0 ||
    status !== null ||
    priority !== null ||
    hasAdvancedFilters;
  const [advancedExpanded, setAdvancedExpanded] =
    useState(hasAdvancedFilters);
  const sortField = sort.startsWith("-") ? sort.slice(1) : sort;
  const sortFieldLabel =
    sortField === "dueDate"
      ? t("tasks.sort.dueDate")
      : sortField === "createdAt"
        ? t("tasks.sort.createdAt")
        : sortField === "updatedAt"
          ? t("tasks.sort.updatedAt")
          : sortField === "title"
            ? t("tasks.sort.title")
            : t("tasks.sort.default");
  const sortLabel =
    sort === "default"
      ? t("tasks.sort.default")
      : `${sortFieldLabel} · ${t(
          sort.startsWith("-")
            ? "tasks.sort.descending"
            : "tasks.sort.ascending",
        )}`;

  return (
    <View testID={testID} style={styles.container}>
      <View style={[styles.searchShell, rowDirectionStyle(isRtl)]}>
        <TextInput
          testID="tasks-search"
          value={searchText}
          onChangeText={onSearchChange}
          placeholder={t("tasks.searchPlaceholder")}
          placeholderTextColor={colors.foregroundSubtle}
          selectionColor={colors.primary}
          accessibilityLabel={t("tasks.searchLabel")}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          returnKeyType="search"
          style={[styles.searchInput, inputDirectionStyle(isRtl)]}
        />
        {searchText ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("tasks.searchClear")}
            testID="tasks-search-clear"
            hitSlop={8}
            onPress={onSearchClear}
            style={({ pressed }) => [
              styles.clearButton,
              pressed && styles.chipPressed,
            ]}
          >
            <Text style={styles.clearLabel}>×</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.group}>
        <Text style={[styles.groupLabel, textDirectionStyle(isRtl)]}>
          {t("tasks.statusLabel")}
        </Text>
        <View style={[styles.chipRow, rowDirectionStyle(isRtl)]}>
          {STATUS_OPTIONS.map((option) => (
            <Chip
              key={option.key}
              label={t(option.key)}
              selected={status === option.value}
              onPress={() => onStatusChange(option.value)}
              testID={`tasks-status-${option.value ?? "all"}`}
            />
          ))}
        </View>
      </View>

      <View style={styles.group}>
        <Text style={[styles.groupLabel, textDirectionStyle(isRtl)]}>
          {t("tasks.priorityLabel")}
        </Text>
        <View style={[styles.chipRow, rowDirectionStyle(isRtl)]}>
          {PRIORITY_OPTIONS.map((option) => (
            <Chip
              key={option.key}
              label={t(option.key)}
              selected={priority === option.value}
              onPress={() => onPriorityChange(option.value)}
              testID={`tasks-priority-${option.value ?? "any"}`}
            />
          ))}
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          advancedExpanded
            ? t("tasks.filters.hideAdvanced")
            : t("tasks.filters.showAdvanced")
        }
        accessibilityState={{ expanded: advancedExpanded }}
        testID="tasks-filter-advanced-toggle"
        onPress={() => setAdvancedExpanded((expanded) => !expanded)}
        style={({ pressed }) => [
          styles.advancedToggle,
          isRtl && styles.advancedToggleRtl,
          pressed && styles.chipPressed,
        ]}
      >
        <Text style={[styles.advancedToggleLabel, textDirectionStyle(isRtl)]}>
          {advancedExpanded
            ? t("tasks.filters.hideAdvanced")
            : t("tasks.filters.showAdvanced")}
        </Text>
      </Pressable>

      {advancedExpanded ? (
        <View style={styles.advancedGroups}>
          <View style={styles.group}>
            <Text style={[styles.groupLabel, textDirectionStyle(isRtl)]}>
              {t("tasks.filters.categoryLabel")}
            </Text>
            <View style={[styles.chipRow, rowDirectionStyle(isRtl)]}>
              <Chip
                label={t("tasks.filters.categoryAll")}
                selected={categoryId === null}
                onPress={() => onCategoryChange(null)}
                testID="tasks-filter-category-all"
              />
              {categories.map((category) => (
                <Chip
                  key={category.id}
                  label={category.name}
                  selected={categoryId === category.id}
                  onPress={() => onCategoryChange(category.id)}
                  testID={`tasks-filter-category-${category.id}`}
                />
              ))}
            </View>
            {categoriesStatus === "loading" ? (
              <Text style={[styles.filterHint, textDirectionStyle(isRtl)]}>
                {t("tasks.categoryOptions.loading")}
              </Text>
            ) : categoriesStatus === "error" ? (
              <View style={[styles.categoryError, rowDirectionStyle(isRtl)]}>
                <Text style={[styles.filterHint, textDirectionStyle(isRtl)]}>
                  {t("tasks.categoryOptions.error")}
                </Text>
                <SubmitButton
                  label={t("tasks.categoryOptions.retry")}
                  onPress={onRetryCategories}
                  variant="secondary"
                  testID="tasks-category-retry"
                />
              </View>
            ) : categories.length === 0 ? (
              <Text style={[styles.filterHint, textDirectionStyle(isRtl)]}>
                {t("tasks.filters.categoryEmpty")}
              </Text>
            ) : null}
          </View>

          <View style={styles.group}>
            <Text style={[styles.groupLabel, textDirectionStyle(isRtl)]}>
              {t("tasks.filters.dateLabel")}
            </Text>
            <Text style={[styles.filterHint, textDirectionStyle(isRtl)]}>
              {t("tasks.filters.dateHint")}
            </Text>
            <TextInput
              testID="tasks-filter-dueDate"
              value={dueDate}
              onChangeText={onDueDateChange}
              placeholder={t("tasks.filters.datePlaceholder")}
              placeholderTextColor={colors.foregroundSubtle}
              selectionColor={colors.primary}
              accessibilityLabel={t("tasks.filters.exactDate")}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="numbers-and-punctuation"
              returnKeyType="done"
              style={[styles.dateInput, inputDirectionStyle(isRtl, true)]}
            />
            <TextInput
              testID="tasks-filter-dueFrom"
              value={dueFrom}
              onChangeText={onDueFromChange}
              placeholder={t("tasks.filters.fromDate")}
              placeholderTextColor={colors.foregroundSubtle}
              selectionColor={colors.primary}
              accessibilityLabel={t("tasks.filters.fromDate")}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="numbers-and-punctuation"
              returnKeyType="next"
              style={[styles.dateInput, inputDirectionStyle(isRtl, true)]}
            />
            <TextInput
              testID="tasks-filter-dueTo"
              value={dueTo}
              onChangeText={onDueToChange}
              placeholder={t("tasks.filters.toDate")}
              placeholderTextColor={colors.foregroundSubtle}
              selectionColor={colors.primary}
              accessibilityLabel={t("tasks.filters.toDate")}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="numbers-and-punctuation"
              returnKeyType="done"
              style={[styles.dateInput, inputDirectionStyle(isRtl, true)]}
            />
            {dateError ? (
              <Text
                testID="tasks-filter-date-error"
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                style={[styles.filterError, textDirectionStyle(isRtl)]}
              >
                {t(dateError)}
              </Text>
            ) : null}
          </View>

          <View style={[styles.actionRow, rowDirectionStyle(isRtl)]}>
            <Chip
              label={t("tasks.filters.today")}
              selected={today}
              onPress={onTodayToggle}
              testID="tasks-filter-today"
            />
            <Chip
              label={t("tasks.filters.overdue")}
              selected={overdue}
              onPress={onOverdueToggle}
              testID="tasks-filter-overdue"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("tasks.sortLabel", { label: sortLabel })}
              testID="tasks-sort"
              onPress={onSortCycle}
              style={({ pressed }) => [
                styles.sortButton,
                pressed && styles.chipPressed,
              ]}
            >
              <Text style={[styles.sortLabel, textDirectionStyle(isRtl)]}>
                {t("tasks.sortLabel", { label: sortLabel })}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {hasActiveFilters ? (
        <View style={[styles.clearAll, isRtl && styles.clearAllRtl]}>
          <SubmitButton
            label={t("tasks.filters.clearAll")}
            onPress={onClearAll}
            variant="secondary"
            testID="tasks-clear-filters"
          />
        </View>
      ) : null}
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: {
      gap: spacing.md,
    },
    searchShell: {
      minHeight: 52,
      alignItems: "center",
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.md,
      backgroundColor: colors.surface,
      borderCurve: "continuous",
    },
    searchInput: {
      ...typography.input,
      flex: 1,
      minHeight: layout.minTouchTarget,
      paddingVertical: spacing.md,
      color: colors.foreground,
      outlineWidth: 0,
    },
    clearButton: {
      minWidth: layout.minTouchTarget,
      minHeight: layout.minTouchTarget,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radii.sm,
    },
    clearLabel: {
      fontSize: 24,
      lineHeight: 28,
      color: colors.foregroundMuted,
    },
    group: {
      gap: spacing.xs,
    },
    groupLabel: {
      ...typography.label,
      color: colors.foreground,
    },
    filterHint: {
      ...typography.small,
      color: colors.foregroundMuted,
    },
    filterError: {
      ...typography.small,
      color: colors.error,
    },
    advancedGroups: {
      gap: spacing.md,
    },
    advancedToggle: {
      minHeight: layout.minTouchTarget,
      alignSelf: "flex-start",
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: spacing.lg,
      borderWidth: 1,
      borderColor: colors.primaryMuted,
      borderRadius: radii.md,
      backgroundColor: colors.surfaceMuted,
    },
    advancedToggleRtl: {
      alignSelf: "flex-end",
    },
    advancedToggleLabel: {
      ...typography.small,
      fontWeight: "700",
      color: colors.primary,
    },
    categoryError: {
      alignItems: "center",
      flexWrap: "wrap",
      gap: spacing.sm,
    },
    dateInput: {
      ...typography.input,
      minHeight: layout.minTouchTarget,
      paddingHorizontal: spacing.lg,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.md,
      backgroundColor: colors.surface,
      color: colors.foreground,
      outlineWidth: 0,
      borderCurve: "continuous",
    },
    chipRow: {
      flexWrap: "wrap",
      gap: spacing.xs,
    },
    actionRow: {
      flexWrap: "wrap",
      alignItems: "center",
      gap: spacing.xs,
    },
    chip: {
      minHeight: layout.minTouchTarget,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: spacing.lg,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    chipSelected: {
      borderColor: colors.primaryMuted,
      backgroundColor: colors.primarySoft,
    },
    chipPressed: {
      opacity: 0.8,
    },
    chipLabel: {
      ...typography.small,
      fontWeight: "600",
      color: colors.foreground,
    },
    chipLabelSelected: {
      color: colors.primary,
    },
    sortButton: {
      minHeight: layout.minTouchTarget,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: spacing.lg,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: colors.primaryMuted,
      backgroundColor: colors.surfaceMuted,
    },
    sortLabel: {
      ...typography.small,
      fontWeight: "700",
      color: colors.primary,
    },
    clearAll: {
      alignSelf: "flex-start",
      minWidth: 180,
    },
    clearAllRtl: {
      alignSelf: "flex-end",
    },
  });
}
