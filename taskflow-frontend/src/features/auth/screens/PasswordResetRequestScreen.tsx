import { useRouter } from "expo-router";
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
import { validateEmail } from "../validation";

export function PasswordResetRequestScreen() {
  const styles = useThemedStyles(createStyles);
  const { t, isRtl } = useI18n();
  const router = useRouter();
  const emailRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<MessageKey | null>(null);
  const [requestError, setRequestError] = useState<MessageKey | null>(null);
  const [requestAccepted, setRequestAccepted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function onEmailChange(value: string): void {
    setEmail(value);
    setEmailError(null);
    setRequestError(null);
    setRequestAccepted(false);
  }

  async function submit(): Promise<void> {
    const validationError = validateEmail(email);
    setEmailError(validationError);
    setRequestError(null);
    setRequestAccepted(false);

    if (validationError) {
      emailRef.current?.focus();
      return;
    }

    setIsSubmitting(true);

    try {
      await authApi.requestPasswordReset({ email: email.trim() });
      setEmail("");
      setEmailError(null);
      setRequestAccepted(true);
    } catch (error) {
      if (error instanceof ApiError && error.code === "VALIDATION_ERROR") {
        setRequestError("auth.errors.validation");
      } else if (error instanceof TypeError) {
        setRequestError("auth.errors.network");
      } else {
        setRequestError("auth.passwordReset.request.retry");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthScreen
      testID="password-reset-request-screen"
      title={t("auth.passwordReset.request.title")}
      subtitle={t("auth.passwordReset.request.subtitle")}
      footer={
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={t("auth.passwordReset.toSignIn")}
          testID="password-reset-request-to-login"
          onPress={() => router.replace("/(auth)/login")}
          style={({ pressed }) => [styles.linkButton, pressed && styles.linkPressed]}
        >
          <Text style={[styles.link, textDirectionStyle(isRtl)]}>
            {t("auth.passwordReset.toSignIn")}
          </Text>
        </Pressable>
      }
    >
      <FormError
        message={requestAccepted ? "auth.passwordReset.request.accepted" : null}
        tone="success"
        testID="password-reset-request-success"
      />
      <FormError message={requestError} testID="password-reset-request-error" />

      <View style={styles.form}>
        <FormField
          label={t("auth.fields.email")}
          value={email}
          onChangeText={onEmailChange}
          onBlur={() => setEmailError(validateEmail(email))}
          placeholder={t("auth.placeholders.email")}
          error={emailError}
          testID="password-reset-email"
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="go"
          onSubmitEditing={() => void submit()}
          ltrInput
          inputRef={emailRef}
        />
        <SubmitButton
          label={t(
            isSubmitting
              ? "auth.passwordReset.request.submitting"
              : "auth.passwordReset.request.submit",
          )}
          onPress={() => void submit()}
          disabled={isSubmitting}
          loading={isSubmitting}
          testID="password-reset-request-submit"
        />
      </View>
    </AuthScreen>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    form: {
      gap: spacing.lg,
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
