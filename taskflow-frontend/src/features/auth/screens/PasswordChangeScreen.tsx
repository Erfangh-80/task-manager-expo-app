import { useRef, useState } from "react";
import type { ComponentRef } from "react";
import { useRouter } from "expo-router";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconButton } from "../../../components/ui/IconButton";
import {
  rowDirectionStyle,
  textDirectionStyle,
  useI18n,
} from "../../../i18n";
import type { MessageKey } from "../../../i18n";
import { ApiError } from "../../../lib/api-error";
import { layout, radii, spacing, typography, type ColorTokens } from "../../../theme/tokens";
import { useThemedStyles } from "../../../theme/ThemeProvider";
import { authApi } from "../api/auth-api";
import { FormField } from "../components/FormField";
import { SubmitButton } from "../components/SubmitButton";
import { useAuth } from "../state/AuthProvider";
import {
  validatePasswordChange,
  type PasswordChangeFieldErrors,
} from "../password-change-validation";

const EMPTY_ERRORS: PasswordChangeFieldErrors = {
  currentPassword: null,
  newPassword: null,
  confirmPassword: null,
};

export function PasswordChangeScreen() {
  const router = useRouter();
  const { requestWithAuth } = useAuth();
  const { t, isRtl } = useI18n();
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles(createStyles);
  const newPasswordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const confirmPasswordRef = useRef<ComponentRef<typeof TextInput>>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState(EMPTY_ERRORS);
  const [requestError, setRequestError] = useState<MessageKey | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  async function submit(): Promise<void> {
    const errors = validatePasswordChange({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    setFieldErrors(errors);
    setRequestError(null);
    setIsSuccess(false);

    if (Object.values(errors).some(Boolean)) {
      return;
    }

    setIsSubmitting(true);

    try {
      await authApi.changePassword(
        { currentPassword, newPassword },
        requestWithAuth,
      );
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setFieldErrors(EMPTY_ERRORS);
      setIsSuccess(true);
    } catch (error) {
      if (error instanceof ApiError && error.code === "INVALID_CURRENT_PASSWORD") {
        setFieldErrors((previous) => ({
          ...previous,
          currentPassword: "auth.passwordChange.errors.invalidCurrent",
        }));
      } else if (error instanceof ApiError && error.code === "VALIDATION_ERROR") {
        setRequestError("auth.errors.validation");
      } else if (error instanceof ApiError && error.code === "UNAUTHORIZED") {
        setRequestError("auth.errors.sessionExpired");
      } else if (error instanceof ApiError) {
        setRequestError("auth.passwordChange.errors.retry");
      } else {
        setRequestError("auth.passwordChange.errors.network");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <KeyboardAvoidingView
      testID="password-change-screen"
      style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.container}>
          <View style={[styles.navigation, rowDirectionStyle(isRtl)]}>
            <IconButton
              name="chevron"
              direction="start"
              label={t("auth.passwordChange.back")}
              onPress={() => router.back()}
              testID="password-change-back"
              variant="surface"
            />
            <Text style={[styles.eyebrow, textDirectionStyle(isRtl)]}>
              {t("more.account.title")}
            </Text>
          </View>

          <View style={styles.card}>
            <View style={styles.header}>
              <Text accessibilityRole="header" style={[styles.title, textDirectionStyle(isRtl)]}>
                {t("auth.passwordChange.title")}
              </Text>
              <Text style={[styles.subtitle, textDirectionStyle(isRtl)]}>
                {t("auth.passwordChange.subtitle")}
              </Text>
            </View>

            <View style={styles.form}>
              <FormField
                label={t("auth.passwordChange.fields.current")}
                value={currentPassword}
                onChangeText={(value) => {
                  setCurrentPassword(value);
                  setFieldErrors((previous) => ({
                    ...previous,
                    currentPassword: null,
                    newPassword: null,
                  }));
                  setRequestError(null);
                  setIsSuccess(false);
                }}
                secureTextEntry
                autoCapitalize="none"
                autoComplete="current-password"
                textContentType="password"
                returnKeyType="next"
                onSubmitEditing={() => newPasswordRef.current?.focus()}
                autoCorrect={false}
                spellCheck={false}
                ltrInput
                error={fieldErrors.currentPassword}
                testID="password-change-current"
              />

              <FormField
                label={t("auth.passwordChange.fields.new")}
                value={newPassword}
                onChangeText={(value) => {
                  setNewPassword(value);
                  setFieldErrors((previous) => ({
                    ...previous,
                    newPassword: null,
                    confirmPassword: null,
                  }));
                  setRequestError(null);
                  setIsSuccess(false);
                }}
                helper={t("auth.passwordChange.helpers.new")}
                secureTextEntry
                autoCapitalize="none"
                autoComplete="new-password"
                textContentType="newPassword"
                returnKeyType="next"
                onSubmitEditing={() => confirmPasswordRef.current?.focus()}
                autoCorrect={false}
                spellCheck={false}
                ltrInput
                error={fieldErrors.newPassword}
                testID="password-change-new"
                inputRef={newPasswordRef}
              />

              <FormField
                label={t("auth.passwordChange.fields.confirm")}
                value={confirmPassword}
                onChangeText={(value) => {
                  setConfirmPassword(value);
                  setFieldErrors((previous) => ({ ...previous, confirmPassword: null }));
                  setRequestError(null);
                  setIsSuccess(false);
                }}
                secureTextEntry
                autoCapitalize="none"
                autoComplete="new-password"
                textContentType="newPassword"
                returnKeyType="done"
                onSubmitEditing={() => void submit()}
                autoCorrect={false}
                spellCheck={false}
                ltrInput
                error={fieldErrors.confirmPassword}
                testID="password-change-confirm"
                inputRef={confirmPasswordRef}
              />

              {requestError ? (
                <Text
                  testID="password-change-request-error"
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                  style={[styles.requestError, textDirectionStyle(isRtl)]}
                >
                  {t(requestError)}
                </Text>
              ) : null}

              {isSuccess ? (
                <View
                  testID="password-change-success"
                  accessibilityLiveRegion="polite"
                  style={styles.successBox}
                >
                  <Text accessibilityRole="header" style={[styles.successTitle, textDirectionStyle(isRtl)]}>
                    {t("auth.passwordChange.successTitle")}
                  </Text>
                  <Text style={[styles.successText, textDirectionStyle(isRtl)]}>
                    {t("auth.passwordChange.success")}
                  </Text>
                  <Text style={[styles.successText, textDirectionStyle(isRtl)]}>
                    {t("auth.passwordChange.otherSessions")}
                  </Text>
                </View>
              ) : null}

              <SubmitButton
                label={t(
                  isSubmitting
                    ? "auth.passwordChange.submitting"
                    : "auth.passwordChange.submit",
                )}
                onPress={() => void submit()}
                loading={isSubmitting}
                testID="password-change-submit"
              />
            </View>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      flexGrow: 1,
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.xl,
    },
    container: {
      width: "100%",
      maxWidth: layout.maxContentWidth,
      alignSelf: "center",
      gap: spacing.lg,
    },
    navigation: {
      minHeight: layout.minTouchTarget,
      alignItems: "center",
      gap: spacing.md,
    },
    eyebrow: {
      ...typography.label,
      color: colors.foregroundMuted,
      flex: 1,
    },
    card: {
      gap: spacing.xl,
      padding: spacing.xl,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radii.xl,
      borderCurve: "continuous",
    },
    header: {
      gap: spacing.sm,
    },
    title: {
      ...typography.title,
      color: colors.foreground,
    },
    subtitle: {
      ...typography.body,
      color: colors.foregroundMuted,
    },
    form: {
      gap: spacing.lg,
    },
    requestError: {
      ...typography.bodySmall,
      color: colors.destructive,
    },
    successBox: {
      gap: spacing.sm,
      padding: spacing.lg,
      borderWidth: 1,
      borderColor: colors.successBorder,
      borderRadius: radii.md,
      backgroundColor: colors.successBackground,
    },
    successTitle: {
      ...typography.label,
      color: colors.success,
    },
    successText: {
      ...typography.bodySmall,
      color: colors.foreground,
    },
  });
}
