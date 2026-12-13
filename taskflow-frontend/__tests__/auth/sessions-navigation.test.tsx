jest.unmock("expo-router");
jest.unmock("react-native-safe-area-context");

import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Stack, Tabs } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import type { PropsWithChildren } from "react";
import { Text, View } from "react-native";

import { AppBottomNavigation } from "../../src/components/AppBottomNavigation";
import { MoreScreen } from "../../src/features/auth/screens/MoreScreen";
import { SessionManagementScreen } from "../../src/features/auth/screens/SessionManagementScreen";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { ThemeProvider } from "../../src/theme/ThemeProvider";

const mockSessionsApi = {
  list: jest.fn(),
  revoke: jest.fn(),
  revokeAll: jest.fn(),
};
const mockRequestWithAuth = jest.fn();

jest.mock("../../src/features/auth/api/sessions-api", () => ({
  createSessionsApi: () => mockSessionsApi,
}));
jest.mock("../../src/features/auth/state/AuthProvider", () => ({
  useAuth: () => ({
    logout: jest.fn(),
    requestWithAuth: mockRequestWithAuth,
    clearLocalSession: jest.fn(),
    state: { status: "authenticated", user: null },
  }),
}));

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
  "(app)/more/sessions": { default: SessionManagementScreen },
};

function Providers({ children }: PropsWithChildren) {
  return (
    <ThemeProvider initialMode="light">
      <I18nProvider>{children}</I18nProvider>
    </ThemeProvider>
  );
}

describe("session management navigation", () => {
  beforeEach(() => {
    mockSessionsApi.list.mockReset().mockResolvedValue({ items: [], nextCursor: null });
    mockSessionsApi.revoke.mockReset();
    mockSessionsApi.revokeAll.mockReset();
    mockRequestWithAuth.mockReset();
  });

  it("opens Sessions as a nested More screen and returns to More without adding a tab", async () => {
    const router = await renderRouter(routerContext, {
      initialUrl: "/more",
      wrapper: Providers,
    });

    await waitFor(() => expect(router.getPathname()).toBe("/more"));
    expect(screen.getByTestId("app-bottom-navigation")).toBeTruthy();
    expect(screen.getByTestId("more-sessions")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("more-sessions"));

    await waitFor(() => expect(router.getPathname()).toBe("/more/sessions"));
    expect(screen.getByText("نشست‌های حساب کاربری")).toBeTruthy();
    expect(screen.getByTestId("sessions-back")).toBeTruthy();
    expect(screen.queryByTestId("app-bottom-navigation")).toBeNull();
    await waitFor(() => expect(screen.getByTestId("sessions-empty")).toBeTruthy());

    await fireEvent.press(screen.getByTestId("sessions-back"));

    await waitFor(() => expect(router.getPathname()).toBe("/more"));
    expect(screen.getByTestId("more-sessions")).toBeTruthy();
    expect(screen.getByTestId("app-bottom-navigation")).toBeTruthy();
  });
});
