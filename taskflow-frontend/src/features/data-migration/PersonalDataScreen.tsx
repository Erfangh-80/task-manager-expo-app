import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ConfirmDialog } from "../../components/ConfirmDialog";
import { IconButton } from "../../components/ui/IconButton";
import { SubmitButton } from "../../components/ui/SubmitButton";
import { rowDirectionStyle, textDirectionStyle, useI18n, type MessageKey } from "../../i18n";
import { PersonalStoreError } from "../../lib/personal-store-error";
import { radii, spacing, typography, type ColorTokens } from "../../theme/tokens";
import { useThemedStyles, useTheme } from "../../theme/ThemeProvider";
import { usePersonalStore } from "../local-data/PersonalStoreProvider";
import { syncStoredTaskReminders } from "../notifications/sync-stored-task-reminders";
import {
  createPersonalDataBackup,
  readPersonalDataBackup,
  restorePersonalDataBackup,
} from "./backup-use-cases";
import { PersonalDataFormatError, type PersonalDataDocument } from "./backup-format";
import type { PersonalDataFileAdapter } from "./backup-use-cases";
import { expoPersonalDataFiles } from "./expo-personal-data-files";

interface PendingRestore {
  document: PersonalDataDocument;
  fileName: string;
}

interface StatusMessage {
  key: MessageKey;
  params?: Record<string, string | number>;
}

export function PersonalDataScreen({ files = expoPersonalDataFiles }: { files?: PersonalDataFileAdapter } = {}) {
  const { t, isRtl, setLocale } = useI18n();
  const { theme, setMode } = useTheme();
  const colors = theme.colors;
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const store = usePersonalStore();
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState<StatusMessage | null>(null);
  const [pendingRestore, setPendingRestore] = useState<PendingRestore | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const applyRestoredPreferences = useCallback(async () => {
    const preferences = await store.getAppPreferences();
    setLocale(preferences.locale ?? "fa");
    setMode(preferences.themeMode ?? "system");

    try {
      await syncStoredTaskReminders(store);
    } catch {
      // The SQLite restore is already committed; notification sync retries on a later settings visit or task edit.
    }
  }, [setLocale, setMode, store]);

  const exportBackup = useCallback(async () => {
    if (working) return;
    setWorking(true);
    setFeedback(null);
    try {
      const { document } = await createPersonalDataBackup(store, files);
      setFeedback({
        key: "more.data.backupSuccess",
        params: {
          tasks: document.metadata.recordCounts.tasks,
          categories: document.metadata.recordCounts.categories,
        },
      });
      setRestoreError(null);
    } catch {
      setRestoreError(t("more.data.operationError"));
    } finally {
      setWorking(false);
    }
  }, [files, store, t, working]);

  const chooseRestore = useCallback(async () => {
    if (working) return;
    setWorking(true);
    setFeedback(null);
    setRestoreError(null);
    try {
      const selected = await readPersonalDataBackup(files);
      if (!selected) {
        setFeedback({ key: "more.data.empty" });
        return;
      }
      if (await store.hasLocalData()) {
        setPendingRestore({ document: selected.document, fileName: selected.file.name });
        return;
      }
      await restorePersonalDataBackup(store, selected.document, false);
      await applyRestoredPreferences();
      setFeedback({
        key: "more.data.restoreSuccess",
        params: {
          tasks: selected.document.metadata.recordCounts.tasks,
          categories: selected.document.metadata.recordCounts.categories,
        },
      });
    } catch (error) {
      setRestoreError(
        error instanceof PersonalDataFormatError ||
        (error instanceof PersonalStoreError && error.code === "VALIDATION_ERROR")
          ? t("more.data.importInvalid")
          : t("more.data.operationError"),
      );
    } finally {
      setWorking(false);
    }
  }, [applyRestoredPreferences, files, store, t, working]);

  const confirmReplace = useCallback(async () => {
    if (!pendingRestore || working) return;
    setWorking(true);
    setRestoreError(null);
    try {
      await restorePersonalDataBackup(store, pendingRestore.document, true);
      await applyRestoredPreferences();
      setFeedback({
        key: "more.data.restoreSuccess",
        params: {
          tasks: pendingRestore.document.metadata.recordCounts.tasks,
          categories: pendingRestore.document.metadata.recordCounts.categories,
        },
      });
      setPendingRestore(null);
    } catch {
      setRestoreError(t("more.data.operationError"));
    } finally {
      setWorking(false);
    }
  }, [applyRestoredPreferences, pendingRestore, store, t, working]);

  const cancelReplace = useCallback(() => {
    if (!working) {
      setPendingRestore(null);
      setRestoreError(null);
    }
  }, [working]);

  const feedbackMessage = feedback ? t(feedback.key, feedback.params) : null;

  return (
    <View testID="personal-data-screen" style={[styles.root, { paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={[styles.header, rowDirectionStyle(isRtl)]}>
          <IconButton
            name="chevron"
            direction={isRtl ? "end" : "start"}
            label={t("tasks.back")}
            testID="personal-data-back"
            onPress={() => router.back()}
          />
          <View style={styles.headerText}>
            <Text style={[styles.title, textDirectionStyle(isRtl)]}>{t("more.data.title")}</Text>
            <Text style={[styles.description, textDirectionStyle(isRtl)]}>{t("more.data.description")}</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={[styles.description, textDirectionStyle(isRtl)]}>{t("more.data.description")}</Text>
          <SubmitButton
            label={t("more.data.backup")}
            onPress={() => void exportBackup()}
            loading={working}
            disabled={working}
            testID="personal-data-export"
          />
          <SubmitButton
            label={t("more.data.restore")}
            onPress={() => void chooseRestore()}
            variant="secondary"
            loading={working}
            disabled={working}
            testID="personal-data-restore"
          />
          {feedbackMessage ? (
            <Text accessibilityRole="alert" testID="personal-data-feedback" style={[styles.message, textDirectionStyle(isRtl), { color: colors.primary }]}>
              {feedbackMessage}
            </Text>
          ) : null}
          {restoreError ? (
            <Text accessibilityRole="alert" style={[styles.message, textDirectionStyle(isRtl), { color: colors.destructive }]}>
              {restoreError}
            </Text>
          ) : null}
        </View>
      </ScrollView>

      <ConfirmDialog
        visible={pendingRestore !== null}
        testID="personal-data-replace-confirm"
        title={t("more.data.replace.title")}
        body={pendingRestore
          ? `${t("more.data.replace.body")}\n\n${t("more.data.sourceLabel", { name: pendingRestore.fileName })}`
          : t("more.data.replace.body")}
        cancelLabel={t("more.data.cancel")}
        confirmLabel={t("more.data.replace.confirm")}
        pendingLabel={t("common.loading")}
        pending={working}
        error={restoreError}
        onCancel={cancelReplace}
        onConfirm={() => void confirmReplace()}
      />
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background },
    content: { flexGrow: 1, gap: spacing.xl, padding: spacing.xl },
    header: { alignItems: "center", gap: spacing.sm },
    headerText: { flex: 1, gap: spacing.xs },
    title: { ...typography.title, color: colors.foreground },
    description: { ...typography.bodySmall, color: colors.foregroundMuted },
    card: {
      gap: spacing.lg,
      padding: spacing.xl,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.xl,
      backgroundColor: colors.surface,
    },
    message: { ...typography.small },
  });
}
