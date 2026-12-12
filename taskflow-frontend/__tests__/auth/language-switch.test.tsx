import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { AuthScreen } from "../../src/features/auth/components/AuthScreen";
import { preferencesStorage } from "../../src/features/auth/storage/preferences";
import { I18nProvider, useI18n } from "../../src/i18n/I18nProvider";

function Probe() {
  const { t } = useI18n();

  return <AuthScreen title={t("auth.login.title")}>{null}</AuthScreen>;
}

describe("language switch", () => {
  it("starts in Persian, switches to English, and persists the choice", async () => {
    await render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );

    expect(screen.getByText("ورود")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("language-toggle"));

    await waitFor(() => expect(screen.getByText("Sign in")).toBeTruthy());
    await waitFor(async () =>
      expect(await preferencesStorage.getLocale()).toBe("en"),
    );
  });
});
