import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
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
import {
  rowDirectionStyle,
  textDirectionStyle,
  useI18n,
} from "../../../i18n";
import { PersonalStoreError } from "../../../lib/personal-store-error";
import {
  layout,
  radii,
  spacing,
  typography,
  type ColorTokens,
} from "../../../theme/tokens";
import { useThemedStyles, useTheme } from "../../../theme/ThemeProvider";
import { usePersonalStore } from "../../local-data/PersonalStoreProvider";
import { createLocalCategoriesApi } from "../../local-data/local-apis";
import { syncStoredTaskReminders } from "../../notifications/sync-stored-task-reminders";
import { CategoryForm } from "../components/CategoryForm";
import { CategoriesErrorState } from "../components/CategoriesErrorState";
import {
  categoryErrorKey,
  mapCategoryValidationError,
} from "../error-message";
import { useCategory } from "../hooks/useCategory";
import type { Category, UpdateCategoryInput } from "../types";
import {
  validateCategoryColor,
  validateCategoryName,
} from "../validation";

interface CategoryFormScreenProps {
  mode: "create" | "edit";
  categoryId?: string;
}

interface CategoryFormBodyProps {
  mode: "create" | "edit";
  category?: Category | null;
}

function CategoryScreenHeader({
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
        label={t("categories.back")}
        testID="category-form-back"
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

function CategoryFormBody({ mode, category }: CategoryFormBodyProps) {
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();
  const router = useRouter();
  const store = usePersonalStore();
  const api = useMemo(() => createLocalCategoriesApi(store), [store]);

  const [name, setName] = useState(category?.name ?? "");
  const [color, setColor] = useState<string | null>(category?.color ?? null);
  const [nameError, setNameError] = useState<MessageKey | null>(null);
  const [colorError, setColorError] = useState<MessageKey | null>(null);
  const [formError, setFormError] = useState<MessageKey | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleteVisible, setDeleteVisible] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const pendingDeleteReviewRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      if (pendingDeleteReviewRef.current) {
        pendingDeleteReviewRef.current = false;
        setDeleteVisible(true);
      }
    }, []),
  );

  const handleNameChange = useCallback((value: string) => {
    setName(value);
    setNameError(null);
  }, []);

  const handleColorChange = useCallback((value: string | null) => {
    setColor(value);
    setColorError(null);
  }, []);

  const handleSubmit = useCallback(async () => {
    if (submitting) {
      return;
    }

    const nameValidation = validateCategoryName(name);
    const colorValidation = validateCategoryColor(color);

    setNameError(nameValidation);
    setColorError(colorValidation);

    if (nameValidation || colorValidation) {
      return;
    }

    setFormError(null);
    setSubmitting(true);

    try {
      const trimmedName = name.trim();

      if (mode === "create") {
        await api.create({
          name: trimmedName,
          ...(color ? { color } : {}),
        });
      } else {
        if (!category) {
          setFormError("categories.errors.notFound");
          router.back();
          return;
        }

        const patch: UpdateCategoryInput = {};

        if (trimmedName !== category.name) {
          patch.name = trimmedName;
        }
        if (color !== category.color) {
          patch.color = color;
        }

        if (Object.keys(patch).length === 0) {
          router.back();
          return;
        }

        await api.update(category.id, patch);
      }

      router.back();
    } catch (caught) {
      if (caught instanceof PersonalStoreError && caught.code === "CATEGORY_NAME_TAKEN") {
        setNameError("categories.errors.nameTaken");
      } else if (caught instanceof PersonalStoreError && caught.code === "NOT_FOUND") {
        setFormError("categories.errors.notFound");
        router.back();
      } else {
        const mapping = mapCategoryValidationError(caught);

        if (mapping) {
          setNameError(mapping.fieldErrors.name ?? null);
          setColorError(mapping.fieldErrors.color ?? null);
          setFormError(mapping.formError);
        } else {
          setFormError(categoryErrorKey(caught));
        }
      }
    } finally {
      setSubmitting(false);
    }
  }, [api, category, color, mode, name, router, submitting]);

  const openDelete = useCallback(() => {
    setDeleteError(null);
    setDeleteVisible(true);
  }, []);

  const reviewCategoryTasks = useCallback(() => {
    if (!category) {
      return;
    }

    pendingDeleteReviewRef.current = true;
    setDeleteVisible(false);
    router.push({
      pathname: "/(app)/categories/[categoryId]/tasks",
      params: { categoryId: category.id, review: "delete" },
    });
  }, [category, router]);

  const closeDelete = useCallback(() => {
    if (!deleting) {
      setDeleteVisible(false);
    }
  }, [deleting]);

  const confirmDelete = useCallback(async () => {
    if (!category || deleting) {
      return;
    }

    setDeleting(true);
    setDeleteError(null);

    try {
      await api.remove(category.id);
      await syncStoredTaskReminders(store).catch(() => undefined);
      setDeleteVisible(false);
      router.back();
    } catch (caught) {
      if (caught instanceof PersonalStoreError && caught.code === "NOT_FOUND") {
        setDeleteVisible(false);
        router.back();
      } else {
        setDeleteError(t(categoryErrorKey(caught)));
      }
    } finally {
      setDeleting(false);
    }
  }, [api, category, deleting, router, store, t]);

  return (
    <>
      <CategoryForm
        mode={mode}
        name={name}
        color={color}
        onNameChange={handleNameChange}
        onColorChange={handleColorChange}
        nameError={nameError}
        colorError={colorError}
        formError={formError}
        submitting={submitting}
        onSubmit={() => void handleSubmit()}
      />

      {mode === "edit" && category ? (
        <View style={styles.dangerSection}>
          <Text style={[styles.dangerTitle, textDirectionStyle(isRtl)]}>
            {t("categories.delete.action")}
          </Text>
          <Text style={[styles.dangerBody, textDirectionStyle(isRtl)]}>
            {t("categories.delete.description")}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("categories.delete.action")}
            testID="category-delete"
            onPress={openDelete}
            style={({ pressed }) => [
              styles.dangerButton,
              pressed && styles.dangerButtonPressed,
            ]}
          >
            <Text style={styles.dangerButtonLabel}>
              {t("categories.delete.action")}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <ConfirmDialog
        visible={deleteVisible}
        title={t("categories.delete.title")}
        body={
          category && category.taskCount > 0
            ? t("categories.delete.bodyWithTasks", {
                count: category.taskCount,
              })
            : t("categories.delete.body")
        }
        cancelLabel={t("categories.delete.cancel")}
        confirmLabel={t("categories.delete.confirm")}
        pendingLabel={t("categories.delete.pending")}
        reviewLabel={t("categories.delete.review")}
        onReview={reviewCategoryTasks}
        reviewTestID="category-delete-review"
        pending={deleting}
        error={deleteError}
        onCancel={closeDelete}
        onConfirm={() => void confirmDelete()}
        testID="category-delete-dialog"
      />
    </>
  );
}

function CategoryFormLayout({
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
      testID="category-form-screen"
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={{ paddingTop: insets.top }}>
        <CategoryScreenHeader
          title={t(
            mode === "create"
              ? "categories.create.title"
              : "categories.edit.title",
          )}
          subtitle={t(
            mode === "create"
              ? "categories.create.subtitle"
              : "categories.edit.subtitle",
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

function CreateCategoryScreen() {
  return (
    <CategoryFormLayout mode="create">
      <CategoryFormBody mode="create" />
    </CategoryFormLayout>
  );
}

function EditCategoryScreen({ categoryId }: { categoryId: string }) {
  const colors = useTheme().theme.colors;
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { category, status, error, reload } = useCategory(categoryId);

  if (status === "loading") {
    return (
      <View
        testID="category-form-screen"
        style={[
          styles.root,
          { paddingTop: insets.top, paddingBottom: insets.bottom },
        ]}
      >
        <CategoryScreenHeader
          title={t("categories.edit.title")}
          subtitle={t("categories.edit.subtitle")}
        />
        <View testID="category-form-loading" style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingLabel, textDirectionStyle(isRtl)]}>
            {t("categories.edit.loading")}
          </Text>
        </View>
      </View>
    );
  }

  if (status === "error" || !category) {
    const notFound = error instanceof PersonalStoreError && error.code === "NOT_FOUND";

    return (
      <View
        testID="category-form-screen"
        style={[
          styles.root,
          { paddingTop: insets.top, paddingBottom: insets.bottom },
        ]}
      >
        <CategoryScreenHeader
          title={t("categories.edit.title")}
          subtitle={t("categories.edit.subtitle")}
        />
        <CategoriesErrorState
          title={t(
            notFound ? "categories.edit.notFound" : "categories.errorTitle",
          )}
          body={t(
            notFound
              ? "categories.edit.notFoundBody"
              : "categories.errorBody",
          )}
          retryLabel={t(notFound ? "categories.back" : "common.retry")}
          onRetry={() => {
            if (notFound) {
              router.back();
            } else {
              void reload();
            }
          }}
          testID="category-form-error"
        />
      </View>
    );
  }

  return (
    <CategoryFormLayout mode="edit">
      <CategoryFormBody key={category.id} mode="edit" category={category} />
    </CategoryFormLayout>
  );
}

export function CategoryFormScreen({
  mode,
  categoryId,
}: CategoryFormScreenProps) {
  if (mode === "edit" && categoryId) {
    return <EditCategoryScreen categoryId={categoryId} />;
  }

  return <CreateCategoryScreen />;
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
