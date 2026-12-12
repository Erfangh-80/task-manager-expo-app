import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { rowDirectionStyle, textDirectionStyle, useI18n } from "../i18n";
import {
  layout,
  radii,
  shadows,
  spacing,
  typography,
  type ColorTokens,
} from "../theme/tokens";
import { useThemedStyles, useTheme } from "../theme/ThemeProvider";

interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  body: string;
  cancelLabel: string;
  confirmLabel: string;
  pendingLabel?: string;
  pending?: boolean;
  error?: string | null;
  onCancel(): void;
  onConfirm(): void;
  reviewLabel?: string;
  onReview?(): void;
  reviewTestID?: string;
  testID?: string;
}

export function ConfirmDialog({
  visible,
  title,
  body,
  cancelLabel,
  confirmLabel,
  pendingLabel,
  pending = false,
  error,
  onCancel,
  onConfirm,
  reviewLabel,
  onReview,
  reviewTestID,
  testID = "confirm-dialog",
}: ConfirmDialogProps) {
  const colors = useTheme().theme.colors;
  const styles = useThemedStyles(createStyles);

  const { isRtl } = useI18n();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onCancel}
    >
      <View style={styles.overlay}>
        <View
          testID={testID}
          accessibilityViewIsModal
          style={styles.card}
        >
          <Text
            accessibilityRole="header"
            style={[styles.title, textDirectionStyle(isRtl)]}
          >
            {title}
          </Text>
          <Text style={[styles.body, textDirectionStyle(isRtl)]}>{body}</Text>

          {reviewLabel && onReview ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={reviewLabel}
              accessibilityState={{ disabled: pending }}
              disabled={pending}
              testID={reviewTestID ?? `${testID}-review`}
              onPress={onReview}
              style={({ pressed }) => [
                styles.reviewButton,
                pressed && !pending && styles.pressed,
              ]}
            >
              <Text style={styles.reviewLabel}>{reviewLabel}</Text>
            </Pressable>
          ) : null}

          {error ? (
            <Text
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={[styles.error, textDirectionStyle(isRtl)]}
            >
              {error}
            </Text>
          ) : null}

          <View style={[styles.actions, rowDirectionStyle(isRtl)]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={cancelLabel}
              accessibilityState={{ disabled: pending }}
              testID={`${testID}-cancel`}
              disabled={pending}
              onPress={onCancel}
              style={({ pressed }) => [
                styles.button,
                styles.cancelButton,
                pending && styles.disabled,
                pressed && !pending && styles.pressed,
              ]}
            >
              <Text style={styles.cancelLabel}>{cancelLabel}</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={pending ? pendingLabel ?? confirmLabel : confirmLabel}
              accessibilityState={{ disabled: pending, busy: pending }}
              testID={`${testID}-confirm`}
              disabled={pending}
              onPress={onConfirm}
              style={({ pressed }) => [
                styles.button,
                styles.confirmButton,
                pending && styles.disabled,
                pressed && !pending && styles.pressed,
              ]}
            >
              {pending ? (
                <ActivityIndicator size="small" color={colors.onPrimary} />
              ) : null}
              <Text style={styles.confirmLabel}>
                {pending ? pendingLabel ?? confirmLabel : confirmLabel}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    overlay: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      padding: spacing.xl,
      backgroundColor: colors.overlay,
    },
    card: {
      width: "100%",
      maxWidth: 400,
      gap: spacing.lg,
      padding: spacing.xxl,
      backgroundColor: colors.surface,
      borderRadius: radii.xxl,
      borderCurve: "continuous",
      boxShadow: shadows.card,
    },
    title: {
      ...typography.title,
      fontSize: 22,
      lineHeight: 30,
      color: colors.foreground,
    },
    body: {
      ...typography.body,
      color: colors.foregroundMuted,
    },
    error: {
      ...typography.small,
      color: colors.error,
    },
    reviewButton: {
      minHeight: layout.minTouchTarget,
      alignSelf: "flex-start",
      justifyContent: "center",
      paddingHorizontal: spacing.sm,
      borderRadius: radii.sm,
    },
    reviewLabel: {
      ...typography.button,
      color: colors.primary,
      textDecorationLine: "underline",
    },
    actions: {
      gap: spacing.md,
    },
    button: {
      minHeight: layout.minTouchTarget,
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      borderWidth: 1,
      borderRadius: radii.md,
      borderCurve: "continuous",
    },
    cancelButton: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
    },
    confirmButton: {
      backgroundColor: colors.error,
      borderColor: colors.error,
    },
    disabled: {
      opacity: 0.6,
    },
    pressed: {
      opacity: 0.88,
    },
    cancelLabel: {
      ...typography.button,
      color: colors.foreground,
    },
    confirmLabel: {
      ...typography.button,
      color: colors.onPrimary,
    },
  });
}
