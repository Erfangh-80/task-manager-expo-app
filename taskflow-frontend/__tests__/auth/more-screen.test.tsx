import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";
import { StyleSheet } from "react-native";

import { MoreScreen } from "../../src/features/auth/screens/MoreScreen";
import { AuthProvider } from "../../src/features/auth/state/AuthProvider";
import { tokenStorage } from "../../src/features/auth/storage/token-storage";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { ThemeProvider } from "../../src/theme/ThemeProvider";
import { darkColors, lightColors } from "../../src/theme/tokens";

function Providers({ children }: PropsWithChildren) {
  return (
    <ThemeProvider initialMode="light">
      <I18nProvider>
        <AuthProvider>{children}</AuthProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

beforeEach(async () => {
  await tokenStorage.clear();
});

describe("MoreScreen preferences", () => {
  it("exposes accessible language choices and updates the current locale", async () => {
    await render(<MoreScreen />, { wrapper: Providers });

    expect(screen.getByTestId("language-option-fa").props.accessibilityState).toEqual({
      selected: true,
    });
    expect(screen.getByTestId("language-option-en").props.accessibilityRole).toBe(
      "radio",
    );

    await fireEvent.press(screen.getByTestId("language-option-en"));

    await waitFor(() => expect(screen.getByText("More")).toBeTruthy());
    expect(screen.getByTestId("language-option-en").props.accessibilityState).toEqual({
      selected: true,
    });
  });

  it("switches among system, light, and dark themes and recolors the current screen", async () => {
    await render(<MoreScreen />, { wrapper: Providers });

    expect(screen.getByTestId("theme-option-light").props.accessibilityState).toEqual({
      selected: true,
    });
    expect(
      StyleSheet.flatten(screen.getByTestId("more-screen").props.style)
        .backgroundColor,
    ).toBe(lightColors.background);

    await fireEvent.press(screen.getByTestId("theme-option-dark"));

    await waitFor(() => {
      expect(
        screen.getByTestId("theme-option-dark").props.accessibilityState,
      ).toMatchObject({ selected: true });
      expect(
        StyleSheet.flatten(screen.getByTestId("more-screen").props.style)
          .backgroundColor,
      ).toBe(darkColors.background);
    });
  });
});
