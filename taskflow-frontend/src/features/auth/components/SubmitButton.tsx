import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
} from "react-native";

import {
  radii,
  spacing,
  typography,
  type ColorTokens,
} from "../../../theme/tokens";
import { useThemedStyles, useTheme } from "../../../theme/ThemeProvider";

interface SubmitButtonProps {
  label: string;
  onPress(): void;
  disabled?: boolean;
  loading?: boolean;
  variant?: "primary" | "secondary";
  testID?: string;
}

export function SubmitButton({
  label,
  onPress,
  disabled = false,
  loading = false,
  variant = "primary",
  testID,
}: SubmitButtonProps) {
  const colors = useTheme().theme.colors;
  const styles = useThemedStyles(createStyles);

  const isDisabled = disabled || loading;
  const isSecondary = variant === "secondary";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      testID={testID}
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.button,
        isSecondary ? styles.secondaryButton : styles.primaryButton,
        disabled && styles.disabled,
        pressed && !isDisabled && styles.pressed,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={isSecondary ? colors.foreground : colors.onPrimary}
        />
      ) : null}
      <Text
        style={[
          styles.label,
          isSecondary ? styles.secondaryLabel : styles.primaryLabel,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    button: {
      minHeight: 52,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.sm,
      paddingHorizontal: spacing.xl,
      borderWidth: 1,
      borderRadius: radii.md,
      borderCurve: "continuous",
    },
    primaryButton: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    secondaryButton: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
    },
    disabled: {
      opacity: 0.6,
    },
    pressed: {
      opacity: 0.88,
    },
    label: {
      ...typography.button,
    },
    primaryLabel: {
      color: colors.onPrimary,
    },
    secondaryLabel: {
      color: colors.foreground,
    },
  });
}
