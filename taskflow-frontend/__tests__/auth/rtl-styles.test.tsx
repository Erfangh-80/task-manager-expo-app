import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { AuthScreen } from "../../src/features/auth/components/AuthScreen";
import { I18nProvider, useI18n } from "../../src/i18n/I18nProvider";

function Probe() {
  const { t } = useI18n();

  return <AuthScreen title={t("auth.login.title")}>{null}</AuthScreen>;
}

describe("auth screen direction", () => {
  it("uses supported React Native RTL style properties", async () => {
    await render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );

    const containerStyle = StyleSheet.flatten(
      screen.getByTestId("auth-screen").props.contentContainerStyle,
    );

    expect(containerStyle).not.toHaveProperty("direction");
    expect(screen.getByText("ورود")).toHaveStyle({
      textAlign: "right",
      writingDirection: "rtl",
    });
  });

  it("switches text to left-to-right English", async () => {
    await render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );

    await fireEvent.press(screen.getByTestId("language-toggle"));

    await waitFor(() =>
      expect(screen.getByText("Sign in")).toHaveStyle({
        textAlign: "left",
        writingDirection: "ltr",
      }),
    );
  });
});
