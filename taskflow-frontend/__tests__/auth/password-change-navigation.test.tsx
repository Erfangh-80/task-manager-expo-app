jest.unmock("expo-router");
jest.unmock("react-native-safe-area-context");

import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Stack, Tabs } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import type { PropsWithChildren } from "react";
import { Text, View } from "react-native";

import { AppBottomNavigation } from "../../src/components/AppBottomNavigation";
import { MoreScreen } from "../../src/features/auth/screens/MoreScreen";
import { PasswordChangeScreen } from "../../src/features/auth/screens/PasswordChangeScreen";
import { AuthProvider } from "../../src/features/auth/state/AuthProvider";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { ThemeProvider } from "../../src/theme/ThemeProvider";

function RootLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}

function AppLayout() {
  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{ headerShown: false }}
        tabBar={() => <AppBottomNavigation />}
      >
        <Tabs.Screen name="home" />
        <Tabs.Screen name="tasks" />
        <Tabs.Screen name="categories" />
        <Tabs.Screen name="more" />
      </Tabs>
    </View>
  );
}

function MoreLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}

function PlaceholderRoute({ label }: { label: string }) {
  return <Text>{label}</Text>;
}

const routerContext = {
  _layout: { default: RootLayout },
  "(app)/_layout": { default: AppLayout },
  "(app)/home": { default: () => <PlaceholderRoute label="Home" /> },
  "(app)/tasks/index": { default: () => <PlaceholderRoute label="Tasks" /> },
  "(app)/categories/index": { default: () => <PlaceholderRoute label="Categories" /> },
  "(app)/more/_layout": { default: MoreLayout },
  "(app)/more/index": { default: MoreScreen },
  "(app)/more/change-password": { default: PasswordChangeScreen },
};

function Providers({ children }: PropsWithChildren) {
  return (
    <ThemeProvider initialMode="light">
      <I18nProvider>
        <AuthProvider>{children}</AuthProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

describe("password change account navigation", () => {
  it("opens as a nested account screen, hides bottom tabs, and returns to More", async () => {
    const router = await renderRouter(routerContext, {
      initialUrl: "/more",
      wrapper: Providers,
    });

    await waitFor(() => expect(router.getPathname()).toBe("/more"));
    expect(screen.getByTestId("app-bottom-navigation")).toBeTruthy();
    expect(screen.getByTestId("more-change-password")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("more-change-password"));

    await waitFor(() => expect(router.getPathname()).toBe("/more/change-password"));
    expect(screen.getByText("تغییر گذرواژه")).toBeTruthy();
    expect(screen.queryByTestId("app-bottom-navigation")).toBeNull();

    await fireEvent.press(screen.getByTestId("password-change-back"));

    await waitFor(() => expect(router.getPathname()).toBe("/more"));
    expect(screen.getByTestId("more-change-password")).toBeTruthy();
    expect(screen.getByTestId("app-bottom-navigation")).toBeTruthy();
  });
});
