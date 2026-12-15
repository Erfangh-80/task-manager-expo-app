import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { ComponentProps } from "react";
import { StyleSheet } from "react-native";

import { CalendarDatePicker } from "../../src/features/tasks/components/CalendarDatePicker";
import { preferencesStorage } from "../../src/features/local-data/preferences-storage";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { ThemeProvider } from "../../src/theme/ThemeProvider";

async function renderPicker(
  props: Partial<ComponentProps<typeof CalendarDatePicker>> = {},
) {
  const onChange = props.onChange ?? jest.fn();

  const result = await render(
    <ThemeProvider initialMode="light">
      <I18nProvider>
        <CalendarDatePicker
          label="Due date"
          value="2026-12-10"
          onChange={onChange}
          testID="due-date"
          {...props}
        />
      </I18nProvider>
    </ThemeProvider>,
  );

  return { ...result, onChange };
}

beforeEach(async () => {
  await preferencesStorage.setLocale("fa");
});

describe("CalendarDatePicker", () => {
  it("shows a Jalali Persian RTL calendar and returns a Gregorian date-only value", async () => {
    const { onChange } = await renderPicker();

    await fireEvent.press(screen.getByTestId("due-date-open"));

    expect(screen.getByTestId("due-date-month-title")).toHaveTextContent(
      "آذر ۱۴۰۵",
    );
    expect(screen.getByTestId("due-date-weekday-0")).toHaveTextContent("ش");
    expect(
      StyleSheet.flatten(screen.getByTestId("due-date-calendar").props.style),
    ).toMatchObject({ direction: "rtl" });
    expect(
      screen.getByTestId("due-date-day-2026-12-10").props.accessibilityState,
    ).toMatchObject({ selected: true });

    await fireEvent.press(screen.getByTestId("due-date-day-2026-12-11"));

    expect(onChange).toHaveBeenCalledWith("2026-12-11");
    expect(screen.queryByTestId("due-date-calendar")).toBeNull();
  });

  it("shows a Gregorian English LTR calendar and navigates across a year", async () => {
    await preferencesStorage.setLocale("en");
    const { onChange } = await renderPicker();
    await waitFor(() =>
      expect(screen.getByTestId("due-date-value")).toHaveTextContent(
        "Dec 10, 2026",
      ),
    );

    await fireEvent.press(screen.getByTestId("due-date-open"));

    expect(screen.getByTestId("due-date-month-title")).toHaveTextContent(
      "December 2026",
    );
    expect(
      StyleSheet.flatten(screen.getByTestId("due-date-calendar").props.style),
    ).not.toHaveProperty("direction", "rtl");
    expect(
      screen.getByTestId("due-date-day-2026-12-10").props.accessibilityState,
    ).toMatchObject({ selected: true });

    await fireEvent.press(screen.getByTestId("due-date-next-month"));
    expect(screen.getByTestId("due-date-month-title")).toHaveTextContent(
      "January 2027",
    );

    await fireEvent.press(screen.getByTestId("due-date-day-2027-01-05"));
    expect(onChange).toHaveBeenCalledWith("2027-01-05");
  });

  it("disables dates and month navigation outside explicit bounds", async () => {
    const { onChange } = await renderPicker({
      minDate: "2026-12-10",
      maxDate: "2026-12-12",
    });

    await fireEvent.press(screen.getByTestId("due-date-open"));

    expect(
      screen.getByTestId("due-date-day-2026-12-09").props.accessibilityState,
    ).toMatchObject({ disabled: true });
    expect(
      screen.getByTestId("due-date-day-2026-12-13").props.accessibilityState,
    ).toMatchObject({ disabled: true });
    expect(
      screen.getByTestId("due-date-previous-month").props.accessibilityState,
    ).toMatchObject({ disabled: true });
    expect(
      screen.getByTestId("due-date-next-month").props.accessibilityState,
    ).toMatchObject({ disabled: true });

    await fireEvent.press(screen.getByTestId("due-date-day-2026-12-09"));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("announces empty and invalid values and clears a selection", async () => {
    const { onChange, rerender } = await renderPicker({ value: "" });

    expect(screen.getByTestId("due-date-empty")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("due-date-open"));
    expect(screen.getByTestId("due-date-month-title")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("due-date-close"));

    await rerender(
      <ThemeProvider initialMode="light">
        <I18nProvider>
          <CalendarDatePicker
            label="Due date"
            value="2026-02-30"
            onChange={onChange}
            testID="due-date"
          />
        </I18nProvider>
      </ThemeProvider>,
    );

    expect(screen.getByTestId("due-date-invalid")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("due-date-open"));
    await fireEvent.press(screen.getByTestId("due-date-clear"));
    expect(onChange).toHaveBeenCalledWith("");
  });
});
