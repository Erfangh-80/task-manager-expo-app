import { Pressable } from "react-native";
import type { PressableProps } from "react-native";

import { layout, radii, spacing } from "../../theme/tokens";
import { useTheme } from "../../theme/ThemeProvider";
import { Icon } from "./Icon";
import type { IconName } from "./Icon";

interface IconButtonProps {
  name: IconName;
  label: string;
  onPress: NonNullable<PressableProps["onPress"]>;
  onPressIn?: PressableProps["onPressIn"];
  testID?: string;
  hint?: string;
  disabled?: boolean;
  selected?: boolean;
  direction?: "start" | "end";
  variant?: "quiet" | "surface" | "primary";
  destructive?: boolean;
}

/** Accessible, theme-aware icon-only control with a platform-sized hit target. */
export function IconButton({
  name,
  label,
  onPress,
  onPressIn,
  testID,
  hint,
  disabled = false,
  selected,
  direction,
  variant = "quiet",
  destructive = false,
}: IconButtonProps) {
  const { theme } = useTheme();
  const colors = theme.colors;
  const isPrimary = variant === "primary";
  const isSurface = variant === "surface";
  const iconColor = destructive
    ? colors.destructive
    : isPrimary
      ? colors.onPrimary
      : selected
        ? colors.primary
        : colors.foregroundMuted;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{
        disabled,
        ...(selected === undefined ? {} : { selected }),
      }}
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      onPressIn={onPressIn}
      style={({ pressed }) => [
        {
          minWidth: layout.minTouchTarget,
          minHeight: layout.minTouchTarget,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: spacing.xs,
          borderRadius: radii.md,
          backgroundColor: isPrimary
            ? colors.primary
            : isSurface
              ? colors.surface
              : selected
                ? colors.primarySoft
                : "transparent",
          borderWidth: isSurface ? 1 : 0,
          borderColor: colors.border,
        },
        pressed && !disabled ? { opacity: 0.76 } : null,
        disabled ? { opacity: 0.56 } : null,
      ]}
    >
      <Icon name={name} color={iconColor} size={20} direction={direction} />
    </Pressable>
  );
}
