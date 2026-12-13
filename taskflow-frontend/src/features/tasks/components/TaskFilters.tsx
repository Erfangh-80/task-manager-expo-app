import { useEffect, useRef, useState } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "../../../components/ui/Icon";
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
  shadows,
  spacing,
  typography,
  type ColorTokens,
} from "../../../theme/tokens";
import { useThemedStyles, useTheme } from "../../../theme/ThemeProvider";
import { SubmitButton } from "../../auth/components/SubmitButton";
import type { Category } from "../../categories/types";
import type { CategoryOptionsStatus } from "../hooks/useCategoryOptions";
import { parseJalaliDateInput } from "../jalali";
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

const EMPTY_SELECTION: TaskFilterSelection = {
  status: null,
  priority: null,
  categoryId: null,
  dueDate: "",
  dueFrom: "",
  dueTo: "",
  today: false,
  overdue: false,
  sort: "default",
};

export interface TaskFilterSelection {
  status: TaskStatus | null;
  priority: TaskPriority | null;
  categoryId: string | null;
  dueDate: string;
  dueFrom: string;
  dueTo: string;
  today: boolean;
  overdue: boolean;
  sort: TaskSort;
}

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
  appliedFilters: TaskFilterSelection;
  categories: Category[];
  categoriesStatus: CategoryOptionsStatus;
  onRetryCategories(): void;
  onApplyFilters(filters: TaskFilterSelection): void;
  onResetFilters(): void;
  testID?: string;
}

function nextSort(current: TaskSort): TaskSort {
  const index = SORT_CYCLE.indexOf(current);
  return SORT_CYCLE[(index + 1) % SORT_CYCLE.length] ?? "default";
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

  if (exactInput && (fromInput || toInput)) {
    return "tasks.errors.dateFilterConflict";
  }

  if (from && to && from > to) {
    return "tasks.errors.dueRangeInvalid";
  }

  return null;
}

function activeFilterCount(
  query: string,
  filters: TaskFilterSelection,
): number {
  const hasDateFilter = Boolean(
    filters.dueDate.trim() || filters.dueFrom.trim() || filters.dueTo.trim(),
  );

  return (
    Number(query.trim().length > 0) +
    Number(filters.status !== null) +
    Number(filters.priority !== null) +
    Number(filters.categoryId !== null) +
    Number(hasDateFilter) +
    Number(filters.today || filters.overdue) +
    Number(filters.sort !== "default")
  );
}

function initialDraft(filters: TaskFilterSelection): TaskFilterSelection {
  return { ...filters };
}

export function TaskFilters({
  searchText,
  onSearchChange,
  onSearchClear,
  appliedFilters,
  categories,
  categoriesStatus,
  onRetryCategories,
  onApplyFilters,
  onResetFilters,
  testID = "tasks-filters",
}: TaskFiltersProps) {
  const colors = useTheme().theme.colors;
  const styles = useThemedStyles(createStyles);
  const { t, isRtl } = useI18n();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const [panelOpen, setPanelOpen] = useState(false);
  const [draft, setDraft] = useState<TaskFilterSelection>(() =>
    initialDraft(appliedFilters),
  );
  const appliedFiltersKey = JSON.stringify(appliedFilters);
  const previousAppliedFiltersKey = useRef(appliedFiltersKey);

  useEffect(() => {
    if (previousAppliedFiltersKey.current === appliedFiltersKey) {
      return;
    }

    previousAppliedFiltersKey.current = appliedFiltersKey;
    setDraft(initialDraft(appliedFilters));
  }, [appliedFilters, appliedFiltersKey]);

  const appliedCount = activeFilterCount(searchText, appliedFilters);
  const dateError = validateDateFilters(draft.dueDate, draft.dueFrom, draft.dueTo);
  const sortField = draft.sort.startsWith("-")
    ? draft.sort.slice(1)
    : draft.sort;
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
    draft.sort === "default"
      ? t("tasks.sort.default")
      : `${sortFieldLabel} · ${t(
          draft.sort.startsWith("-")
            ? "tasks.sort.descending"
            : "tasks.sort.ascending",
        )}`;

  const updateDraft = (patch: Partial<TaskFilterSelection>) => {
    setDraft((current) => ({ ...current, ...patch }));
  };

  const openPanel = () => {
    Keyboard.dismiss();
    setPanelOpen(true);
  };

  const closePanel = () => {
    Keyboard.dismiss();
    setPanelOpen(false);
  };

  const applyFilters = () => {
    if (dateError) {
      return;
    }

    onApplyFilters(draft);
    Keyboard.dismiss();
    setPanelOpen(false);
  };

  const resetFilters = () => {
    onResetFilters();
    setDraft(initialDraft(EMPTY_SELECTION));
    Keyboard.dismiss();
    setPanelOpen(false);
  };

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

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("tasks.filters.buttonLabel", {
          count: appliedCount,
        })}
        accessibilityState={{ expanded: panelOpen, selected: appliedCount > 0 }}
        testID="tasks-filter-advanced-toggle"
        onPress={panelOpen ? closePanel : openPanel}
        style={({ pressed }) => [
          styles.filterTrigger,
          appliedCount > 0 && styles.filterTriggerActive,
          pressed && styles.filterTriggerPressed,
        ]}
      >
        <View style={[styles.filterTriggerContent, rowDirectionStyle(isRtl)]}>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Icon
              name="filter"
              color={appliedCount > 0 ? colors.primary : colors.foregroundMuted}
              size={20}
            />
          </View>
          <Text
            numberOfLines={1}
            style={[
              styles.filterTriggerLabel,
              appliedCount > 0 && styles.filterTriggerLabelActive,
              textDirectionStyle(isRtl),
            ]}
          >
            {t("tasks.filters.open")}
          </Text>
          {appliedCount > 0 ? (
            <View testID="tasks-filter-count" style={styles.filterCountBadge}>
              <Text testID="tasks-filter-count-value" style={styles.filterCountLabel}>
                {appliedCount}
              </Text>
            </View>
          ) : null}
        </View>
      </Pressable>

      <Modal
        visible={panelOpen}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={closePanel}
      >
        <View
          testID="tasks-filter-sheet"
          accessibilityViewIsModal
          style={styles.modalRoot}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("tasks.filters.close")}
            testID="tasks-filter-dismiss"
            onPress={closePanel}
            style={StyleSheet.absoluteFill}
          />
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            keyboardVerticalOffset={insets.top}
            style={styles.sheetDock}
          >
            <View
              style={[
                styles.sheet,
                {
                  maxHeight: Math.min(windowHeight * 0.88, 720),
                  paddingBottom: Math.max(insets.bottom, spacing.lg),
                },
              ]}
            >
              <View style={styles.sheetHandle} />
              <View style={[styles.sheetHeader, rowDirectionStyle(isRtl)]}>
                <View style={styles.sheetHeaderText}>
                  <Text style={[styles.sheetTitle, textDirectionStyle(isRtl)]}>
                    {t("tasks.filters.panelTitle")}
                  </Text>
                  <Text style={[styles.sheetSubtitle, textDirectionStyle(isRtl)]}>
                    {t("tasks.filters.panelSubtitle")}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("tasks.filters.close")}
                  testID="tasks-filter-close"
                  onPress={closePanel}
                  style={({ pressed }) => [
                    styles.closeButton,
                    pressed && styles.chipPressed,
                  ]}
                >
                  <Icon name="close" color={colors.foreground} size={20} />
                </Pressable>
              </View>

              <ScrollView
                testID="tasks-filter-scroll"
                style={styles.sheetScroll}
                contentContainerStyle={styles.sheetScrollContent}
                showsVerticalScrollIndicator
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
                contentInsetAdjustmentBehavior="automatic"
              >
                <View style={styles.group}>
                  <Text style={[styles.groupLabel, textDirectionStyle(isRtl)]}>
                    {t("tasks.statusLabel")}
                  </Text>
                  <View style={[styles.chipRow, rowDirectionStyle(isRtl)]}>
                    {STATUS_OPTIONS.map((option) => (
                      <Chip
                        key={option.key}
                        label={t(option.key)}
                        selected={draft.status === option.value}
                        onPress={() => updateDraft({ status: option.value })}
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
                        selected={draft.priority === option.value}
                        onPress={() => updateDraft({ priority: option.value })}
                        testID={`tasks-priority-${option.value ?? "any"}`}
                      />
                    ))}
                  </View>
                </View>

                <View style={styles.group}>
                  <Text style={[styles.groupLabel, textDirectionStyle(isRtl)]}>
                    {t("tasks.filters.categoryLabel")}
                  </Text>
                  <View style={[styles.chipRow, rowDirectionStyle(isRtl)]}>
                    <Chip
                      label={t("tasks.filters.categoryAll")}
                      selected={draft.categoryId === null}
                      onPress={() => updateDraft({ categoryId: null })}
                      testID="tasks-filter-category-all"
                    />
                    {categories.map((category) => (
                      <Chip
                        key={category.id}
                        label={category.name}
                        selected={draft.categoryId === category.id}
                        onPress={() => updateDraft({ categoryId: category.id })}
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
                    value={draft.dueDate}
                    onChangeText={(value) => updateDraft({ dueDate: value })}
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
                    value={draft.dueFrom}
                    onChangeText={(value) => updateDraft({ dueFrom: value })}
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
                    value={draft.dueTo}
                    onChangeText={(value) => updateDraft({ dueTo: value })}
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

                <View style={styles.group}>
                  <Text style={[styles.groupLabel, textDirectionStyle(isRtl)]}>
                    {t("tasks.sort.groupLabel")}
                  </Text>
                  <View style={[styles.actionRow, rowDirectionStyle(isRtl)]}>
                    <Chip
                      label={t("tasks.filters.today")}
                      selected={draft.today}
                      onPress={() =>
                        updateDraft({
                          today: !draft.today,
                          overdue: draft.today ? draft.overdue : false,
                        })
                      }
                      testID="tasks-filter-today"
                    />
                    <Chip
                      label={t("tasks.filters.overdue")}
                      selected={draft.overdue}
                      onPress={() =>
                        updateDraft({
                          overdue: !draft.overdue,
                          today: draft.overdue ? draft.today : false,
                        })
                      }
                      testID="tasks-filter-overdue"
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("tasks.sortLabel", { label: sortLabel })}
                      testID="tasks-sort"
                      onPress={() => updateDraft({ sort: nextSort(draft.sort) })}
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
              </ScrollView>

              <View style={[styles.sheetActions, rowDirectionStyle(isRtl)]}>
                <SubmitButton
                  label={t("tasks.filters.reset")}
                  onPress={resetFilters}
                  variant="secondary"
                  testID="tasks-filter-reset"
                />
                <SubmitButton
                  label={t("tasks.filters.apply")}
                  onPress={applyFilters}
                  disabled={dateError !== null}
                  testID="tasks-filter-apply"
                />
              </View>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: {
      gap: spacing.sm,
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
    filterTrigger: {
      minHeight: layout.minTouchTarget,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: spacing.lg,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.md,
      backgroundColor: colors.surface,
      borderCurve: "continuous",
    },
    filterTriggerActive: {
      borderColor: colors.primaryMuted,
      backgroundColor: colors.primarySoft,
    },
    filterTriggerPressed: {
      opacity: 0.82,
    },
    filterTriggerContent: {
      alignItems: "center",
      gap: spacing.sm,
    },
    filterTriggerLabel: {
      ...typography.label,
      color: colors.primary,
    },
    filterTriggerLabelActive: {
      color: colors.foreground,
    },
    filterCountBadge: {
      minWidth: 24,
      height: 24,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: spacing.xs,
      borderRadius: radii.pill,
      backgroundColor: colors.primary,
    },
    filterCountLabel: {
      ...typography.caption,
      fontWeight: "700",
      color: colors.onPrimary,
    },
    modalRoot: {
      flex: 1,
      justifyContent: "flex-end",
      backgroundColor: colors.overlay,
    },
    sheetDock: {
      flex: 1,
      justifyContent: "flex-end",
    },
    sheet: {
      flexShrink: 1,
      gap: spacing.md,
      paddingHorizontal: spacing.xl,
      paddingTop: spacing.md,
      borderTopLeftRadius: radii.xl,
      borderTopRightRadius: radii.xl,
      borderWidth: 1,
      borderBottomWidth: 0,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      boxShadow: shadows.elevated,
    },
    sheetHandle: {
      alignSelf: "center",
      width: 36,
      height: 4,
      borderRadius: radii.pill,
      backgroundColor: colors.borderStrong,
    },
    sheetHeader: {
      alignItems: "center",
      gap: spacing.md,
    },
    sheetHeaderText: {
      flex: 1,
      gap: spacing.xxs,
    },
    sheetTitle: {
      ...typography.h3,
      color: colors.foreground,
    },
    sheetSubtitle: {
      ...typography.bodySmall,
      color: colors.foregroundMuted,
    },
    closeButton: {
      width: layout.minTouchTarget,
      height: layout.minTouchTarget,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radii.md,
      backgroundColor: colors.surfaceMuted,
    },
    sheetScroll: {
      flexShrink: 1,
    },
    sheetScrollContent: {
      gap: spacing.lg,
      paddingBottom: spacing.md,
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
      color: colors.foreground,
      fontWeight: "700",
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
    sheetActions: {
      gap: spacing.sm,
      paddingTop: spacing.md,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
  });
}
