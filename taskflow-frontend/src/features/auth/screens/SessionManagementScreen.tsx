import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PropsWithChildren, ReactElement } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { ListRenderItem } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { ConfirmDialog } from "../../../components/ConfirmDialog";
import { IconButton } from "../../../components/ui/IconButton";
import { createSessionsApi } from "../api/sessions-api";
import { useAuth } from "../state/AuthProvider";
import type {
  ManagedSessionDto,
  SessionListQuery,
  SessionRevokedReason,
  SessionStatusFilter,
} from "../types";
import {
  rowDirectionStyle,
  textDirectionStyle,
  useI18n,
} from "../../../i18n";
import type { Locale, MessageKey } from "../../../i18n";
import {
  layout,
  radii,
  spacing,
  typography,
  type ColorTokens,
} from "../../../theme/tokens";
import { useThemedStyles, useTheme } from "../../../theme/ThemeProvider";

const PAGE_SIZE = 20;
const FILTERS: readonly SessionStatusFilter[] = ["active", "revoked", "all"];

const REASON_MESSAGES: Record<SessionRevokedReason, MessageKey> = {
  LOGOUT: "sessions.reason.logout",
  REVOKE: "sessions.reason.revoke",
  REVOKE_ALL: "sessions.reason.revokeAll",
  PASSWORD_CHANGE: "sessions.reason.passwordChange",
  PASSWORD_RESET: "sessions.reason.passwordReset",
  REUSE_DETECTED: "sessions.reason.reuseDetected",
  ADMIN: "sessions.reason.admin",
  EXPIRED: "sessions.reason.expired",
};

interface RevokeSessionAction {
  kind: "revoke";
  session: ManagedSessionDto;
}

interface RevokeAllAction {
  kind: "revokeAll";
}

type ConfirmationAction = RevokeSessionAction | RevokeAllAction;

const timestampFormatters = new Map<Locale, Intl.DateTimeFormat | null>();

interface SuccessMessage {
  key: MessageKey;
  count?: number;
}

function formatTimestamp(value: string, locale: Locale): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  try {
    if (!timestampFormatters.has(locale)) {
      const formatter = new Intl.DateTimeFormat(
        locale === "fa" ? "fa-IR-u-ca-persian" : "en-GB",
        { dateStyle: "medium", timeStyle: "short" },
      );
      timestampFormatters.set(locale, formatter);
    }

    return timestampFormatters.get(locale)?.format(date) ?? date.toISOString();
  } catch {
    timestampFormatters.set(locale, null);
    return date.toISOString();
  }
}

function appendUnique(
  current: ManagedSessionDto[],
  incoming: ManagedSessionDto[],
): ManagedSessionDto[] {
  const seen = new Set(current.map((session) => session.id));
  return [...current, ...incoming.filter((session) => !seen.has(session.id))];
}

function ActionButton({
  children,
  label,
  onPress,
  testID,
  disabled = false,
  destructive = false,
  selected,
}: PropsWithChildren<{
  label: string;
  onPress(): void;
  testID: string;
  disabled?: boolean;
  destructive?: boolean;
  selected?: boolean;
}>): ReactElement {
  const styles = useThemedStyles(createStyles);

  return (
    <Pressable
      accessibilityRole={selected === undefined ? "button" : "radio"}
      accessibilityLabel={label}
      accessibilityState={{
        disabled,
        ...(selected === undefined ? {} : { selected }),
      }}
      disabled={disabled}
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionButton,
        selected && styles.filterSelected,
        destructive && styles.destructiveButton,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      {children}
    </Pressable>
  );
}

export function SessionManagementScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { requestWithAuth, clearLocalSession } = useAuth();
  const { t, locale, setLocale, isRtl } = useI18n();
  const styles = useThemedStyles(createStyles);
  const colors = useTheme().theme.colors;
  const api = useMemo(() => createSessionsApi(requestWithAuth), [requestWithAuth]);

  const [filter, setFilter] = useState<SessionStatusFilter>("active");
  const [sessions, setSessions] = useState<ManagedSessionDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [initialError, setInitialError] = useState(false);
  const [refreshError, setRefreshError] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [confirmation, setConfirmation] = useState<ConfirmationAction | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [pendingSessionId, setPendingSessionId] = useState<string | null>(null);
  const [isRevokeAllPending, setIsRevokeAllPending] = useState(false);
  const [success, setSuccess] = useState<SuccessMessage | null>(null);

  const requestSequenceRef = useRef(0);
  const pageSequenceRef = useRef(0);
  const activeControllerRef = useRef<AbortController | null>(null);
  const hasLoadedRef = useRef(false);

  const listQuery = useCallback(
    (cursor?: string): SessionListQuery => ({
      status: filter,
      limit: PAGE_SIZE,
      ...(cursor === undefined ? {} : { cursor }),
    }),
    [filter],
  );

  const loadFirstPage = useCallback(async (): Promise<void> => {
    activeControllerRef.current?.abort();
    const controller = new AbortController();
    activeControllerRef.current = controller;
    const requestSequence = ++requestSequenceRef.current;
    const isInitialRequest = !hasLoadedRef.current;

    setLoadMoreError(false);
    setIsLoadingMore(false);
    pageSequenceRef.current += 1;

    if (isInitialRequest) {
      setIsLoading(true);
      setInitialError(false);
    } else {
      setIsRefreshing(true);
      setRefreshError(false);
    }

    try {
      const page = await api.list(listQuery(), controller.signal);

      if (
        controller.signal.aborted ||
        requestSequence !== requestSequenceRef.current
      ) {
        return;
      }

      setSessions(page.items);
      setNextCursor(page.nextCursor);
      setInitialError(false);
      setRefreshError(false);
      hasLoadedRef.current = true;
    } catch {
      if (
        controller.signal.aborted ||
        requestSequence !== requestSequenceRef.current
      ) {
        return;
      }

      if (isInitialRequest) {
        setInitialError(true);
      } else {
        setRefreshError(true);
      }
    } finally {
      if (
        !controller.signal.aborted &&
        requestSequence === requestSequenceRef.current
      ) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, [api, listQuery]);

  useEffect(() => {
    let active = true;

    void Promise.resolve().then(() => {
      if (active) {
        void loadFirstPage();
      }
    });

    return () => {
      active = false;
      activeControllerRef.current?.abort();
      requestSequenceRef.current += 1;
      pageSequenceRef.current += 1;
    };
  }, [filter, loadFirstPage]);

  const loadMore = useCallback(async (): Promise<void> => {
    if (!nextCursor || isLoadingMore) {
      return;
    }

    const requestSequence = requestSequenceRef.current;
    const pageSequence = ++pageSequenceRef.current;
    const cursor = nextCursor;

    setIsLoadingMore(true);
    setLoadMoreError(false);

    try {
      // The generation number prevents stale pagination results from being
      // appended after a refresh or filter change.
      const page = await api.list(listQuery(cursor));

      if (
        requestSequence !== requestSequenceRef.current ||
        pageSequence !== pageSequenceRef.current
      ) {
        return;
      }

      setSessions((current) => appendUnique(current, page.items));
      setNextCursor(page.nextCursor);
      setLoadMoreError(false);
    } catch {
      if (
        requestSequence === requestSequenceRef.current &&
        pageSequence === pageSequenceRef.current
      ) {
        setLoadMoreError(true);
      }
    } finally {
      if (
        requestSequence === requestSequenceRef.current &&
        pageSequence === pageSequenceRef.current
      ) {
        setIsLoadingMore(false);
      }
    }
  }, [api, isLoadingMore, listQuery, nextCursor]);

  const openRevokeConfirmation = useCallback((session: ManagedSessionDto) => {
    setDialogError(null);
    setConfirmation({ kind: "revoke", session });
  }, []);

  const confirmAction = useCallback(async (): Promise<void> => {
    if (!confirmation || pendingSessionId || isRevokeAllPending) {
      return;
    }

    setDialogError(null);

    if (confirmation.kind === "revoke") {
      const { session } = confirmation;
      setPendingSessionId(session.id);

      try {
        await api.revoke(session.id);
        setConfirmation(null);

        if (session.isCurrent) {
          await clearLocalSession();
          router.replace("/(auth)/login");
          return;
        }

        setSuccess({ key: "sessions.success.revoke" });
        await loadFirstPage();
      } catch {
        setDialogError(t("sessions.errors.action"));
      } finally {
        setPendingSessionId(null);
      }
      return;
    }

    setIsRevokeAllPending(true);

    try {
      const result = await api.revokeAll();
      setConfirmation(null);
      setSuccess({
        key:
          result.revokedCount === 1
            ? "sessions.success.revokeAll.one"
            : "sessions.success.revokeAll.many",
        count: result.revokedCount,
      });
      await loadFirstPage();
    } catch {
      setDialogError(t("sessions.errors.action"));
    } finally {
      setIsRevokeAllPending(false);
    }
  }, [
    api,
    clearLocalSession,
    confirmation,
    isRevokeAllPending,
    loadFirstPage,
    pendingSessionId,
    router,
    t,
  ]);

  const cancelConfirmation = useCallback(() => {
    if (pendingSessionId || isRevokeAllPending) {
      return;
    }
    setConfirmation(null);
    setDialogError(null);
  }, [isRevokeAllPending, pendingSessionId]);

  const renderSession = useCallback<ListRenderItem<ManagedSessionDto>>(
    ({ item }) => (
      <SessionCard
        session={item}
        locale={locale}
        isRtl={isRtl}
        t={t}
        styles={styles}
        onRevoke={() => openRevokeConfirmation(item)}
        revokeLabel={t(item.isCurrent ? "sessions.signOutCurrent" : "sessions.revoke")}
      />
    ),
    [isRtl, locale, openRevokeConfirmation, styles, t],
  );

  const emptyState: ReactElement | null = isLoading ? (
    <View testID="sessions-loading" style={styles.stateBox}>
      <ActivityIndicator color={colors.primary} />
      <Text style={[styles.stateText, textDirectionStyle(isRtl)]}>
        {t("sessions.loading")}
      </Text>
    </View>
  ) : initialError ? (
    <View style={styles.stateBox}>
      <Text
        testID="sessions-error"
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={[styles.errorTitle, textDirectionStyle(isRtl)]}
      >
        {t("sessions.errorTitle")}
      </Text>
      <Text style={[styles.stateText, textDirectionStyle(isRtl)]}>
        {t("sessions.errorBody")}
      </Text>
      <ActionButton
        label={t("common.retry")}
        testID="sessions-refresh-retry"
        onPress={() => void loadFirstPage()}
      >
        <Text style={styles.primaryButtonText}>{t("common.retry")}</Text>
      </ActionButton>
    </View>
  ) : sessions.length === 0 ? (
    <View testID="sessions-empty" style={styles.stateBox}>
      <Text accessibilityRole="header" style={[styles.emptyTitle, textDirectionStyle(isRtl)]}>
        {t("sessions.emptyTitle")}
      </Text>
      <Text style={[styles.stateText, textDirectionStyle(isRtl)]}>
        {t("sessions.emptyBody")}
      </Text>
      <ActionButton
        label={t("sessions.refresh")}
        testID="sessions-refresh-retry"
        disabled={isRefreshing}
        onPress={() => void loadFirstPage()}
      >
        <Text style={styles.linkButtonText}>{t("sessions.refresh")}</Text>
      </ActionButton>
    </View>
  ) : null;

  const header = (
    <View style={styles.contentHeader}>
      <View style={[styles.navigation, rowDirectionStyle(isRtl)]}>
        <IconButton
          name="chevron"
          direction="start"
          label={t("sessions.back")}
          onPress={() => router.back()}
          testID="sessions-back"
          variant="surface"
        />
        <View style={[styles.languageOptions, rowDirectionStyle(isRtl)]}>
          {(["fa", "en"] as const).map((option) => (
            <ActionButton
              key={option}
              label={t(option === "fa" ? "language.persian" : "language.english")}
              selected={locale === option}
              testID={`sessions-language-${option}`}
              onPress={() => setLocale(option)}
            >
              <Text
                style={[
                  styles.filterText,
                  locale === option && styles.filterTextSelected,
                ]}
              >
                {t(option === "fa" ? "language.persian" : "language.english")}
              </Text>
            </ActionButton>
          ))}
        </View>
      </View>

      <View style={styles.headingBlock}>
        <Text accessibilityRole="header" style={[styles.title, textDirectionStyle(isRtl)]}>
          {t("sessions.title")}
        </Text>
        <Text style={[styles.subtitle, textDirectionStyle(isRtl)]}>
          {t("sessions.subtitle")}
        </Text>
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionLabel, textDirectionStyle(isRtl)]}>
          {t("sessions.filterLabel")}
        </Text>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={t("sessions.filterLabel")}
          style={[styles.filterRow, rowDirectionStyle(isRtl)]}
        >
          {FILTERS.map((option) => (
            <ActionButton
              key={option}
              label={t(`sessions.filter.${option}` as MessageKey)}
              selected={filter === option}
              testID={`sessions-filter-${option}`}
              onPress={() => {
                if (filter !== option) {
                  activeControllerRef.current?.abort();
                  requestSequenceRef.current += 1;
                  pageSequenceRef.current += 1;
                  hasLoadedRef.current = false;
                  setSessions([]);
                  setNextCursor(null);
                  setIsLoading(true);
                  setIsRefreshing(false);
                  setIsLoadingMore(false);
                  setInitialError(false);
                  setRefreshError(false);
                  setLoadMoreError(false);
                  setSuccess(null);
                  setFilter(option);
                }
              }}
            >
              <Text
                style={[
                  styles.filterText,
                  filter === option && styles.filterTextSelected,
                ]}
              >
                {t(`sessions.filter.${option}` as MessageKey)}
              </Text>
            </ActionButton>
          ))}
        </View>
      </View>

      <View style={[styles.headerActions, rowDirectionStyle(isRtl)]}>
        <ActionButton
          label={t("sessions.revokeAll")}
          testID="sessions-revoke-all"
          destructive
          onPress={() => {
            setDialogError(null);
            setConfirmation({ kind: "revokeAll" });
          }}
        >
          <Text style={styles.destructiveButtonText}>{t("sessions.revokeAll")}</Text>
        </ActionButton>
        <ActionButton
          label={t("sessions.refresh")}
          testID="sessions-refresh"
          disabled={isLoading || isRefreshing}
          onPress={() => void loadFirstPage()}
        >
          <Text style={styles.linkButtonText}>{t("sessions.refresh")}</Text>
        </ActionButton>
      </View>

      {success ? (
        <Text
          testID="sessions-success"
          accessibilityRole="status"
          accessibilityLiveRegion="polite"
          style={[styles.successMessage, textDirectionStyle(isRtl)]}
        >
          {t(success.key, success.count === undefined ? undefined : { count: success.count })}
        </Text>
      ) : null}

      {refreshError ? (
        <View style={[styles.inlineNotice, styles.errorNotice]}>
          <Text
            testID="sessions-refresh-error"
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[styles.noticeText, textDirectionStyle(isRtl)]}
          >
            {t("sessions.refreshError")}
          </Text>
          <ActionButton
            label={t("common.retry")}
            testID="sessions-refresh-error-retry"
            onPress={() => void loadFirstPage()}
          >
            <Text style={styles.linkButtonText}>{t("common.retry")}</Text>
          </ActionButton>
        </View>
      ) : null}
    </View>
  );

  return (
    <View
      testID="session-management-screen"
      style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
    >
      <FlatList
        testID="sessions-list"
        data={sessions}
        renderItem={renderSession}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={header}
        ListEmptyComponent={emptyState ?? undefined}
        ListFooterComponent={
          <View style={styles.footer}>
            {isLoadingMore ? (
              <View style={[styles.loadingMore, rowDirectionStyle(isRtl)]}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={[styles.stateText, textDirectionStyle(isRtl)]}>
                  {t("sessions.loadingMore")}
                </Text>
              </View>
            ) : loadMoreError ? (
              <View style={styles.inlineNotice}>
                <Text
                  testID="sessions-load-more-error"
                  accessibilityRole="alert"
                  style={[styles.noticeText, textDirectionStyle(isRtl)]}
                >
                  {t("sessions.loadMoreError")}
                </Text>
                <ActionButton
                  label={t("common.retry")}
                  testID="sessions-load-more-retry"
                  onPress={() => void loadMore()}
                >
                  <Text style={styles.linkButtonText}>{t("common.retry")}</Text>
                </ActionButton>
              </View>
            ) : nextCursor ? (
              <ActionButton
                label={t("sessions.loadMore")}
                testID="sessions-load-more"
                onPress={() => void loadMore()}
              >
                <Text style={styles.linkButtonText}>{t("sessions.loadMore")}</Text>
              </ActionButton>
            ) : null}
          </View>
        }
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void loadFirstPage()}
            tintColor={colors.primary}
          />
        }
        accessibilityRole="list"
      />

      <ConfirmDialog
        visible={confirmation !== null}
        title={
          confirmation?.kind === "revokeAll"
            ? t("sessions.revokeAllConfirm.title")
            : confirmation?.kind === "revoke" && confirmation.session.isCurrent
              ? t("sessions.revokeCurrentConfirm.title")
              : t("sessions.revokeConfirm.title")
        }
        body={
          confirmation?.kind === "revokeAll"
            ? t("sessions.revokeAllConfirm.body")
            : confirmation?.kind === "revoke" && confirmation.session.isCurrent
              ? t("sessions.revokeCurrentConfirm.body")
              : t("sessions.revokeConfirm.body")
        }
        cancelLabel={t("sessions.confirm.cancel")}
        confirmLabel={
          confirmation?.kind === "revokeAll"
            ? t("sessions.revokeAllConfirm.confirm")
            : confirmation?.kind === "revoke" && confirmation.session.isCurrent
              ? t("sessions.revokeCurrentConfirm.confirm")
              : t("sessions.revokeConfirm.confirm")
        }
        pendingLabel={t("sessions.confirm.pending")}
        pending={isRevokeAllPending || pendingSessionId !== null}
        error={dialogError}
        onCancel={cancelConfirmation}
        onConfirm={() => void confirmAction()}
        testID={
          confirmation?.kind === "revokeAll"
            ? "sessions-revoke-all-dialog"
            : "sessions-revoke-dialog"
        }
      />
    </View>
  );
}

function SessionCard({
  session,
  locale,
  isRtl,
  t,
  styles,
  onRevoke,
  revokeLabel,
}: {
  session: ManagedSessionDto;
  locale: Locale;
  isRtl: boolean;
  t(key: MessageKey, params?: Record<string, string | number>): string;
  styles: ReturnType<typeof createStyles>;
  onRevoke(): void;
  revokeLabel: string;
}) {
  const platformFallback = session.device.platform
    ? t(`sessions.device.${session.device.platform}` as MessageKey)
    : t("sessions.device.unknown");
  const deviceTitle = session.device.label?.trim() || platformFallback;

  return (
    <View
      testID={`session-row-${session.id}`}
      style={styles.sessionCard}
    >
      <View style={[styles.sessionHeading, rowDirectionStyle(isRtl)]}>
        <Text style={[styles.deviceTitle, textDirectionStyle(isRtl)]}>
          {deviceTitle}
        </Text>
        <View
          testID={`session-status-${session.id}`}
          style={[
            styles.statusBadge,
            session.status === "active"
              ? styles.activeBadge
              : session.status === "expired"
                ? styles.expiredBadge
                : styles.revokedBadge,
          ]}
        >
          <Text style={styles.statusBadgeText}>
            {t(`sessions.status.${session.status}` as MessageKey)}
          </Text>
        </View>
      </View>

      {session.isCurrent ? (
        <Text
          testID={`session-current-${session.id}`}
          style={[styles.currentLabel, textDirectionStyle(isRtl)]}
        >
          {t("sessions.current")}
        </Text>
      ) : null}

      {session.device.appVersion ? (
        <Text style={[styles.metadataText, textDirectionStyle(isRtl)]}>
          {t("sessions.appVersion", { version: session.device.appVersion })}
        </Text>
      ) : null}

      <Text style={[styles.metadataText, textDirectionStyle(isRtl)]}>
        {t("sessions.createdAt", { date: formatTimestamp(session.createdAt, locale) })}
      </Text>
      <Text style={[styles.metadataText, textDirectionStyle(isRtl)]}>
        {t("sessions.lastSeenAt", { date: formatTimestamp(session.lastSeenAt, locale) })}
      </Text>
      <Text style={[styles.metadataText, textDirectionStyle(isRtl)]}>
        {t("sessions.expiresAt", { date: formatTimestamp(session.expiresAt, locale) })}
      </Text>
      {session.revokedReason ? (
        <Text style={[styles.metadataText, textDirectionStyle(isRtl)]}>
          {t("sessions.revokedReason", {
            reason: t(REASON_MESSAGES[session.revokedReason]),
          })}
        </Text>
      ) : null}

      {session.status !== "revoked" ? (
        <ActionButton
          label={revokeLabel}
          testID={`session-revoke-${session.id}`}
          destructive
          onPress={onRevoke}
        >
          <Text style={styles.destructiveButtonText}>{revokeLabel}</Text>
        </ActionButton>
      ) : null}
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.background,
    },
    listContent: {
      flexGrow: 1,
      gap: spacing.md,
      paddingHorizontal: spacing.xl,
      paddingTop: spacing.md,
      paddingBottom: spacing.xxxl,
    },
    contentHeader: {
      gap: spacing.lg,
      paddingBottom: spacing.md,
    },
    navigation: {
      minHeight: layout.minTouchTarget,
      alignItems: "center",
      gap: spacing.md,
    },
    languageOptions: {
      flex: 1,
      justifyContent: "flex-end",
      gap: spacing.xs,
    },
    headingBlock: {
      gap: spacing.xs,
    },
    title: {
      ...typography.title,
      color: colors.foreground,
    },
    subtitle: {
      ...typography.body,
      color: colors.foregroundMuted,
    },
    section: {
      gap: spacing.sm,
    },
    headerActions: {
      flexWrap: "wrap",
      gap: spacing.sm,
    },
    sectionLabel: {
      ...typography.label,
      color: colors.foregroundMuted,
    },
    filterRow: {
      flexWrap: "wrap",
      gap: spacing.sm,
    },
    actionButton: {
      minHeight: layout.minTouchTarget,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: spacing.lg,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.md,
      backgroundColor: colors.surface,
    },
    filterSelected: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    destructiveButton: {
      borderColor: colors.destructiveBorder,
      backgroundColor: colors.destructiveBackground,
    },
    disabled: {
      opacity: 0.58,
    },
    pressed: {
      opacity: 0.78,
    },
    filterText: {
      ...typography.label,
      color: colors.foregroundMuted,
    },
    filterTextSelected: {
      color: colors.primary,
      fontWeight: "700",
    },
    primaryButtonText: {
      ...typography.button,
      color: colors.primary,
    },
    destructiveButtonText: {
      ...typography.button,
      color: colors.destructive,
    },
    linkButtonText: {
      ...typography.button,
      color: colors.primary,
    },
    successMessage: {
      ...typography.bodySmall,
      color: colors.success,
      padding: spacing.md,
      borderWidth: 1,
      borderColor: colors.successBorder,
      borderRadius: radii.md,
      backgroundColor: colors.successBackground,
    },
    inlineNotice: {
      gap: spacing.sm,
      alignItems: "flex-start",
      padding: spacing.md,
      borderRadius: radii.md,
      backgroundColor: colors.surfaceMuted,
    },
    errorNotice: {
      borderWidth: 1,
      borderColor: colors.destructiveBorder,
      backgroundColor: colors.destructiveBackground,
    },
    noticeText: {
      ...typography.bodySmall,
      color: colors.foreground,
    },
    stateBox: {
      flexGrow: 1,
      minHeight: 180,
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.md,
      paddingVertical: spacing.xxl,
    },
    stateText: {
      ...typography.bodySmall,
      color: colors.foregroundMuted,
      textAlign: "center",
    },
    emptyTitle: {
      ...typography.h3,
      color: colors.foreground,
      textAlign: "center",
    },
    errorTitle: {
      ...typography.h3,
      color: colors.destructive,
      textAlign: "center",
    },
    footer: {
      paddingTop: spacing.sm,
      gap: spacing.sm,
    },
    loadingMore: {
      minHeight: layout.minTouchTarget,
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.sm,
    },
    sessionCard: {
      gap: spacing.sm,
      padding: spacing.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.xl,
    },
    sessionHeading: {
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: spacing.md,
    },
    deviceTitle: {
      ...typography.h3,
      flex: 1,
      color: colors.foreground,
    },
    statusBadge: {
      minHeight: 30,
      justifyContent: "center",
      paddingHorizontal: spacing.md,
      borderWidth: 1,
      borderRadius: radii.pill,
    },
    activeBadge: {
      borderColor: colors.successBorder,
      backgroundColor: colors.successBackground,
    },
    expiredBadge: {
      borderColor: colors.warningBorder,
      backgroundColor: colors.warningBackground,
    },
    revokedBadge: {
      borderColor: colors.border,
      backgroundColor: colors.surfaceMuted,
    },
    statusBadgeText: {
      ...typography.caption,
      color: colors.foreground,
    },
    currentLabel: {
      ...typography.label,
      color: colors.primary,
    },
    metadataText: {
      ...typography.bodySmall,
      color: colors.foregroundMuted,
    },
  });
}
