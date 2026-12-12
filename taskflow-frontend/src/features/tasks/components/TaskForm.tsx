import { StyleSheet, Text, TextInput, View } from "react-native";

import type { MessageKey } from "../../../i18n";
import { rowDirectionStyle, textDirectionStyle, useI18n } from "../../../i18n";
import {
  layout,
  radii,
  spacing,
  typography,
  type ColorTokens,
} from "../../../theme/tokens";
import { useThemedStyles, useTheme } from "../../../theme/ThemeProvider";
import { FormError } from "../../auth/components/FormError";
import { FormField } from "../../auth/components/FormField";
import { SubmitButton } from "../../auth/components/SubmitButton";
import type { Category } from "../../categories/types";
import type { CategoryOptionsStatus } from "../hooks/useCategoryOptions";
import { parseJalaliDateInput } from "../jalali";
import type { TaskPriority, TaskStatus } from "../types";
import {
  TASK_DESCRIPTION_MAX_LENGTH,
  TASK_TITLE_MAX_LENGTH,
  taskDescriptionLength,
  taskTitleLength,
} from "../validation";
import { CategoryMultiSelect } from "./CategoryMultiSelect";

const STATUS_OPTIONS: {
  value: TaskStatus;
  key: MessageKey;
}[] = [
  { value: "TODO", key: "tasks.status.todo" },
  { value: "IN_PROGRESS", key: "tasks.status.inProgress" },
  { value: "DONE", key: "tasks.status.done" },
];

const PRIORITY_OPTIONS: {
  value: TaskPriority;
  key: MessageKey;
}[] = [
  { value: "LOW", key: "tasks.priority.low" },
  { value: "MEDIUM", key: "tasks.priority.medium" },
  { value: "HIGH", key: "tasks.priority.high" },
  { value: "URGENT", key: "tasks.priority.urgent" },
];

interface SegmentGroupProps<T extends string> {
  legend: string;
  options: { value: T; key: MessageKey }[];
  value: T;
  onChange(value: T): void;
  testID: string;
  disabled?: boolean;
}

function SegmentGroup<T extends string>({
  legend,
  options,
  value,
  onChange,
  testID,
  disabled = false,
}: SegmentGroupProps<T>) {
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();

  return (
    <View style={styles.group} accessibilityRole="radiogroup">
      <Text style={[styles.groupLabel, textDirectionStyle(isRtl)]}>
        {legend}
      </Text>
      <View style={[styles.segmentRow, rowDirectionStyle(isRtl)]}>
        {options.map((option) => {
          const selected = option.value === value;

          return (
            <Text
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={t(option.key)}
              accessibilityState={{ selected, disabled }}
              testID={`${testID}-${option.value}`}
              onPress={() => {
                if (!disabled) {
                  onChange(option.value);
                }
              }}
              style={[
                styles.segment,
                textDirectionStyle(isRtl),
                selected && styles.segmentSelected,
                disabled && styles.segmentDisabled,
              ]}
            >
              {t(option.key)}
            </Text>
          );
        })}
      </View>
    </View>
  );
}

interface TaskFormProps {
  mode: "create" | "edit";
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string;
  categoryIds: string[];
  categories: Category[];
  categoriesStatus: CategoryOptionsStatus;
  onTitleChange(value: string): void;
  onDescriptionChange(value: string): void;
  onStatusChange(value: TaskStatus): void;
  onPriorityChange(value: TaskPriority): void;
  onDueDateChange(value: string): void;
  onDueDateClear(): void;
  onToggleCategory(id: string): void;
  onRetryCategories(): void;
  titleError?: MessageKey | null;
  descriptionError?: MessageKey | null;
  dueDateError?: MessageKey | null;
  formError?: MessageKey | null;
  submitting: boolean;
  onSubmit(): void;
  testID?: string;
}

export function TaskForm({
  mode,
  title,
  description,
  status,
  priority,
  dueDate,
  categoryIds,
  categories,
  categoriesStatus,
  onTitleChange,
  onDescriptionChange,
  onStatusChange,
  onPriorityChange,
  onDueDateChange,
  onDueDateClear,
  onToggleCategory,
  onRetryCategories,
  titleError,
  descriptionError,
  dueDateError,
  formError,
  submitting,
  onSubmit,
  testID = "task-form",
}: TaskFormProps) {
  const colors = useTheme().theme.colors;
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();
  const duePreview = parseJalaliDateInput(dueDate.trim());

  return (
    <View testID={testID} style={styles.form}>
      <FormField
        label={t("tasks.fields.title")}
        value={title}
        onChangeText={onTitleChange}
        placeholder={t("tasks.placeholders.title")}
        helper={t("tasks.helpers.title")}
        error={titleError}
        testID={`${testID}-title`}
        autoCapitalize="sentences"
        returnKeyType="next"
      />
      <Text
        testID={`${testID}-title-counter`}
        style={[
          styles.counter,
          textDirectionStyle(isRtl),
          taskTitleLength(title) > TASK_TITLE_MAX_LENGTH && styles.counterOver,
        ]}
      >
        {t("tasks.counters.title", { count: taskTitleLength(title) })}
      </Text>

      <View style={styles.group}>
        <Text style={[styles.groupLabel, textDirectionStyle(isRtl)]}>
          {t("tasks.fields.description")}
        </Text>
        <TextInput
          testID={`${testID}-description`}
          value={description}
          onChangeText={onDescriptionChange}
          placeholder={t("tasks.placeholders.description")}
          placeholderTextColor={colors.foregroundSubtle}
          selectionColor={colors.primary}
          accessibilityLabel={t("tasks.fields.description")}
          multiline
          textAlignVertical="top"
          style={[styles.textarea, textDirectionStyle(isRtl)]}
        />
        <Text
          testID={`${testID}-description-counter`}
          style={[
            styles.counter,
            textDirectionStyle(isRtl),
            taskDescriptionLength(description) >
              TASK_DESCRIPTION_MAX_LENGTH && styles.counterOver,
          ]}
        >
          {t("tasks.counters.description", {
            count: taskDescriptionLength(description),
          })}
        </Text>
        {descriptionError ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[styles.errorText, textDirectionStyle(isRtl)]}
          >
            {t(descriptionError)}
          </Text>
        ) : (
          <Text style={[styles.helper, textDirectionStyle(isRtl)]}>
            {t("tasks.helpers.description")}
          </Text>
        )}
      </View>

      <SegmentGroup
        legend={t("tasks.fields.status")}
        options={STATUS_OPTIONS}
        value={status}
        onChange={onStatusChange}
        testID={`${testID}-status`}
        disabled={submitting}
      />

      <SegmentGroup
        legend={t("tasks.fields.priority")}
        options={PRIORITY_OPTIONS}
        value={priority}
        onChange={onPriorityChange}
        testID={`${testID}-priority`}
        disabled={submitting}
      />

      <FormField
        label={t("tasks.fields.dueDate")}
        value={dueDate}
        onChangeText={onDueDateChange}
        placeholder={t("tasks.placeholders.dueDate")}
        helper={
          duePreview
            ? t("tasks.helpers.dueDatePreview", { date: duePreview })
            : t("tasks.helpers.dueDate")
        }
        error={dueDateError}
        testID={`${testID}-dueDate`}
        autoCapitalize="none"
        keyboardType="numbers-and-punctuation"
        ltrInput
        returnKeyType="done"
      />
      {dueDate.trim().length > 0 ? (
        <SubmitButton
          label={t("tasks.dueDateClear")}
          onPress={onDueDateClear}
          variant="secondary"
          testID={`${testID}-dueDate-clear`}
        />
      ) : null}

      <CategoryMultiSelect
        categories={categories}
        selectedIds={categoryIds}
        onToggle={onToggleCategory}
        status={categoriesStatus}
        onRetry={onRetryCategories}
        disabled={submitting}
        testID={`${testID}-categories`}
      />

      <FormError message={formError ?? null} testID={`${testID}-error`} />

      <SubmitButton
        label={t(
          mode === "create"
            ? "tasks.form.create.submit"
            : "tasks.form.edit.submit",
        )}
        onPress={onSubmit}
        loading={submitting}
        disabled={submitting}
        testID={`${testID}-submit`}
      />
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    form: {
      gap: spacing.lg,
    },
    counter: {
      ...typography.small,
      marginTop: -spacing.sm,
      color: colors.foregroundSubtle,
    },
    counterOver: {
      color: colors.error,
    },
    group: {
      gap: spacing.sm,
    },
    groupLabel: {
      ...typography.label,
      color: colors.foreground,
    },
    textarea: {
      ...typography.body,
      minHeight: 120,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
      color: colors.foreground,
      outlineWidth: 0,
    },
    segmentRow: {
      flexWrap: "wrap",
      gap: spacing.xs,
    },
    segment: {
      minHeight: layout.minTouchTarget,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
      textAlign: "center",
      ...typography.small,
      fontWeight: "600",
      color: colors.foreground,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      overflow: "hidden",
    },
    segmentSelected: {
      color: colors.primary,
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    segmentDisabled: {
      opacity: 0.6,
    },
    helper: {
      ...typography.small,
      color: colors.foregroundMuted,
    },
    errorText: {
      ...typography.small,
      color: colors.error,
    },
  });
}
