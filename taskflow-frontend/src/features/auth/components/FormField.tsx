import { useRef, useState } from "react";
import type { ComponentRef, RefObject } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import type { TextInputProps } from "react-native";

import {
  inputDirectionStyle,
  rowDirectionStyle,
  textDirectionStyle,
  useI18n,
} from "../../../i18n";
import type { MessageKey } from "../../../i18n";
import { IconButton } from "../../../components/ui/IconButton";
import {
  layout,
  radii,
  shadows,
  spacing,
  typography,
  type ColorTokens,
} from "../../../theme/tokens";
import { useThemedStyles, useTheme } from "../../../theme/ThemeProvider";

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
  const colors = useTheme().theme.colors;
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const localInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const activeInputRef = inputRef ?? localInputRef;
  const preserveFocusOnReveal = useRef(false);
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
          ref={activeInputRef}
          testID={testID}
          value={value}
          onChangeText={onChangeText}
          onBlur={() => {
            if (preserveFocusOnReveal.current) {
              preserveFocusOnReveal.current = false;
              setFocused(true);
              activeInputRef.current?.focus();
              return;
            }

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
          <IconButton
            name={revealed ? "eyeOff" : "eye"}
            label={t(
              revealed
                ? "auth.fields.hidePassword"
                : "auth.fields.showPassword",
            )}
            selected={revealed}
            testID={testID ? `${testID}-visibility` : undefined}
            onPressIn={() => {
              preserveFocusOnReveal.current = focused;
            }}
            onPress={() => {
              const shouldRestoreFocus =
                preserveFocusOnReveal.current || focused;
              preserveFocusOnReveal.current = false;
              setRevealed((current) => !current);

              if (shouldRestoreFocus) {
                activeInputRef.current?.focus();
              }
            }}
          />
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

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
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
    helper: {
      ...typography.small,
      color: colors.foregroundMuted,
    },
    errorText: {
      color: colors.error,
    },
  });
}
