import { useRouter, useSegments } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "./ui/Icon";
import type { IconName } from "./ui/Icon";
import { useI18n } from "../i18n";
import type { MessageKey } from "../i18n";
import { layout, radii, shadows, spacing, typography, type ColorTokens } from "../theme/tokens";
import { useTheme, useThemedStyles } from "../theme/ThemeProvider";

const DESTINATIONS: {
  key: "home" | "tasks" | "categories" | "more";
  label: MessageKey;
  href: "/(app)/home" | "/(app)/tasks" | "/(app)/categories" | "/(app)/more";
  icon: IconName;
}[] = [
  { key: "home", label: "navigation.home", href: "/(app)/home", icon: "home" },
  { key: "tasks", label: "navigation.tasks", href: "/(app)/tasks", icon: "tasks" },
  {
    key: "categories",
    label: "navigation.categories",
    href: "/(app)/categories",
    icon: "categories",
  },
  { key: "more", label: "navigation.more", href: "/(app)/more", icon: "more" },
];

export function AppBottomNavigation() {
  const { t, isRtl } = useI18n();
  const router = useRouter();
  const segments = useSegments() as string[];
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const isMainDestination =
    segments[0] === "(app)" &&
    segments.length === 2 &&
    DESTINATIONS.some(({ key }) => key === segments[1]);

  if (!isMainDestination) {
    return null;
  }

  const activeKey = segments[1];
  const showTaskCreate = activeKey === "tasks";
  const showCategoryCreate = activeKey === "categories";
  const createLabel = showTaskCreate
    ? t("tasks.add")
    : showCategoryCreate
      ? t("categories.add")
      : null;
  const createHref = showTaskCreate
    ? "/(app)/tasks/new"
    : showCategoryCreate
      ? "/(app)/categories/new"
      : null;

  return (
    <View
      testID="app-bottom-navigation-shell"
      style={[styles.shell, { paddingBottom: insets.bottom }]}
    >
      {createLabel && createHref ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={createLabel}
          testID="app-create-fab"
          onPress={() => router.push(createHref)}
          style={({ pressed }) => [
            styles.fab,
            isRtl ? styles.fabRtl : styles.fabLtr,
            { bottom: layout.tabBarHeight + insets.bottom + spacing.lg },
            pressed && styles.fabPressed,
          ]}
        >
          <Icon name="plus" color={theme.colors.onPrimary} size={24} />
        </Pressable>
      ) : null}

      <View
        testID="app-bottom-navigation"
        accessibilityRole="tablist"
        style={[styles.tabs, isRtl && styles.tabsRtl]}
      >
        {DESTINATIONS.map((destination) => {
          const selected = activeKey === destination.key;

          return (
            <Pressable
              key={destination.key}
              accessibilityRole="tab"
              accessibilityLabel={t(destination.label)}
              accessibilityState={{ selected }}
              testID={`app-tab-${destination.key}`}
              onPress={() => {
                if (!selected) {
                  router.navigate(destination.href);
                }
              }}
              style={({ pressed }) => [
                styles.tab,
                selected && styles.tabSelected,
                pressed && !selected && styles.tabPressed,
              ]}
            >
              <View style={styles.iconContainer}>
                <Icon
                  name={destination.icon}
                  color={selected ? styles.activeIcon.color : styles.inactiveIcon.color}
                  size={20}
                />
              </View>
              <Text
                numberOfLines={1}
                style={[
                  styles.tabLabel,
                  selected && styles.tabLabelSelected,
                ]}
              >
                {t(destination.label)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    shell: {
      position: "relative",
      backgroundColor: colors.tabBar,
      borderTopWidth: 1,
      borderTopColor: colors.tabBarBorder,
    },
    tabs: {
      minHeight: layout.tabBarHeight,
      flexDirection: "row",
      alignItems: "stretch",
      justifyContent: "space-around",
      paddingHorizontal: spacing.sm,
    },
    tabsRtl: {
      flexDirection: "row-reverse",
    },
    tab: {
      flex: 1,
      minHeight: layout.minTouchTarget,
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.xxs,
      paddingVertical: spacing.xs,
      borderRadius: radii.lg,
      borderCurve: "continuous",
    },
    tabSelected: {
      backgroundColor: colors.primarySoft,
    },
    tabPressed: {
      opacity: 0.72,
    },
    iconContainer: {
      minWidth: 40,
      minHeight: 28,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radii.pill,
    },
    activeIcon: {
      color: colors.primary,
    },
    inactiveIcon: {
      color: colors.tabBarInactive,
    },
    tabLabel: {
      ...typography.caption,
      maxWidth: "100%",
      color: colors.tabBarInactive,
      textAlign: "center",
    },
    tabLabelSelected: {
      color: colors.foreground,
      fontWeight: "700",
    },
    fab: {
      position: "absolute",
      zIndex: 2,
      width: 56,
      height: 56,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radii.pill,
      backgroundColor: colors.primary,
      boxShadow: shadows.fab,
    },
    fabLtr: {
      right: spacing.xxl,
    },
    fabRtl: {
      left: spacing.xxl,
    },
    fabPressed: {
      backgroundColor: colors.primaryPressed,
      transform: [{ scale: 0.96 }],
    },
  });
}
