import { useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ConfirmDialog } from "../../../components/ConfirmDialog";
import { IconButton } from "../../../components/ui/IconButton";
import type { MessageKey } from "../../../i18n";
import { rowDirectionStyle, textDirectionStyle, useI18n } from "../../../i18n";
import { ApiError } from "../../../lib/api-client";
import {
  layout,
  radii,
  spacing,
  typography,
  type ColorTokens,
} from "../../../theme/tokens";
import { useThemedStyles, useTheme } from "../../../theme/ThemeProvider";
import { useAuth } from "../../auth/state/AuthProvider";
import { createTasksApi } from "../api/tasks-api";
import { TaskForm } from "../components/TaskForm";
import { TasksErrorState } from "../components/TasksErrorState";
import {
  mapTaskValidationError,
  taskErrorKey,
} from "../error-message";
import { useCategoryOptions } from "../hooks/useCategoryOptions";
import { useTask } from "../hooks/useTask";
import { createNotificationsApi } from "../../notifications/api/notifications-api";
import {
  cancelTaskReminder,
  syncTaskReminder,
} from "../../notifications/reminder-scheduler";
import type { Task, TaskPriority, TaskStatus, UpdateTaskInput } from "../types";
import {
  validateTaskDescription,
  validateTaskDueDate,
  validateTaskTitle,
} from "../validation";

interface TaskFormScreenProps {
  mode: "create" | "edit";
  taskId?: string;
}

interface TaskFormBodyProps {
  mode: "create" | "edit";
  task?: Task | null;
}

function TaskScreenHeader({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();
  const router = useRouter();

  return (
    <View style={[styles.header, rowDirectionStyle(isRtl)]}>
      <IconButton
        name="chevron"
        direction={isRtl ? "end" : "start"}
        label={t("tasks.back")}
        testID="task-form-back"
        onPress={() => router.back()}
      />

      <View style={styles.headerText}>
        <Text style={[styles.title, textDirectionStyle(isRtl)]}>{title}</Text>
        <Text style={[styles.subtitle, textDirectionStyle(isRtl)]}>
          {subtitle}
        </Text>
      </View>
    </View>
  );
}

function TaskFormBody({ mode, task }: TaskFormBodyProps) {
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();
  const router = useRouter();
  const { requestWithAuth } = useAuth();
  const api = useMemo(
    () => createTasksApi(requestWithAuth),
    [requestWithAuth],
  );
  const notificationsApi = useMemo(
    () => createNotificationsApi(requestWithAuth),
    [requestWithAuth],
  );
  const categoryOptions = useCategoryOptions();

  const syncTaskReminderForUser = useCallback(
    async (savedTask: Task) => {
      try {
        const preferences = await notificationsApi.getPreferences();
        if (preferences) {
          await syncTaskReminder(savedTask, preferences);
        }
      } catch {
        // Task writes must succeed even if permissions or local scheduling fail.
      }
    },
    [notificationsApi],
  );

  const [title, setTitle] = useState(task?.title ?? "");
  const [description, setDescription] = useState(task?.description ?? "");
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? "TODO");
  const [priority, setPriority] = useState<TaskPriority>(
    task?.priority ?? "MEDIUM",
  );
  const [dueDate, setDueDate] = useState(task?.dueDate ?? "");
  const [categoryIds, setCategoryIds] = useState<string[]>(
    task?.categoryIds ?? [],
  );
  const [titleError, setTitleError] = useState<MessageKey | null>(null);
  const [descriptionError, setDescriptionError] = useState<MessageKey | null>(
    null,
  );
  const [dueDateError, setDueDateError] = useState<MessageKey | null>(null);
  const [formError, setFormError] = useState<MessageKey | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleteVisible, setDeleteVisible] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleToggleCategory = useCallback((id: string) => {
    setCategoryIds((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id],
    );
  }, []);

  const handleSubmit = useCallback(async () => {
    if (submitting) {
      return;
    }

    const titleValidation = validateTaskTitle(title);
    const descriptionValidation = validateTaskDescription(description);
    const dueDateValidation = validateTaskDueDate(dueDate);

    setTitleError(titleValidation);
    setDescriptionError(descriptionValidation);
    setDueDateError(dueDateValidation);

    if (titleValidation || descriptionValidation || dueDateValidation) {
      return;
    }

    setFormError(null);
    setSubmitting(true);

    try {
      const trimmedTitle = title.trim();
      const trimmedDescription = description.trim();
      const normalizedDescription =
        trimmedDescription.length > 0 ? trimmedDescription : null;
      const normalizedDueDate = dueDate.trim().length > 0 ? dueDate.trim() : null;

      if (mode === "create") {
        const createdTask = await api.create({
          title: trimmedTitle,
          description: normalizedDescription,
          status,
          priority,
          dueDate: normalizedDueDate,
          categoryIds,
        });
        void syncTaskReminderForUser(createdTask);
      } else {
        if (!task) {
          setFormError("tasks.errors.notFound");
          router.back();
          return;
        }

        const patch: UpdateTaskInput = {};

        if (trimmedTitle !== task.title) {
          patch.title = trimmedTitle;
        }
        if (normalizedDescription !== task.description) {
          patch.description = normalizedDescription;
        }
        if (status !== task.status) {
          patch.status = status;
        }
        if (priority !== task.priority) {
          patch.priority = priority;
        }
        if (normalizedDueDate !== task.dueDate) {
          patch.dueDate = normalizedDueDate;
        }
        const sameCategories =
          categoryIds.length === task.categoryIds.length &&
          categoryIds.every((id) => task.categoryIds.includes(id));
        if (!sameCategories) {
          patch.categoryIds = categoryIds;
        }

        if (Object.keys(patch).length === 0) {
          router.back();
          return;
        }

        const updatedTask = await api.update(task.id, patch);
        void syncTaskReminderForUser(updatedTask);
      }

      router.back();
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "NOT_FOUND") {
        setFormError("tasks.errors.notFound");
        router.back();
      } else {
        const mapping = mapTaskValidationError(caught);

        if (mapping) {
          setTitleError(mapping.fieldErrors.title ?? null);
          setDescriptionError(mapping.fieldErrors.description ?? null);
          setDueDateError(mapping.fieldErrors.dueDate ?? null);
          setFormError(mapping.formError);
        } else {
          setFormError(taskErrorKey(caught));
        }
      }
    } finally {
      setSubmitting(false);
    }
  }, [
    api,
    categoryIds,
    description,
    dueDate,
    mode,
    priority,
    router,
    status,
    submitting,
    syncTaskReminderForUser,
    task,
    title,
  ]);

  const openDelete = useCallback(() => {
    setDeleteError(null);
    setDeleteVisible(true);
  }, []);

  const closeDelete = useCallback(() => {
    if (!deleting) {
      setDeleteVisible(false);
    }
  }, [deleting]);

  const confirmDelete = useCallback(async () => {
    if (!task || deleting) {
      return;
    }

    setDeleting(true);
    setDeleteError(null);

    try {
      await api.remove(task.id);
      void cancelTaskReminder(task.id).catch(() => undefined);
      setDeleteVisible(false);
      router.back();
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "NOT_FOUND") {
        setDeleteVisible(false);
        router.back();
      } else {
        setDeleteError(t(taskErrorKey(caught)));
      }
    } finally {
      setDeleting(false);
    }
  }, [api, deleting, router, t, task]);

  return (
    <>
      <TaskForm
        mode={mode}
        title={title}
        description={description}
        status={status}
        priority={priority}
        dueDate={dueDate}
        categoryIds={categoryIds}
        categories={categoryOptions.items}
        categoriesStatus={categoryOptions.status}
        onTitleChange={(value) => {
          setTitle(value);
          setTitleError(null);
        }}
        onDescriptionChange={(value) => {
          setDescription(value);
          setDescriptionError(null);
        }}
        onStatusChange={setStatus}
        onPriorityChange={setPriority}
        onDueDateChange={(value) => {
          setDueDate(value);
          setDueDateError(null);
        }}
        onToggleCategory={handleToggleCategory}
        onRetryCategories={() => void categoryOptions.reload()}
        titleError={titleError}
        descriptionError={descriptionError}
        dueDateError={dueDateError}
        formError={formError}
        submitting={submitting}
        onSubmit={() => void handleSubmit()}
      />

      {mode === "edit" && task ? (
        <View style={styles.dangerSection}>
          <Text style={[styles.dangerTitle, textDirectionStyle(isRtl)]}>
            {t("tasks.delete.action")}
          </Text>
          <Text style={[styles.dangerBody, textDirectionStyle(isRtl)]}>
            {t("tasks.delete.description")}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("tasks.delete.action")}
            testID="task-delete"
            onPress={openDelete}
            style={({ pressed }) => [
              styles.dangerButton,
              pressed && styles.dangerButtonPressed,
            ]}
          >
            <Text style={styles.dangerButtonLabel}>
              {t("tasks.delete.action")}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <ConfirmDialog
        visible={deleteVisible}
        title={t("tasks.delete.title")}
        body={t("tasks.delete.body")}
        cancelLabel={t("tasks.delete.cancel")}
        confirmLabel={t("tasks.delete.confirm")}
        pendingLabel={t("tasks.delete.pending")}
        pending={deleting}
        error={deleteError}
        onCancel={closeDelete}
        onConfirm={() => void confirmDelete()}
        testID="task-delete-dialog"
      />
    </>
  );
}

function TaskFormLayout({
  mode,
  children,
}: {
  mode: "create" | "edit";
  children: ReactNode;
}) {
  const styles = useThemedStyles(createStyles);

  const { t } = useI18n();
  const insets = useSafeAreaInsets();

  return (
    <KeyboardAvoidingView
      testID="task-form-screen"
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={{ paddingTop: insets.top }}>
        <TaskScreenHeader
          title={t(
            mode === "create" ? "tasks.form.create.title" : "tasks.form.edit.title",
          )}
          subtitle={t(
            mode === "create"
              ? "tasks.form.create.subtitle"
              : "tasks.form.edit.subtitle",
          )}
        />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + spacing.xxxl },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function CreateTaskScreen() {
  return (
    <TaskFormLayout mode="create">
      <TaskFormBody mode="create" />
    </TaskFormLayout>
  );
}

function EditTaskScreen({ taskId }: { taskId: string }) {
  const colors = useTheme().theme.colors;
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { task, status, error, reload } = useTask(taskId);

  if (status === "loading") {
    return (
      <View
        testID="task-form-screen"
        style={[
          styles.root,
          { paddingTop: insets.top, paddingBottom: insets.bottom },
        ]}
      >
        <TaskScreenHeader
          title={t("tasks.form.edit.title")}
          subtitle={t("tasks.form.edit.subtitle")}
        />
        <View testID="task-form-loading" style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingLabel, textDirectionStyle(isRtl)]}>
            {t("tasks.form.edit.loading")}
          </Text>
        </View>
      </View>
    );
  }

  if (status === "error" || !task) {
    const notFound = error instanceof ApiError && error.code === "NOT_FOUND";

    return (
      <View
        testID="task-form-screen"
        style={[
          styles.root,
          { paddingTop: insets.top, paddingBottom: insets.bottom },
        ]}
      >
        <TaskScreenHeader
          title={t("tasks.form.edit.title")}
          subtitle={t("tasks.form.edit.subtitle")}
        />
        <TasksErrorState
          title={t(
            notFound ? "tasks.form.edit.notFound" : "tasks.errorTitle",
          )}
          body={t(
            notFound ? "tasks.form.edit.notFoundBody" : "tasks.errorBody",
          )}
          retryLabel={t(notFound ? "tasks.back" : "common.retry")}
          onRetry={() => {
            if (notFound) {
              router.back();
            } else {
              void reload();
            }
          }}
          testID="task-form-error"
        />
      </View>
    );
  }

  return (
    <TaskFormLayout mode="edit">
      <TaskFormBody key={task.id} mode="edit" task={task} />
    </TaskFormLayout>
  );
}

export function TaskFormScreen({ mode, taskId }: TaskFormScreenProps) {
  if (mode === "edit" && taskId) {
    return <EditTaskScreen taskId={taskId} />;
  }

  return <CreateTaskScreen />;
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
    content: {
      paddingHorizontal: spacing.xl,
      paddingTop: spacing.md,
      gap: spacing.xxxl,
    },
    dangerSection: {
      gap: spacing.sm,
      paddingTop: spacing.xl,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    dangerTitle: {
      ...typography.label,
      color: colors.error,
    },
    dangerBody: {
      ...typography.small,
      color: colors.foregroundMuted,
    },
    dangerButton: {
      minHeight: layout.minTouchTarget,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: spacing.xl,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.errorBorder,
      backgroundColor: colors.errorBackground,
    },
    dangerButtonPressed: {
      opacity: 0.85,
    },
    dangerButtonLabel: {
      ...typography.button,
      color: colors.error,
    },
  });
}
