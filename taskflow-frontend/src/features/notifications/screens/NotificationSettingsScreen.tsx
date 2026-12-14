import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconButton } from "../../../components/ui/IconButton";
import { SubmitButton } from "../../auth/components/SubmitButton";
import { createTasksApi } from "../../tasks/api/tasks-api";
import { useAuth } from "../../auth/state/AuthProvider";
import type { MessageKey } from "../../../i18n";
import { rowDirectionStyle, textDirectionStyle, useI18n } from "../../../i18n";
import { layout, radii, spacing, typography, type ColorTokens } from "../../../theme/tokens";
import { useThemedStyles, useTheme } from "../../../theme/ThemeProvider";
import { createNotificationsApi } from "../api/notifications-api";
import {
  cancelAllTaskReminders,
  requestReminderPermission,
  syncTaskReminders,
} from "../reminder-scheduler";
import type { NotificationPreferences } from "../types";

const REMINDER_TIMES: { value: string; label: MessageKey }[] = [
  { value: "09:00", label: "notifications.settings.time.morning" },
  { value: "12:00", label: "notifications.settings.time.midday" },
  { value: "18:00", label: "notifications.settings.time.evening" },
];

export function NotificationSettingsScreen() {
  const { t, isRtl } = useI18n();
  const { theme } = useTheme();
  const colors = theme.colors;
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { requestWithAuth } = useAuth();
  const notificationsApi = useMemo(
    () => createNotificationsApi(requestWithAuth),
    [requestWithAuth],
  );
  const tasksApi = useMemo(() => createTasksApi(requestWithAuth), [requestWithAuth]);

  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [feedback, setFeedback] = useState<MessageKey | null>(null);

  const syncLocalReminders = useCallback(
    async (next: NotificationPreferences) => {
      try {
        if (!next.taskRemindersEnabled) {
          await cancelAllTaskReminders();
          return;
        }

        const tasks = [];
        let page = 1;
        let total = 0;
        do {
          const result = await tasksApi.list({ page, pageSize: 100 });
          tasks.push(...result.items);
          total = result.total;
          page += 1;
        } while (tasks.length < total && page <= 100);

        await syncTaskReminders(tasks, next);
      } catch {
        // Preferences stay persisted; a later screen visit or task edit retries synchronization.
      }
    },
    [tasksApi],
  );

  const loadPreferences = useCallback(async () => {
    setLoading(true);
    setError(null);
    setFeedback(null);

    try {
      const result = await notificationsApi.getPreferences();
      setPreferences(result);
      if (result.taskRemindersEnabled) {
        void syncLocalReminders(result);
      }
    } catch {
      setError("notifications.settings.loadError");
    } finally {
      setLoading(false);
    }
  }, [notificationsApi, syncLocalReminders]);

  useEffect(() => {
    void Promise.resolve().then(loadPreferences);
  }, [loadPreferences]);

  const savePreferences = useCallback(
    async (patch: Partial<NotificationPreferences>) => {
      if (saving) return;
      setSaving(true);
      setError(null);
      setFeedback(null);

      try {
        const updated = await notificationsApi.updatePreferences(patch);
        setPreferences(updated);
        setFeedback("notifications.settings.saved");
        void syncLocalReminders(updated);
      } catch {
        setError("notifications.settings.saveError");
      } finally {
        setSaving(false);
      }
    },
    [notificationsApi, saving, syncLocalReminders],
  );

  const toggleReminders = useCallback(
    async (enabled: boolean) => {
      if (enabled) {
        try {
          const permissionGranted = await requestReminderPermission();
          if (!permissionGranted) {
            setFeedback("notifications.settings.permissionDenied");
            return;
          }
        } catch {
          setFeedback("notifications.settings.permissionError");
          return;
        }
      }

      await savePreferences({ taskRemindersEnabled: enabled });
    },
    [savePreferences],
  );

  const selectReminderTime = useCallback(
    (reminderTime: string) => {
      if (preferences?.reminderTime !== reminderTime) {
        void savePreferences({ reminderTime });
      }
    },
    [preferences?.reminderTime, savePreferences],
  );

  return (
    <View testID="notification-settings-screen" style={[styles.root, { paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={[styles.header, rowDirectionStyle(isRtl)]}>
          <IconButton
            name="chevron"
            direction={isRtl ? "end" : "start"}
            label={t("tasks.back")}
            testID="notification-settings-back"
            onPress={() => router.back()}
          />
          <View style={styles.headerText}>
            <Text style={[styles.title, textDirectionStyle(isRtl), { color: colors.foreground }]}>
              {t("notifications.settings.title")}
            </Text>
            <Text style={[styles.description, textDirectionStyle(isRtl), { color: colors.foregroundMuted }]}>
              {t("notifications.settings.description")}
            </Text>
          </View>
        </View>

        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.primary} />
            <Text style={[styles.description, { color: colors.foregroundMuted }]}>
              {t("common.loading")}
            </Text>
          </View>
        ) : error && !preferences ? (
          <View style={styles.messageCard}>
            <Text accessibilityRole="alert" style={[styles.message, textDirectionStyle(isRtl), { color: colors.destructive }]}>
              {t(error)}
            </Text>
            <SubmitButton
              label={t("common.retry")}
              onPress={() => void loadPreferences()}
              testID="notification-settings-retry"
            />
          </View>
        ) : preferences ? (
          <View style={styles.card}>
            <View style={[styles.settingRow, rowDirectionStyle(isRtl)]}>
              <Text style={[styles.settingLabel, textDirectionStyle(isRtl), { color: colors.foreground }]}>
                {t("notifications.settings.enabled")}
              </Text>
              <Switch
                accessibilityLabel={t("notifications.settings.enabled")}
                accessibilityRole="switch"
                testID="notification-reminders-enabled"
                value={preferences.taskRemindersEnabled}
                disabled={saving}
                onValueChange={(enabled) => void toggleReminders(enabled)}
                trackColor={{ false: colors.borderStrong, true: colors.primaryMuted }}
                thumbColor={preferences.taskRemindersEnabled ? colors.primary : colors.surface}
              />
            </View>

            <View style={styles.timeGroup}>
              <Text style={[styles.settingLabel, textDirectionStyle(isRtl), { color: colors.foreground }]}>
                {t("notifications.settings.reminderTime")}
              </Text>
              <View style={[styles.timeOptions, rowDirectionStyle(isRtl)]}>
                {REMINDER_TIMES.map((option) => {
                  const selected = preferences.reminderTime === option.value;
                  return (
                    <Pressable
                      key={option.value}
                      accessibilityRole="radio"
                      accessibilityLabel={t(option.label)}
                      accessibilityState={{ selected, disabled: saving }}
                      testID={`notification-reminder-time-${option.value}`}
                      disabled={saving}
                      onPress={() => selectReminderTime(option.value)}
                      style={({ pressed }) => [
                        styles.timeOption,
                        selected && { borderColor: colors.primary, backgroundColor: colors.primarySoft },
                        pressed && styles.pressed,
                      ]}
                    >
                      <Text style={[styles.timeLabel, { color: selected ? colors.primary : colors.foreground }]}>
                        {t(option.label)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {saving ? (
              <View style={[styles.feedbackRow, rowDirectionStyle(isRtl)]}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={[styles.description, { color: colors.foregroundMuted }]}>
                  {t("common.loading")}
                </Text>
              </View>
            ) : null}
            {error ? (
              <Text accessibilityRole="alert" style={[styles.message, textDirectionStyle(isRtl), { color: colors.destructive }]}>
                {t(error)}
              </Text>
            ) : null}
            {feedback ? (
              <Text testID="notification-settings-feedback" style={[styles.message, textDirectionStyle(isRtl), { color: colors.foregroundMuted }]}>
                {t(feedback)}
              </Text>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background },
    content: {
      flexGrow: 1,
      gap: spacing.xl,
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.xl,
    },
    header: { alignItems: "center", gap: spacing.sm },
    headerText: { flex: 1, gap: spacing.xs },
    title: { ...typography.title },
    description: { ...typography.bodySmall },
    loading: { alignItems: "center", gap: spacing.md, padding: spacing.xxl },
    card: {
      gap: spacing.xl,
      padding: spacing.xl,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.xl,
      backgroundColor: colors.surface,
    },
    messageCard: { gap: spacing.md, padding: spacing.xl },
    settingRow: { alignItems: "center", justifyContent: "space-between", gap: spacing.md },
    settingLabel: { ...typography.body, fontWeight: "700", flex: 1 },
    timeGroup: { gap: spacing.md },
    timeOptions: { flexWrap: "wrap", gap: spacing.sm },
    timeOption: {
      minHeight: layout.minTouchTarget,
      flexGrow: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: spacing.md,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.md,
      backgroundColor: colors.surfaceMuted,
    },
    timeLabel: { ...typography.small, fontWeight: "700" },
    message: { ...typography.small },
    feedbackRow: { alignItems: "center", gap: spacing.sm },
    pressed: { opacity: 0.78 },
  });
}
