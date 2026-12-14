import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import type { ComponentRef } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { textDirectionStyle, useI18n } from "../../../i18n";
import type { MessageKey } from "../../../i18n";
import { ApiError } from "../../../lib/api-client";
import { layout, spacing, typography, type ColorTokens } from "../../../theme/tokens";
import { useThemedStyles } from "../../../theme/ThemeProvider";
import { AuthScreen } from "../components/AuthScreen";
import { FormError } from "../components/FormError";
import { FormField } from "../components/FormField";
import { SubmitButton } from "../components/SubmitButton";
import { authErrorKey } from "../error-message";
import { mapServerValidationError } from "../form-errors";
import { useAuth } from "../state/AuthProvider";
import {
  validateDisplayName,
  validateEmail,
  validatePassword,
} from "../validation";

export function RegisterScreen() {
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();
  const { register } = useAuth();
  const router = useRouter();
  const displayNameRef = useRef<ComponentRef<typeof TextInput>>(null);
  const emailRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [emailError, setEmailError] = useState<MessageKey | null>(null);
  const [passwordError, setPasswordError] = useState<MessageKey | null>(null);
  const [displayNameError, setDisplayNameError] = useState<MessageKey | null>(null);
  const [formError, setFormError] = useState<MessageKey | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function focusFirstInvalid(
    nextDisplayNameError: MessageKey | null,
    nextEmailError: MessageKey | null,
    nextPasswordError: MessageKey | null,
  ): void {
    if (nextDisplayNameError) {
      displayNameRef.current?.focus();
    } else if (nextEmailError) {
      emailRef.current?.focus();
    } else if (nextPasswordError) {
      passwordRef.current?.focus();
    }
  }

  function handleDisplayNameChange(value: string): void {
    setDisplayName(value);
    setDisplayNameError(null);
    setFormError(null);
  }

  function handleEmailChange(value: string): void {
    setEmail(value);
    setEmailError(null);
    setFormError(null);
  }

  function handlePasswordChange(value: string): void {
    setPassword(value);
    setPasswordError(null);
    setFormError(null);
  }

  async function onSubmit(): Promise<void> {
    const nextEmailError = validateEmail(email);
    const nextPasswordError = validatePassword(password);
    const nextDisplayNameError = validateDisplayName(displayName);

    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);
    setDisplayNameError(nextDisplayNameError);

    if (nextEmailError || nextPasswordError || nextDisplayNameError) {
      setFormError("auth.errors.validation");
      focusFirstInvalid(
        nextDisplayNameError,
        nextEmailError,
        nextPasswordError,
      );
      return;
    }

    setSubmitting(true);
    setFormError(null);

    try {
      await register({
        email: email.trim(),
        password,
        displayName: displayName.trim(),
      });
      router.replace({
        pathname: "/(auth)/login",
        params: { registered: "1" },
      });
    } catch (error) {
      if (error instanceof ApiError && error.code === "EMAIL_TAKEN") {
        setEmailError("auth.errors.emailTaken");
        setFormError(null);
        emailRef.current?.focus();
      } else {
        const mapping = mapServerValidationError(error);

        if (mapping) {
          setEmailError(mapping.fieldErrors.email ?? null);
          setPasswordError(mapping.fieldErrors.password ?? null);
          setDisplayNameError(mapping.fieldErrors.displayName ?? null);
          setFormError(mapping.formError);
          focusFirstInvalid(
            mapping.fieldErrors.displayName ?? null,
            mapping.fieldErrors.email ?? null,
            mapping.fieldErrors.password ?? null,
          );
        } else {
          setFormError(authErrorKey(error));
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthScreen
      title={t("auth.register.title")}
      subtitle={t("auth.register.subtitle")}
      footer={
        <Pressable
          accessibilityRole="link"
          testID="register-to-login"
          onPress={() => router.replace("/(auth)/login")}
          style={({ pressed }) => [
            styles.linkButton,
            pressed && styles.linkPressed,
          ]}
        >
          <Text style={[styles.link, textDirectionStyle(isRtl)]}>
            {t("auth.link.toLogin")}
          </Text>
        </Pressable>
      }
    >
      <FormError message={formError} testID="register-form-error" />

      <View style={styles.form}>
        <FormField
          label={t("auth.fields.displayName")}
          value={displayName}
          onChangeText={handleDisplayNameChange}
          onBlur={() =>
            setDisplayNameError(validateDisplayName(displayName))
          }
          placeholder={t("auth.placeholders.displayName")}
          error={displayNameError}
          testID="register-display-name"
          autoComplete="name"
          textContentType="name"
          returnKeyType="next"
          autoCorrect
          onSubmitEditing={() => emailRef.current?.focus()}
          inputRef={displayNameRef}
        />
        <FormField
          label={t("auth.fields.email")}
          value={email}
          onChangeText={handleEmailChange}
          onBlur={() => setEmailError(validateEmail(email))}
          placeholder={t("auth.placeholders.email")}
          error={emailError}
          testID="register-email"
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
          helper={t("auth.helpers.password")}
          error={passwordError}
          testID="register-password"
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="next"
          onSubmitEditing={() => void onSubmit()}
          ltrInput
          inputRef={passwordRef}
        />
        <SubmitButton
          label={t("auth.register.submit")}
          onPress={() => void onSubmit()}
          disabled={submitting}
          loading={submitting}
          testID="register-submit"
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
