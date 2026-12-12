import { useState } from "react";
import type { ComponentRef, RefObject } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { TextInputProps } from "react-native";

import {
  inputDirectionStyle,
  rowDirectionStyle,
  textDirectionStyle,
  useI18n,
} from "../../../i18n";
import type { MessageKey } from "../../../i18n";
import {
  colors,
  layout,
  radii,
  shadows,
  spacing,
  typography,
} from "../../../theme/tokens";

interface FormFieldProps {
  label: string;
  value: string;
  onChangeText(value: string): void;
  onBlur?(): void;
  placeholder?: string;
  helper?: string;
  error?: MessageKey | null;
  testID?: string;
  secureTextEntry?: boolean;
  autoCapitalize?: TextInputProps["autoCapitalize"];
  keyboardType?: TextInputProps["keyboardType"];
  autoComplete?: TextInputProps["autoComplete"];
  textContentType?: TextInputProps["textContentType"];
  returnKeyType?: TextInputProps["returnKeyType"];
  onSubmitEditing?(): void;
  autoCorrect?: boolean;
  spellCheck?: boolean;
  ltrInput?: boolean;
  inputRef?: RefObject<ComponentRef<typeof TextInput> | null>;
}

export function FormField({
  label,
  value,
  onChangeText,
  onBlur,
  placeholder,
  helper,
  error,
  testID,
  secureTextEntry,
  autoCapitalize,
  keyboardType,
  autoComplete,
  textContentType,
  returnKeyType,
  onSubmitEditing,
  autoCorrect = false,
  spellCheck = false,
  ltrInput,
  inputRef,
}: FormFieldProps) {
  const { t, isRtl } = useI18n();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const isSecret = Boolean(secureTextEntry);
  const helperText = error ? t(error) : helper;

  return (
    <View style={styles.field}>
      <Text style={[styles.label, textDirectionStyle(isRtl)]}>{label}</Text>

      <View
        style={[
          styles.inputShell,
          rowDirectionStyle(isRtl),
          focused && styles.inputShellFocused,
          error && styles.inputShellError,
        ]}
      >
        <TextInput
          ref={inputRef}
          testID={testID}
          value={value}
          onChangeText={onChangeText}
          onBlur={() => {
            setFocused(false);
            onBlur?.();
          }}
          onFocus={() => setFocused(true)}
          placeholder={placeholder}
          placeholderTextColor={colors.foregroundSubtle}
          selectionColor={colors.primary}
          secureTextEntry={isSecret && !revealed}
          autoCapitalize={autoCapitalize}
          keyboardType={keyboardType}
          autoComplete={autoComplete}
          textContentType={textContentType}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          autoCorrect={autoCorrect}
          spellCheck={spellCheck}
          accessibilityLabel={label}
          accessibilityHint={helperText}
          style={[styles.input, inputDirectionStyle(isRtl, ltrInput)]}
        />

        {isSecret ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(
              revealed
                ? "auth.fields.hidePassword"
                : "auth.fields.showPassword",
            )}
            accessibilityState={{ selected: revealed }}
            testID={testID ? `${testID}-visibility` : undefined}
            hitSlop={8}
            onPress={() => setRevealed((current) => !current)}
            style={({ pressed }) => [
              styles.revealButton,
              pressed && styles.revealButtonPressed,
            ]}
          >
            <Text style={styles.revealLabel}>
              {t(
                revealed
                  ? "auth.fields.hidePassword"
                  : "auth.fields.showPassword",
              )}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {helperText ? (
        <Text
          testID={
            testID
              ? `${testID}-${error ? "error" : "helper"}`
              : undefined
          }
          accessibilityRole={error ? "alert" : undefined}
          accessibilityLiveRegion={error ? "polite" : undefined}
          style={[
            styles.helper,
            error ? styles.errorText : null,
            textDirectionStyle(isRtl),
          ]}
        >
          {helperText}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: spacing.sm,
  },
  label: {
    ...typography.label,
    color: colors.foreground,
  },
  inputShell: {
    minHeight: 52,
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.surfaceMuted,
    borderCurve: "continuous",
  },
  inputShellFocused: {
    borderColor: colors.primary,
    backgroundColor: colors.surface,
    boxShadow: shadows.focus,
  },
  inputShellError: {
    borderColor: colors.error,
  },
  input: {
    ...typography.input,
    flex: 1,
    minHeight: layout.minTouchTarget,
    paddingVertical: spacing.md,
    color: colors.foreground,
    outlineWidth: 0,
  },
  revealButton: {
    minWidth: layout.minTouchTarget,
    minHeight: layout.minTouchTarget,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xs,
    borderRadius: radii.sm,
  },
  revealButtonPressed: {
    backgroundColor: colors.primarySoft,
  },
  revealLabel: {
    ...typography.small,
    fontWeight: "700",
    color: colors.primary,
  },
  helper: {
    ...typography.small,
    color: colors.foregroundMuted,
  },
  errorText: {
    color: colors.error,
  },
});
