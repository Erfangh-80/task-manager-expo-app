import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  rowDirectionStyle,
  textDirectionStyle,
  useI18n,
} from "../../../i18n";
import {
  colors,
  layout,
  radii,
  spacing,
  typography,
} from "../../../theme/tokens";
import { CategoryRow } from "../components/CategoryRow";
import { CategoriesEmptyState } from "../components/CategoriesEmptyState";
import { CategoriesErrorState } from "../components/CategoriesErrorState";
import { CategoriesSearchField } from "../components/CategoriesSearchField";
import { useCategories } from "../hooks/useCategories";
import type { Category } from "../types";

const SEARCH_DEBOUNCE_MS = 300;

function Separator() {
  return <View style={styles.separator} />;
}

export function CategoriesScreen() {
  const { t, isRtl } = useI18n();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    items,
    status,
    error,
    nextCursor,
    query,
    isLoadingMore,
    refresh,
    loadMore,
  } = useCategories();
  const [searchText, setSearchText] = useState("");

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  useEffect(() => {
    if (searchText === query) {
      return;
    }

    const timer = setTimeout(() => {
      void refresh(searchText);
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [query, refresh, searchText]);

  const handleRowPress = useCallback(
    (id: string) => {
      router.push({
        pathname: "/(app)/categories/[categoryId]",
        params: { categoryId: id },
      });
    },
    [router],
  );

  const handleClearSearch = useCallback(() => {
    setSearchText("");
    void refresh("");
  }, [refresh]);

  const handleAdd = useCallback(() => {
    router.push("/(app)/categories/new");
  }, [router]);

  const renderItem = useCallback(
    ({ item }: { item: Category }) => (
      <CategoryRow category={item} onPress={handleRowPress} />
    ),
    [handleRowPress],
  );

  const keyExtractor = useCallback((item: Category) => item.id, []);
  const hasQuery = query.trim().length > 0;
  const showInitialLoading = status === "loading" && items.length === 0;
  const showInitialError = status === "error" && items.length === 0;

  return (
    <View
      testID="categories-screen"
      style={[
        styles.root,
        { paddingTop: insets.top, paddingBottom: insets.bottom },
      ]}
    >
      <View style={[styles.header, rowDirectionStyle(isRtl)]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("categories.back")}
          testID="categories-back"
          hitSlop={8}
          onPress={() => router.back()}
          style={({ pressed }) => [
            styles.iconButton,
            pressed && styles.iconButtonPressed,
          ]}
        >
          <Text style={styles.backGlyph}>{isRtl ? "›" : "‹"}</Text>
        </Pressable>

        <View style={styles.headerText}>
          <Text style={[styles.title, textDirectionStyle(isRtl)]}>
            {t("categories.title")}
          </Text>
          <Text style={[styles.subtitle, textDirectionStyle(isRtl)]}>
            {t("categories.subtitle")}
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("categories.add")}
          testID="categories-add"
          hitSlop={8}
          onPress={handleAdd}
          style={({ pressed }) => [
            styles.iconButton,
            styles.addButton,
            pressed && styles.iconButtonPressed,
          ]}
        >
          <Text style={styles.addGlyph}>+</Text>
        </Pressable>
      </View>

      <View style={styles.searchContainer}>
        <CategoriesSearchField
          value={searchText}
          onChangeText={setSearchText}
          onClear={handleClearSearch}
        />
      </View>

      {status === "error" && items.length > 0 ? (
        <View
          testID="categories-refresh-error"
          style={[styles.refreshError, rowDirectionStyle(isRtl)]}
        >
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[styles.refreshErrorLabel, textDirectionStyle(isRtl)]}
          >
            {t("categories.refreshError")}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.retry")}
            testID="categories-refresh-error-retry"
            onPress={() => void refresh()}
            style={({ pressed }) => [
              styles.refreshErrorRetry,
              pressed && styles.iconButtonPressed,
            ]}
          >
            <Text style={[styles.refreshErrorRetryLabel, textDirectionStyle(isRtl)]}>
              {t("common.retry")}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {showInitialLoading ? (
        <View testID="categories-loading" style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingLabel, textDirectionStyle(isRtl)]}>
            {t("categories.loading")}
          </Text>
        </View>
      ) : showInitialError ? (
        <CategoriesErrorState
          title={t("categories.errorTitle")}
          body={t("categories.errorBody")}
          retryLabel={t("common.retry")}
          onRetry={() => void refresh()}
        />
      ) : (
        <FlatList
          testID="categories-list"
          data={items}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          ItemSeparatorComponent={Separator}
          contentContainerStyle={[
            styles.listContent,
            items.length === 0 && styles.listContentEmpty,
          ]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              testID="categories-refresh"
              refreshing={status === "refreshing"}
              onRefresh={() => void refresh()}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.4}
          ListEmptyComponent={
            hasQuery ? (
              <CategoriesEmptyState
                title={t("categories.noResultsTitle")}
                body={t("categories.noResultsBody")}
                actionLabel={t("categories.noResultsAction")}
                onAction={handleClearSearch}
                testID="categories-no-results"
              />
            ) : (
              <CategoriesEmptyState
                title={t("categories.emptyTitle")}
                body={t("categories.emptyBody")}
                actionLabel={t("categories.emptyAction")}
                onAction={handleAdd}
              />
            )
          }
          ListFooterComponent={
            isLoadingMore ? (
              <View testID="categories-load-more" style={styles.footer}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={[styles.footerLabel, textDirectionStyle(isRtl)]}>
                  {t("categories.loadingMore")}
                </Text>
              </View>
            ) : status !== "error" && error && items.length > 0 && nextCursor ? (
              <View style={styles.footer}>
                <Text style={[styles.footerLabel, textDirectionStyle(isRtl)]}>
                  {t("categories.loadMoreError")}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("common.retry")}
                  testID="categories-load-more-retry"
                  onPress={() => void loadMore()}
                  style={({ pressed }) => [
                    styles.retryButton,
                    pressed && styles.iconButtonPressed,
                  ]}
                >
                  <Text style={styles.retryLabel}>{t("common.retry")}</Text>
                </Pressable>
              </View>
            ) : undefined
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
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
  iconButton: {
    width: layout.minTouchTarget,
    height: layout.minTouchTarget,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.md,
  },
  addButton: {
    backgroundColor: colors.primarySoft,
  },
  iconButtonPressed: {
    opacity: 0.7,
  },
  backGlyph: {
    fontSize: 28,
    lineHeight: 32,
    color: colors.foreground,
  },
  addGlyph: {
    fontSize: 26,
    lineHeight: 30,
    fontWeight: "700",
    color: colors.primary,
  },
  searchContainer: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.md,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    padding: spacing.xl,
  },
  refreshError: {
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    marginHorizontal: spacing.xl,
    marginBottom: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.errorBorder,
    borderRadius: radii.md,
    backgroundColor: colors.errorBackground,
  },
  refreshErrorLabel: {
    ...typography.small,
    flex: 1,
    color: colors.error,
  },
  refreshErrorRetry: {
    minHeight: layout.minTouchTarget,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
  },
  refreshErrorRetryLabel: {
    ...typography.small,
    fontWeight: "700",
    color: colors.primary,
  },
  loadingLabel: {
    ...typography.body,
    color: colors.foregroundMuted,
  },
  listContent: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xxxl,
    paddingTop: spacing.sm,
  },
  listContentEmpty: {
    flexGrow: 1,
    justifyContent: "center",
  },
  separator: {
    height: spacing.md,
  },
  footer: {
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.xl,
  },
  footerLabel: {
    ...typography.small,
    color: colors.foregroundMuted,
    textAlign: "center",
  },
  retryButton: {
    minHeight: layout.minTouchTarget,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  retryLabel: {
    ...typography.small,
    fontWeight: "700",
    color: colors.primary,
  },
});
