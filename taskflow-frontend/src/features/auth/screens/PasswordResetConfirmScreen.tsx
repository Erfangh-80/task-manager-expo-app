import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import type { ComponentRef } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { textDirectionStyle, useI18n } from "../../../i18n";
import type { MessageKey } from "../../../i18n";
import { ApiError } from "../../../lib/api-error";
import { layout, spacing, typography, type ColorTokens } from "../../../theme/tokens";
import { useThemedStyles } from "../../../theme/ThemeProvider";
import { authApi } from "../api/auth-api";
import { AuthScreen } from "../components/AuthScreen";
import { FormError } from "../components/FormError";
import { FormField } from "../components/FormField";
import { SubmitButton } from "../components/SubmitButton";
import { useAuth } from "../state/AuthProvider";
import {
  validatePasswordResetConfirm,
  type PasswordResetConfirmFieldErrors,
} from "../password-reset-validation";

const EMPTY_ERRORS: PasswordResetConfirmFieldErrors = {
  newPassword: null,
  confirmPassword: null,
};

export function PasswordResetConfirmScreen() {
  const styles = useThemedStyles(createStyles);
  const { t, isRtl } = useI18n();
  const router = useRouter();
  const { clearLocalSession } = useAuth();
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  const token = typeof params.token === "string" ? params.token : null;
  const newPasswordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const confirmPasswordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState(EMPTY_ERRORS);
  const [requestError, setRequestError] = useState<MessageKey | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function submit(): Promise<void> {
    const errors = validatePasswordResetConfirm({ newPassword, confirmPassword });
    setFieldErrors(errors);
    setRequestError(null);

    if (Object.values(errors).some(Boolean)) {
      if (errors.newPassword) {
        newPasswordRef.current?.focus();
      } else if (errors.confirmPassword) {
        confirmPasswordRef.current?.focus();
      }
      return;
    }

    if (!token) {
      setRequestError("auth.passwordReset.confirm.missingLink");
      return;
    }

    setIsSubmitting(true);

    try {
      await authApi.confirmPasswordReset({ token, newPassword });
      setNewPassword("");
      setConfirmPassword("");
      setFieldErrors(EMPTY_ERRORS);
      await clearLocalSession();
      router.replace({
        pathname: "/(auth)/login",
        params: { passwordReset: "1" },
      });
    } catch (error) {
      if (error instanceof ApiError && error.code === "INVALID_PASSWORD_RESET_TOKEN") {
        setRequestError("auth.passwordReset.confirm.invalidToken");
      } else if (error instanceof ApiError && error.code === "VALIDATION_ERROR") {
        setRequestError("auth.errors.validation");
      } else if (error instanceof TypeError) {
        setRequestError("auth.errors.network");
      } else {
        setRequestError("auth.passwordReset.confirm.retry");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  const showMissingLink = !token && !requestError;

  return (
    <AuthScreen
      testID="password-reset-confirm-screen"
      title={t("auth.passwordReset.confirm.title")}
      subtitle={t("auth.passwordReset.confirm.subtitle")}
      footer={
        <View style={styles.links}>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={t("auth.passwordReset.confirm.requestNewLink")}
            testID="password-reset-confirm-request-link"
            onPress={() => router.replace("/(auth)/password-reset")}
            style={({ pressed }) => [styles.linkButton, pressed && styles.linkPressed]}
          >
            <Text style={[styles.link, textDirectionStyle(isRtl)]}>
              {t("auth.passwordReset.confirm.requestNewLink")}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={t("auth.passwordReset.toSignIn")}
            testID="password-reset-confirm-to-login"
            onPress={() => router.replace("/(auth)/login")}
            style={({ pressed }) => [styles.linkButton, pressed && styles.linkPressed]}
          >
            <Text style={[styles.link, textDirectionStyle(isRtl)]}>
              {t("auth.passwordReset.toSignIn")}
            </Text>
          </Pressable>
        </View>
      }
    >
      <FormError
        message={
          showMissingLink
            ? "auth.passwordReset.confirm.missingLink"
            : requestError
        }
        testID="password-reset-confirm-error"
      />

      {token ? (
        <View style={styles.form}>
          <FormField
            label={t("auth.passwordReset.confirm.newPassword")}
            value={newPassword}
            onChangeText={(value) => {
              setNewPassword(value);
              setFieldErrors((previous) => ({
                ...previous,
                newPassword: null,
                confirmPassword: null,
              }));
              setRequestError(null);
            }}
            helper={t("auth.passwordReset.confirm.passwordHelper")}
            error={fieldErrors.newPassword}
            testID="password-reset-new-password"
            secureTextEntry
            autoCapitalize="none"
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="next"
            onSubmitEditing={() => confirmPasswordRef.current?.focus()}
            autoCorrect={false}
            spellCheck={false}
            ltrInput
            inputRef={newPasswordRef}
          />
          <FormField
            label={t("auth.passwordReset.confirm.confirmPassword")}
            value={confirmPassword}
            onChangeText={(value) => {
              setConfirmPassword(value);
              setFieldErrors((previous) => ({ ...previous, confirmPassword: null }));
              setRequestError(null);
            }}
            error={fieldErrors.confirmPassword}
            testID="password-reset-confirm-password"
            secureTextEntry
            autoCapitalize="none"
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="go"
            onSubmitEditing={() => void submit()}
            autoCorrect={false}
            spellCheck={false}
            ltrInput
            inputRef={confirmPasswordRef}
          />
          <SubmitButton
            label={t(
              isSubmitting
                ? "auth.passwordReset.confirm.submitting"
                : "auth.passwordReset.confirm.submit",
            )}
            onPress={() => void submit()}
            disabled={isSubmitting}
            loading={isSubmitting}
            testID="password-reset-confirm-submit"
          />
        </View>
      ) : null}
    </AuthScreen>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    form: {
      gap: spacing.lg,
    },
    links: {
      gap: spacing.sm,
    },
    linkButton: {
      minHeight: layout.minTouchTarget,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 8,
    },
    linkPressed: {
      backgroundColor: colors.surfaceMuted,
    },
    link: {
      ...typography.body,
      fontWeight: "600",
      color: colors.primary,
    },
  });
}
