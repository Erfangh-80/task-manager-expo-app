import { StyleSheet, Text, View } from "react-native";

import { textDirectionStyle, useI18n } from "../../../i18n";
import { radii, spacing, typography, type ColorTokens } from "../../../theme/tokens";
import { useThemedStyles } from "../../../theme/ThemeProvider";
import { SubmitButton } from "../../../components/ui/SubmitButton";

interface TasksEmptyStateProps {
  title: string;
  body: string;
  actionLabel?: string;
  onAction?(): void;
  testID?: string;
}

export function TasksEmptyState({
  title,
  body,
  actionLabel,
  onAction,
  testID = "tasks-empty",
}: TasksEmptyStateProps) {
  const styles = useThemedStyles(createStyles);

  const { isRtl } = useI18n();

  return (
    <View testID={testID} style={styles.container}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.icon}
      >
        <View style={styles.iconDot} />
      </View>
      <Text style={[styles.title, textDirectionStyle(isRtl)]}>{title}</Text>
      <Text style={[styles.body, textDirectionStyle(isRtl)]}>{body}</Text>
      {actionLabel && onAction ? (
        <View style={styles.action}>
          <SubmitButton
            label={actionLabel}
            onPress={onAction}
            testID={`${testID}-action`}
          />
        </View>
      ) : null}
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    container: {
      alignItems: "center",
      gap: spacing.md,
      paddingVertical: spacing.xxxl,
      paddingHorizontal: spacing.xl,
    },
    icon: {
      width: 56,
      height: 56,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radii.pill,
      backgroundColor: colors.primarySoft,
    },
    iconDot: {
      width: 20,
      height: 20,
      borderRadius: radii.pill,
      backgroundColor: colors.primary,
    },
    title: {
      ...typography.title,
      fontSize: 22,
      lineHeight: 30,
      textAlign: "center",
      color: colors.foreground,
    },
    body: {
      ...typography.body,
      textAlign: "center",
      color: colors.foregroundMuted,
    },
    action: {
      marginTop: spacing.sm,
      alignSelf: "stretch",
    },
  });
}
