import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { useSegments } from "expo-router";
import { StyleSheet } from "react-native";

import { AppBottomNavigation } from "../../src/components/AppBottomNavigation";
import { preferencesStorage } from "../../src/features/local-data/preferences-storage";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { ThemeProvider } from "../../src/theme/ThemeProvider";
import { darkColors, lightColors } from "../../src/theme/tokens";

const router = (globalThis as {
  __routerMock?: { push: jest.Mock; navigate: jest.Mock };
}).__routerMock;
const segmentsMock = useSegments as jest.Mock;

function Providers({ mode = "light" }: { mode?: "light" | "dark" }) {
  return (
    <ThemeProvider initialMode={mode}>
      <I18nProvider>
        <AppBottomNavigation />
      </I18nProvider>
    </ThemeProvider>
  );
}

function contrastRatio(foreground: string, background: string): number {
  function luminance(color: string): number {
    const channels = color.match(/[0-9a-f]{2}/gi)?.map((channel) =>
      Number.parseInt(channel, 16) / 255,
    );

    if (!channels || channels.length !== 3) {
      throw new Error(`Expected a hex color, received ${color}`);
    }

    const linear = channels.map((channel) =>
      channel <= 0.04045
        ? channel / 12.92
        : ((channel + 0.055) / 1.055) ** 2.4,
    );

    return (
      0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!
    );
  }

  const [lighter, darker] = [
    luminance(foreground),
    luminance(background),
  ].sort((left, right) => right - left);

  return (lighter! + 0.05) / (darker! + 0.05);
}

beforeEach(async () => {
  router?.push.mockClear();
  segmentsMock.mockReturnValue(["(app)", "tasks"]);
  await preferencesStorage.setLocale("fa");
});

describe("authenticated bottom navigation", () => {
  it("shows four localized destinations and selects the current route accessibly", async () => {
    await render(<Providers />);

    expect(screen.getByTestId("app-tab-home").props.accessibilityLabel).toBe("خانه");
    expect(screen.getByTestId("app-tab-tasks").props.accessibilityLabel).toBe("کارها");
    expect(screen.getByTestId("app-tab-categories").props.accessibilityLabel).toBe(
      "دسته‌بندی‌ها",
    );
    expect(screen.getByTestId("app-tab-more").props.accessibilityLabel).toBe("بیشتر");
    expect(screen.getByTestId("app-tab-tasks").props.accessibilityState).toEqual({
      selected: true,
    });
  });

  it.each([
    ["light", lightColors],
    ["dark", darkColors],
  ] as const)("keeps inactive tab labels at WCAG AA contrast in %s theme", async (mode, colors) => {
    await render(<Providers mode={mode} />);

    const label = screen.getByText("خانه");
    const labelColor = StyleSheet.flatten(label.props.style).color;

    expect(contrastRatio(labelColor, colors.tabBar)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ["light", lightColors],
    ["dark", darkColors],
  ] as const)("makes the active tab clearly selected in %s theme", async (mode, colors) => {
    await render(<Providers mode={mode} />);

    const activeTab = screen.getByTestId("app-tab-tasks");
    const activeSurface = StyleSheet.flatten(activeTab.props.style).backgroundColor;
    const activeLabelColor = StyleSheet.flatten(
      screen.getByText("کارها").props.style,
    ).color;

    expect(activeTab.props.accessibilityState).toEqual({ selected: true });
    expect(activeSurface).toBe(colors.primarySoft);
    expect(activeLabelColor).toBe(colors.foreground);
    expect(contrastRatio(activeLabelColor, activeSurface)).toBeGreaterThanOrEqual(4.5);
  });

  it("does not navigate or reset the selected route when the active tab is pressed", async () => {
    await render(<Providers />);

    const activeTab = screen.getByTestId("app-tab-tasks");
    expect(activeTab.props.accessibilityState).toEqual({ selected: true });

    await fireEvent.press(activeTab);
    await fireEvent.press(screen.getByTestId("app-tab-tasks"));

    expect(router?.push).not.toHaveBeenCalled();
    expect(router?.navigate).not.toHaveBeenCalled();
    expect(screen.getByTestId("app-tab-tasks").props.accessibilityState).toEqual({
      selected: true,
    });
  });

  it("opens the route selected from the bottom bar", async () => {
    await render(<Providers />);

    await fireEvent.press(screen.getByTestId("app-tab-more"));

    expect(router?.navigate).toHaveBeenCalledWith("/(app)/more");
  });

  it("offers a task create action on the task list", async () => {
    await render(<Providers />);

    await fireEvent.press(screen.getByTestId("app-create-fab"));

    expect(router?.push).toHaveBeenCalledWith("/(app)/tasks/new");
  });

  it("offers a category create action on the category list", async () => {
    segmentsMock.mockReturnValue(["(app)", "categories"]);
    await render(<Providers />);

    await fireEvent.press(screen.getByTestId("app-create-fab"));

    expect(router?.push).toHaveBeenCalledWith("/(app)/categories/new");
  });

  it("mirrors the bottom destinations for the default Persian RTL locale", async () => {
    await render(<Providers />);

    expect(
      StyleSheet.flatten(screen.getByTestId("app-bottom-navigation").props.style)
        .flexDirection,
    ).toBe("row-reverse");
  });

  it("keeps the bottom destinations in LTR order for English", async () => {
    await preferencesStorage.setLocale("en");
    await render(<Providers />);

    await waitFor(() => expect(screen.getByTestId("app-tab-home").props.accessibilityLabel).toBe("Home"));
    expect(
      StyleSheet.flatten(screen.getByTestId("app-bottom-navigation").props.style)
        .flexDirection,
    ).toBe("row");
  });

  it("hides the bottom bar while a nested task form is open", async () => {
    segmentsMock.mockReturnValue(["(app)", "tasks", "new"]);

    const { toJSON } = await render(<Providers />);

    expect(toJSON()).toBeNull();
  });
});
