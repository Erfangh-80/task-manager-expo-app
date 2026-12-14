import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import type { ComponentRef } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { textDirectionStyle, useI18n } from "../../../i18n";
import type { MessageKey } from "../../../i18n";
import { layout, spacing, typography, type ColorTokens } from "../../../theme/tokens";
import { useThemedStyles } from "../../../theme/ThemeProvider";
import { AuthScreen } from "../components/AuthScreen";
import { FormError } from "../components/FormError";
import { FormField } from "../components/FormField";
import { SubmitButton } from "../components/SubmitButton";
import { authErrorKey } from "../error-message";
import { mapServerValidationError } from "../form-errors";
import { useAuth } from "../state/AuthProvider";
import { validateEmail, validatePassword } from "../validation";

export function LoginScreen() {
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();
  const { state, login } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{
    registered?: string;
    passwordReset?: string;
  }>();
  const emailRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailError, setEmailError] = useState<MessageKey | null>(null);
  const [passwordError, setPasswordError] = useState<MessageKey | null>(null);
  const [formError, setFormError] = useState<MessageKey | null>(state.notice);
  const [registeredNotice, setRegisteredNotice] = useState(
    params.registered === "1",
  );
  const [passwordResetNotice, setPasswordResetNotice] = useState(
    params.passwordReset === "1",
  );
  const [submitting, setSubmitting] = useState(false);

  function focusFirstInvalid(
    nextEmailError: MessageKey | null,
    nextPasswordError: MessageKey | null,
  ): void {
    if (nextEmailError) {
      emailRef.current?.focus();
    } else if (nextPasswordError) {
      passwordRef.current?.focus();
    }
  }

  function handleEmailChange(value: string): void {
    setEmail(value);
    setEmailError(null);
    setFormError(null);
    setRegisteredNotice(false);
    setPasswordResetNotice(false);
  }

  function handlePasswordChange(value: string): void {
    setPassword(value);
    setPasswordError(null);
    setFormError(null);
    setRegisteredNotice(false);
    setPasswordResetNotice(false);
  }

  async function onSubmit(): Promise<void> {
    const nextEmailError = validateEmail(email);
    const nextPasswordError = validatePassword(password);

    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);
    setRegisteredNotice(false);

    if (nextEmailError || nextPasswordError) {
      setFormError("auth.errors.validation");
      focusFirstInvalid(nextEmailError, nextPasswordError);
      return;
    }

    setSubmitting(true);
    setFormError(null);

    try {
      await login({ email: email.trim(), password });
      router.replace("/(app)/home");
    } catch (error) {
      const mapping = mapServerValidationError(error);

      if (mapping) {
        setEmailError(mapping.fieldErrors.email ?? null);
        setPasswordError(mapping.fieldErrors.password ?? null);
        setFormError(mapping.formError);
        focusFirstInvalid(
          mapping.fieldErrors.email ?? null,
          mapping.fieldErrors.password ?? null,
        );
      } else {
        setFormError(authErrorKey(error));
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthScreen
      title={t("auth.login.title")}
      subtitle={t("auth.login.subtitle")}
      footer={
        <Pressable
          accessibilityRole="link"
          testID="login-to-register"
          onPress={() => router.push("/(auth)/register")}
          style={({ pressed }) => [
            styles.linkButton,
            pressed && styles.linkPressed,
          ]}
        >
          <Text style={[styles.link, textDirectionStyle(isRtl)]}>
            {t("auth.link.toRegister")}
          </Text>
        </Pressable>
      }
    >
      <FormError
        message={registeredNotice ? "auth.notice.registered" : null}
        tone="success"
        testID="login-success"
      />
      <FormError
        message={passwordResetNotice ? "auth.passwordReset.confirm.success" : null}
        tone="success"
        testID="login-password-reset-success"
      />
      <FormError message={formError} testID="login-form-error" />

      <View style={styles.form}>
        <FormField
          label={t("auth.fields.email")}
          value={email}
          onChangeText={handleEmailChange}
          onBlur={() => setEmailError(validateEmail(email))}
          placeholder={t("auth.placeholders.email")}
          error={emailError}
          testID="login-email"
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
          textContentType="username"
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
          ltrInput
          inputRef={emailRef}
        />
        <FormField
          label={t("auth.fields.password")}
          value={password}
          onChangeText={handlePasswordChange}
          onBlur={() => setPasswordError(validatePassword(password))}
          placeholder={t("auth.placeholders.password")}
          error={passwordError}
          testID="login-password"
          secureTextEntry
          autoCapitalize="none"
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={() => void onSubmit()}
          ltrInput
          inputRef={passwordRef}
        />
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={t("auth.passwordReset.link")}
          testID="login-forgot-password"
          onPress={() => router.push("/(auth)/password-reset")}
          style={({ pressed }) => [
            styles.linkButton,
            { alignSelf: isRtl ? "flex-end" : "flex-start" },
            pressed && styles.linkPressed,
          ]}
        >
          <Text style={[styles.link, textDirectionStyle(isRtl)]}>
            {t("auth.passwordReset.link")}
          </Text>
        </Pressable>
        <SubmitButton
          label={t("auth.login.submit")}
          onPress={() => void onSubmit()}
          disabled={submitting}
          loading={submitting}
          testID="login-submit"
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
