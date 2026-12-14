import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconButton } from "../../../components/ui/IconButton";
import { SubmitButton } from "../../auth/components/SubmitButton";
import { useAuth } from "../../auth/state/AuthProvider";
import { rowDirectionStyle, textDirectionStyle, useI18n } from "../../../i18n";
import { formatJalaliDate } from "../../tasks/jalali";
import { radii, spacing, typography, type ColorTokens } from "../../../theme/tokens";
import { useThemedStyles, useTheme } from "../../../theme/ThemeProvider";
import { createNotificationsApi } from "../api/notifications-api";
import type { NotificationInboxItem } from "../types";

export function NotificationInboxScreen() {
  const { t, locale, isRtl } = useI18n();
  const { theme } = useTheme();
  const colors = theme.colors;
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { requestWithAuth } = useAuth();
  const api = useMemo(
    () => createNotificationsApi(requestWithAuth),
    [requestWithAuth],
  );

  const [items, setItems] = useState<NotificationInboxItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [readingId, setReadingId] = useState<string | null>(null);

  const loadInbox = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const result = await api.listInbox({ limit: 100 });
      setItems(result.items);
      setUnreadCount(result.unreadCount);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void Promise.resolve().then(loadInbox);
  }, [loadInbox]);

  const markRead = useCallback(
    async (item: NotificationInboxItem) => {
      if (item.readAt || readingId) return;
      setReadingId(item.id);
      try {
        const updated = await api.markRead(item.id);
        setItems((current) => current.map((candidate) =>
          candidate.id === item.id ? updated : candidate,
        ));
        setUnreadCount((count) => Math.max(0, count - 1));
      } catch {
        setError(true);
      } finally {
        setReadingId(null);
      }
    },
    [api, readingId],
  );

  return (
    <View testID="notification-inbox-screen" style={[styles.root, { paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={[styles.header, rowDirectionStyle(isRtl)]}>
          <IconButton
            name="chevron"
            direction={isRtl ? "end" : "start"}
            label={t("tasks.back")}
            testID="notification-inbox-back"
            onPress={() => router.back()}
          />
          <View style={styles.headerText}>
            <Text style={[styles.title, textDirectionStyle(isRtl), { color: colors.foreground }]}>
              {t("notifications.inbox.title")}
            </Text>
            <Text style={[styles.description, textDirectionStyle(isRtl), { color: colors.foregroundMuted }]}>
              {t("notifications.inbox.description")}
            </Text>
            {!loading && !error ? (
              <Text testID="notification-inbox-unread-count" style={[styles.description, textDirectionStyle(isRtl), { color: colors.primary }]}>
                {t("notifications.inbox.unreadCount", { count: unreadCount })}
              </Text>
            ) : null}
          </View>
        </View>

        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.primary} />
            <Text style={[styles.description, { color: colors.foregroundMuted }]}>
              {t("common.loading")}
            </Text>
          </View>
        ) : error ? (
          <View style={styles.messageCard}>
            <Text accessibilityRole="alert" style={[styles.message, textDirectionStyle(isRtl), { color: colors.destructive }]}>
              {t("notifications.inbox.loadError")}
            </Text>
            <SubmitButton
              label={t("common.retry")}
              onPress={() => void loadInbox()}
              testID="notification-inbox-retry"
            />
          </View>
        ) : items.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={[styles.emptyTitle, textDirectionStyle(isRtl), { color: colors.foreground }]}>
              {t("notifications.inbox.emptyTitle")}
            </Text>
            <Text style={[styles.description, textDirectionStyle(isRtl), { color: colors.foregroundMuted }]}>
              {t("notifications.inbox.emptyBody")}
            </Text>
          </View>
        ) : (
          <View style={styles.list}>
            {items.map((item) => {
              const dueDate = formatJalaliDate(item.dueDate, locale);
              const unread = item.readAt === null;
              return (
                <View
                  key={item.id}
                  testID={`notification-inbox-item-${item.id}`}
                  style={[styles.item, unread && { borderColor: colors.primaryMuted, backgroundColor: colors.primarySoft }]}
                >
                  <View style={[styles.itemHeader, rowDirectionStyle(isRtl)]}>
                    <Text style={[styles.itemTitle, textDirectionStyle(isRtl), { color: colors.foreground }]}>
                      {item.taskTitle}
                    </Text>
                    {unread ? <View style={[styles.unreadDot, { backgroundColor: colors.primary }]} /> : null}
                  </View>
                  <Text style={[styles.description, textDirectionStyle(isRtl), { color: colors.foregroundMuted }]}>
                    {t("notifications.inbox.dueDate", { date: dueDate })}
                  </Text>
                  {unread ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("notifications.inbox.markRead")}
                      testID={`notification-inbox-mark-read-${item.id}`}
                      disabled={readingId !== null}
                      onPress={() => void markRead(item)}
                      style={({ pressed }) => [styles.markRead, pressed && styles.pressed]}
                    >
                      <Text style={[styles.markReadLabel, { color: colors.primary }]}>
                        {t("notifications.inbox.markRead")}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
          </View>
        )}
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
    messageCard: { gap: spacing.md, padding: spacing.xl },
    emptyCard: {
      gap: spacing.sm,
      padding: spacing.xl,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.xl,
      backgroundColor: colors.surface,
    },
    emptyTitle: { ...typography.h3 },
    list: { gap: spacing.md },
    item: {
      gap: spacing.sm,
      padding: spacing.lg,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.lg,
      backgroundColor: colors.surface,
    },
    itemHeader: { alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
    itemTitle: { ...typography.body, fontWeight: "700", flex: 1 },
    unreadDot: { width: 8, height: 8, borderRadius: radii.pill },
    markRead: { alignSelf: "flex-start", paddingVertical: spacing.xs, paddingHorizontal: spacing.sm },
    markReadLabel: { ...typography.small, fontWeight: "700" },
    message: { ...typography.small },
    pressed: { opacity: 0.76 },
  });
}
