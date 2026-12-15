import { render, screen } from "@testing-library/react-native";

import RootLayout from "../src/app/_layout";
import { colors } from "../src/theme/tokens";


jest.mock("expo-router", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const ReactNative = jest.requireActual<typeof import("react-native")>("react-native");
  const { useTheme } = jest.requireActual<
    typeof import("../src/theme/ThemeProvider")
  >("../src/theme/ThemeProvider");

  function Stack() {
    const { mode, theme } = useTheme();

    return React.createElement(
      ReactNative.View,
      {
        testID: "root-stack",
        style: { backgroundColor: theme.colors.background },
      },
      React.createElement(ReactNative.Text, { testID: "theme-mode" }, mode),
    );
  }

  return {
    useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
    useSegments: () => [],
    useLocalSearchParams: () => ({}),
    useFocusEffect: () => undefined,
    Redirect: () => null,
    Stack,
  };
});

jest.mock("expo-status-bar", () => ({ StatusBar: () => null }));
jest.mock("react-native-safe-area-context", () => {
  const React = jest.requireActual<typeof import("react")>("react");

  return {
    SafeAreaProvider: ({ children }: { children?: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});
jest.mock("../src/i18n/I18nProvider", () => {
  const React = jest.requireActual<typeof import("react")>("react");

  return {
    I18nProvider: ({ children }: { children?: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});
jest.mock("../src/features/local-data/PersonalStoreProvider", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  return {
    PersonalStoreProvider: ({ children }: { children?: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
    useOptionalPersonalStore: () => null,
  };
});

describe("root theme provider", () => {
  it("mounts the existing provider without changing the current light canvas", async () => {
    await render(<RootLayout />);

    expect(screen.getByTestId("theme-mode").props.children).toBe("system");
    expect(screen.getByTestId("root-stack").props.style).toEqual({
      backgroundColor: colors.background,
    });
    expect(colors.background).toBe("#F7F5FF");
  });
});
