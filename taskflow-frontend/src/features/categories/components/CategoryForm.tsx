import { StyleSheet, Text, View } from "react-native";

import type { MessageKey } from "../../../i18n";
import { textDirectionStyle, useI18n } from "../../../i18n";
import { spacing, typography, type ColorTokens } from "../../../theme/tokens";
import { useThemedStyles } from "../../../theme/ThemeProvider";
import { FormError } from "../../../components/forms/FormError";
import { FormField } from "../../../components/forms/FormField";
import { SubmitButton } from "../../../components/ui/SubmitButton";
import { ColorPicker } from "./ColorPicker";
import {
  CATEGORY_NAME_MAX_LENGTH,
  categoryNameLength,
} from "../validation";

interface CategoryFormProps {
  mode: "create" | "edit";
  name: string;
  color: string | null;
  onNameChange(value: string): void;
  onColorChange(value: string | null): void;
  nameError?: MessageKey | null;
  colorError?: MessageKey | null;
  formError?: MessageKey | null;
  submitting: boolean;
  onSubmit(): void;
  testID?: string;
}

export function CategoryForm({
  mode,
  name,
  color,
  onNameChange,
  onColorChange,
  nameError,
  colorError,
  formError,
  submitting,
  onSubmit,
  testID = "category-form",
}: CategoryFormProps) {
  const styles = useThemedStyles(createStyles);

  const { t, isRtl } = useI18n();
  const counter = t("categories.counter", {
    count: categoryNameLength(name.trim()),
  });

  return (
    <View testID={testID} style={styles.form}>
      <FormField
        label={t("categories.fields.name")}
        value={name}
        onChangeText={onNameChange}
        placeholder={t("categories.placeholders.name")}
        helper={t("categories.helpers.name")}
        error={nameError}
        testID={`${testID}-name`}
        autoCapitalize="sentences"
        returnKeyType="done"
        onSubmitEditing={onSubmit}
      />

      <Text
        testID={`${testID}-counter`}
        style={[
          styles.counter,
          textDirectionStyle(isRtl),
          categoryNameLength(name.trim()) > CATEGORY_NAME_MAX_LENGTH &&
            styles.counterOver,
        ]}
      >
        {counter}
      </Text>

      <ColorPicker
        value={color}
        onChange={onColorChange}
        error={colorError}
        testID={`${testID}-color`}
      />

      <FormError message={formError ?? null} testID={`${testID}-error`} />

      <SubmitButton
        label={t(
          mode === "create"
            ? "categories.create.submit"
            : "categories.edit.submit",
        )}
        onPress={onSubmit}
        loading={submitting}
        disabled={submitting}
        testID={`${testID}-submit`}
      />
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    form: {
      gap: spacing.lg,
    },
    counter: {
      ...typography.small,
      marginTop: -spacing.sm,
      color: colors.foregroundSubtle,
    },
    counterOver: {
      color: colors.error,
    },
  });
}
