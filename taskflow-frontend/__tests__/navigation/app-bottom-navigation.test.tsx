import { fireEvent, render, screen } from "@testing-library/react-native";
import { useSegments } from "expo-router";
import { StyleSheet } from "react-native";

import { AppBottomNavigation } from "../../src/components/AppBottomNavigation";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { ThemeProvider } from "../../src/theme/ThemeProvider";

const router = (globalThis as {
  __routerMock?: { push: jest.Mock };
}).__routerMock;
const segmentsMock = useSegments as jest.Mock;

function Providers() {
  return (
    <ThemeProvider initialMode="light">
      <I18nProvider>
        <AppBottomNavigation />
      </I18nProvider>
    </ThemeProvider>
  );
}

beforeEach(() => {
  router?.push.mockClear();
  segmentsMock.mockReturnValue(["(app)", "tasks"]);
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

  it("opens the route selected from the bottom bar", async () => {
    await render(<Providers />);

    await fireEvent.press(screen.getByTestId("app-tab-more"));

    expect(router?.push).toHaveBeenCalledWith("/(app)/more");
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

  it("hides the bottom bar while a nested task form is open", async () => {
    segmentsMock.mockReturnValue(["(app)", "tasks", "new"]);

    const { toJSON } = await render(<Providers />);

    expect(toJSON()).toBeNull();
  });
});
