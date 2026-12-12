import { StyleSheet, Text, View } from "react-native";

import { textDirectionStyle, useI18n } from "../../../i18n";
import { radii, spacing, typography, type ColorTokens } from "../../../theme/tokens";
import { useThemedStyles } from "../../../theme/ThemeProvider";
import type { TaskStatus } from "../types";

const STATUS_LABEL_KEY = {
  TODO: "tasks.status.todo",
  IN_PROGRESS: "tasks.status.inProgress",
  DONE: "tasks.status.done",
} as const;

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();
  const tone =
    status === "DONE"
      ? styles.done
      : status === "IN_PROGRESS"
        ? styles.inProgress
        : styles.todo;

  return (
    <View
      style={[styles.badge, tone]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Text style={[styles.label, textDirectionStyle(isRtl)]}>
        {t(STATUS_LABEL_KEY[status])}
      </Text>
    </View>
  );
}

export function taskStatusLabelKey(status: TaskStatus) {
  return STATUS_LABEL_KEY[status];
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    badge: {
      alignSelf: "flex-start",
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xxs,
      borderRadius: radii.pill,
      borderWidth: 1,
    },
    todo: {
      backgroundColor: colors.surfaceMuted,
      borderColor: colors.border,
    },
    inProgress: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primaryMuted,
    },
    done: {
      backgroundColor: colors.successBackground,
      borderColor: colors.successBorder,
    },
    label: {
      ...typography.small,
      fontWeight: "700",
      color: colors.foreground,
    },
  });
}
