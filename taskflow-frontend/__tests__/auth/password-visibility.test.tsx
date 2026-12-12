import { fireEvent, render, screen } from "@testing-library/react-native";

import { FormField } from "../../src/features/auth/components/FormField";
import { I18nProvider } from "../../src/i18n/I18nProvider";

const primaryBlur = jest.fn();

function PasswordFields() {
  return (
    <I18nProvider>
      <FormField
        label="Primary password"
        value="first secret"
        onChangeText={() => undefined}
        onBlur={primaryBlur}
        secureTextEntry
        testID="primary-password"
      />
      <FormField
        label="Confirmation password"
        value="second secret"
        onChangeText={() => undefined}
        secureTextEntry
        testID="confirmation-password"
      />
    </I18nProvider>
  );
}

describe("password visibility controls", () => {
  beforeEach(() => primaryBlur.mockClear());

  it("toggle independently, keep values intact, and expose localized accessible names", async () => {
    await render(<PasswordFields />);

    const primary = screen.getByTestId("primary-password");
    const confirmation = screen.getByTestId("confirmation-password");
    const primaryVisibility = screen.getByTestId("primary-password-visibility");
    const confirmationVisibility = screen.getByTestId(
      "confirmation-password-visibility",
    );

    expect(primary.props.secureTextEntry).toBe(true);
    expect(confirmation.props.secureTextEntry).toBe(true);
    expect(primaryVisibility.props.accessibilityLabel).toBe("نمایش گذرواژه");
    expect(primaryVisibility.props.accessibilityRole).toBe("button");

    await fireEvent.press(primaryVisibility);

    expect(primary.props.secureTextEntry).toBe(false);
    expect(confirmation.props.secureTextEntry).toBe(true);
    expect(primary.props.value).toBe("first secret");
    expect(confirmation.props.value).toBe("second secret");
    expect(primaryVisibility.props.accessibilityLabel).toBe("پنهان کردن گذرواژه");
    expect(primaryVisibility.props.accessibilityState).toMatchObject({
      selected: true,
    });

    await fireEvent.press(primaryVisibility);

    expect(primary.props.secureTextEntry).toBe(true);
    expect(confirmation.props.secureTextEntry).toBe(true);
  });

  it("keeps a focused field focused instead of running blur validation on reveal", async () => {
    await render(<PasswordFields />);

    const primary = screen.getByTestId("primary-password");
    const visibility = screen.getByTestId("primary-password-visibility");

    await fireEvent(primary, "focus");
    await fireEvent(visibility, "pressIn");
    await fireEvent(primary, "blur");
    await fireEvent.press(visibility);

    expect(primaryBlur).not.toHaveBeenCalled();
    expect(primary.props.secureTextEntry).toBe(false);
  });
});
