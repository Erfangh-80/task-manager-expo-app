import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import type { PropsWithChildren } from "react";
import { StyleSheet } from "react-native";

import type { SessionListResponse } from "../../src/features/auth/types";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { ThemeProvider } from "../../src/theme/ThemeProvider";
import type { ThemeMode } from "../../src/theme/tokens";
import { darkColors, lightColors } from "../../src/theme/tokens";
import { SessionManagementScreen } from "../../src/features/auth/screens/SessionManagementScreen";

const mockApi = {
  list: jest.fn(),
  revoke: jest.fn(),
  revokeAll: jest.fn(),
};
const mockRequestWithAuth = jest.fn();
const mockClearLocalSession = jest.fn();

jest.mock("../../src/features/auth/api/sessions-api", () => ({
  createSessionsApi: () => mockApi,
}));
jest.mock("../../src/features/auth/state/AuthProvider", () => ({
  useAuth: () => ({
    requestWithAuth: mockRequestWithAuth,
    clearLocalSession: mockClearLocalSession,
  }),
}));

const router = (globalThis as {
  __routerMock?: { back: jest.Mock; replace: jest.Mock };
}).__routerMock;

const CURRENT_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_ID = "33333333-3333-4333-8333-333333333333";
const EXPIRED_ID = "44444444-4444-4444-8444-444444444444";

function Providers({
  children,
  mode = "light",
}: PropsWithChildren<{ mode?: ThemeMode }>) {
  return (
    <ThemeProvider initialMode={mode}>
      <I18nProvider>{children}</I18nProvider>
    </ThemeProvider>
  );
}

function makeSession(
  id: string,
  overrides: Partial<SessionListResponse["items"][number]> = {},
): SessionListResponse["items"][number] {
  return {
    id,
    isCurrent: false,
    status: "active",
    createdAt: "2026-12-10T10:00:00.000Z",
    lastSeenAt: "2026-12-11T10:00:00.000Z",
    expiresAt: "2027-01-10T10:00:00.000Z",
    revokedAt: null,
    revokedReason: null,
    device: { deviceId: null, label: null, platform: "ios", appVersion: "1.0.0" },
    ...overrides,
  };
}

function page(
  items: SessionListResponse["items"],
  nextCursor: string | null = null,
): SessionListResponse {
  return { items, nextCursor };
}

function renderScreen(mode: ThemeMode = "light") {
  function Wrapper({ children }: PropsWithChildren) {
    return <Providers mode={mode}>{children}</Providers>;
  }

  return render(<SessionManagementScreen />, { wrapper: Wrapper });
}

beforeEach(() => {
  Object.values(mockApi).forEach((fn) => fn.mockReset());
  mockRequestWithAuth.mockReset();
  mockClearLocalSession.mockReset();
  mockClearLocalSession.mockResolvedValue(undefined);
});

describe("SessionManagementScreen", () => {
  it("loads the active list and renders available device metadata/current marker", async () => {
    mockApi.list.mockResolvedValueOnce(
      page([
        makeSession(OTHER_ID, { device: { deviceId: "phone-1", label: "Work phone", platform: "android", appVersion: "2.1" } }),
        makeSession(CURRENT_ID, { isCurrent: true, device: { deviceId: null, label: null, platform: null, appVersion: null } }),
      ]),
    );

    await renderScreen();

    await waitFor(() => expect(screen.getByText("Work phone")).toBeTruthy());
    expect(screen.getByTestId(`session-current-${CURRENT_ID}`)).toBeTruthy();
    expect(screen.getAllByText("فعال").length).toBeGreaterThan(1);
    expect(screen.getAllByText(/ساخته‌شده در/).length).toBe(2);
    expect(screen.getAllByText(/آخرین فعالیت در/).length).toBe(2);
    expect(screen.getAllByText(/انقضا در/).length).toBe(2);
    expect(mockApi.list).toHaveBeenCalledWith(
      { status: "active", limit: 20 },
      expect.anything(),
    );
    expect(screen.getByTestId("sessions-list")).toBeTruthy();
  });

  it("keeps the loading state visible until the first page resolves", async () => {
    let resolveList: ((response: SessionListResponse) => void) | undefined;
    mockApi.list.mockImplementationOnce(
      () =>
        new Promise<SessionListResponse>((resolve) => {
          resolveList = resolve;
        }),
    );

    await renderScreen();

    expect(screen.getByTestId("sessions-loading")).toBeTruthy();
    expect(screen.getByText("در حال بارگذاری نشست‌ها…")).toBeTruthy();

    resolveList?.(page([]));
    await waitFor(() => expect(screen.getByTestId("sessions-empty")).toBeTruthy());
  });

  it("switches status filters and refetches with the approved query", async () => {
    mockApi.list
      .mockResolvedValueOnce(page([makeSession(OTHER_ID)]))
      .mockResolvedValueOnce(page([
        makeSession(OTHER_ID, {
          status: "revoked",
          revokedAt: "2026-12-11T11:00:00.000Z",
          revokedReason: "REVOKE",
        }),
      ]));

    await renderScreen();
    await waitFor(() => expect(screen.getByTestId(`session-row-${OTHER_ID}`)).toBeTruthy());

    await fireEvent.press(screen.getByTestId("sessions-filter-revoked"));

    await waitFor(() => expect(mockApi.list).toHaveBeenCalledTimes(2));
    expect(mockApi.list).toHaveBeenLastCalledWith(
      { status: "revoked", limit: 20 },
      expect.anything(),
    );
    expect(screen.getAllByText("لغوشده").length).toBeGreaterThan(0);
  });

  it("shows an empty state and preserves loaded rows after a failed refresh", async () => {
    mockApi.list
      .mockResolvedValueOnce(page([]))
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockResolvedValueOnce(page([makeSession(OTHER_ID)]))
      .mockRejectedValueOnce(new TypeError("Network request failed"));

    await renderScreen();
    await waitFor(() => expect(screen.getByTestId("sessions-empty")).toBeTruthy());

    await fireEvent.press(screen.getByTestId("sessions-refresh-retry"));
    await waitFor(() => expect(screen.getByTestId("sessions-refresh-error")).toBeTruthy());
    await fireEvent.press(screen.getByTestId("sessions-refresh-error-retry"));
    await waitFor(() => expect(screen.getByTestId(`session-row-${OTHER_ID}`)).toBeTruthy());

    await fireEvent.press(screen.getByTestId("sessions-refresh"));
    await waitFor(() => expect(screen.getByTestId("sessions-refresh-error")).toBeTruthy());
    expect(screen.getByTestId(`session-row-${OTHER_ID}`)).toBeTruthy();
  });

  it("shows an initial loading error with a retry action", async () => {
    mockApi.list
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockResolvedValueOnce(page([makeSession(OTHER_ID)]));

    await renderScreen();
    await waitFor(() => expect(screen.getByTestId("sessions-error")).toBeTruthy());
    await fireEvent.press(screen.getByTestId("sessions-refresh-retry"));
    await waitFor(() => expect(screen.getByTestId(`session-row-${OTHER_ID}`)).toBeTruthy());
  });

  it("loads another opaque cursor page and retries a failed page", async () => {
    let rejectLoadMore: ((error: Error) => void) | undefined;
    mockApi.list
      .mockResolvedValueOnce(page([makeSession(OTHER_ID)], "opaque-next"))
      .mockImplementationOnce(
        () =>
          new Promise<SessionListResponse>((_resolve, reject) => {
            rejectLoadMore = reject;
          }),
      )
      .mockResolvedValueOnce(page([makeSession(EXPIRED_ID, { status: "expired" })]));

    await renderScreen();
    await waitFor(() => expect(screen.getByTestId(`session-row-${OTHER_ID}`)).toBeTruthy());

    await fireEvent.press(screen.getByTestId("sessions-load-more"));
    await waitFor(() =>
      expect(screen.getByText("در حال بارگذاری نشست‌های بیشتر…")).toBeTruthy(),
    );
    rejectLoadMore?.(new TypeError("Network request failed"));
    await waitFor(() => expect(screen.getByTestId("sessions-load-more-error")).toBeTruthy());
    await fireEvent.press(screen.getByTestId("sessions-load-more-retry"));

    await waitFor(() => expect(screen.getByTestId(`session-row-${EXPIRED_ID}`)).toBeTruthy());
    expect(mockApi.list).toHaveBeenNthCalledWith(
      2,
      { status: "active", limit: 20, cursor: "opaque-next" },
    );
  });

  it("confirms and revokes a non-current session, then refreshes the list", async () => {
    mockApi.list
      .mockResolvedValueOnce(page([makeSession(OTHER_ID)]))
      .mockResolvedValueOnce(page([]));
    mockApi.revoke.mockResolvedValue(undefined);

    await renderScreen();
    await waitFor(() => expect(screen.getByTestId(`session-revoke-${OTHER_ID}`)).toBeTruthy());
    await fireEvent.press(screen.getByTestId(`session-revoke-${OTHER_ID}`));

    expect(screen.getByTestId("sessions-revoke-dialog")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("sessions-revoke-dialog-confirm"));

    await waitFor(() => expect(mockApi.revoke).toHaveBeenCalledWith(OTHER_ID));
    expect(mockApi.list).toHaveBeenCalledTimes(2);
    expect(mockClearLocalSession).not.toHaveBeenCalled();
  });

  it("clears local auth after deleting the current session without issuing a second logout request", async () => {
    mockApi.list.mockResolvedValueOnce(page([
      makeSession(CURRENT_ID, { isCurrent: true }),
    ]));
    mockApi.revoke.mockResolvedValue(undefined);

    await renderScreen();
    await waitFor(() => expect(screen.getByTestId(`session-revoke-${CURRENT_ID}`)).toBeTruthy());
    await fireEvent.press(screen.getByTestId(`session-revoke-${CURRENT_ID}`));
    await fireEvent.press(screen.getByTestId("sessions-revoke-dialog-confirm"));

    await waitFor(() => expect(mockClearLocalSession).toHaveBeenCalledTimes(1));
    expect(mockApi.revoke).toHaveBeenCalledWith(CURRENT_ID);
    expect(mockApi.revokeAll).not.toHaveBeenCalled();
    expect(router?.replace).toHaveBeenCalledWith("/(auth)/login");
  });

  it("shows an expired row as explicitly revocable in the all-session filter", async () => {
    mockApi.list
      .mockResolvedValueOnce(page([]))
      .mockResolvedValueOnce(page([makeSession(EXPIRED_ID, { status: "expired" })]));

    await renderScreen();
    await fireEvent.press(screen.getByTestId("sessions-filter-all"));
    await waitFor(() => expect(screen.getByTestId(`session-revoke-${EXPIRED_ID}`)).toBeTruthy());
    expect(screen.getByText("منقضی‌شده")).toBeTruthy();
    expect(mockApi.list).toHaveBeenLastCalledWith(
      { status: "all", limit: 20 },
      expect.anything(),
    );
  });

  it("confirms revoke-all, renders the returned count, and retains local auth", async () => {
    mockApi.list
      .mockResolvedValueOnce(page([makeSession(CURRENT_ID, { isCurrent: true }), makeSession(OTHER_ID)]))
      .mockResolvedValueOnce(page([makeSession(CURRENT_ID, { isCurrent: true })]));
    mockApi.revokeAll.mockResolvedValue({ revokedCount: 1 });

    await renderScreen();
    await waitFor(() => expect(screen.getByTestId("sessions-revoke-all")).toBeTruthy());
    await fireEvent.press(screen.getByTestId("sessions-revoke-all"));
    expect(screen.getByText(/این دستگاه وارد می‌ماند/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId("sessions-revoke-all-dialog-confirm"));

    await waitFor(() => {
      expect(screen.getByTestId("sessions-success")).toBeTruthy();
      expect(screen.getByText("یک نشست فعال دیگر لغو شد. این دستگاه وارد می‌ماند.")).toBeTruthy();
    });
    expect(mockApi.revokeAll).toHaveBeenCalledTimes(1);
    expect(mockApi.list).toHaveBeenCalledTimes(2);
    expect(mockClearLocalSession).not.toHaveBeenCalled();
  });

  it("provides a back action and renders Persian RTL and English LTR", async () => {
    mockApi.list.mockResolvedValueOnce(page([]));
    await renderScreen();

    await waitFor(() => expect(screen.getByText("نشست‌های حساب کاربری")).toBeTruthy());
    expect(
      StyleSheet.flatten(screen.getByTestId("session-management-screen").props.style)
        .backgroundColor,
    ).toBe(lightColors.background);
    expect(
      StyleSheet.flatten(screen.getByText("نشست‌های حساب کاربری").props.style)
        .writingDirection,
    ).toBe("rtl");

    await fireEvent.press(screen.getByTestId("sessions-language-en"));
    await waitFor(() => expect(screen.getByText("Account sessions")).toBeTruthy());
    expect(
      StyleSheet.flatten(screen.getByText("Account sessions").props.style)
        .writingDirection,
    ).toBe("ltr");

    await fireEvent.press(screen.getByTestId("sessions-back"));
    expect(router?.back).toHaveBeenCalled();
  });

  it("consumes semantic dark theme tokens", async () => {
    mockApi.list.mockResolvedValueOnce(page([]));
    await renderScreen("dark");

    await waitFor(() => expect(screen.getByTestId("sessions-empty")).toBeTruthy());
    expect(
      StyleSheet.flatten(screen.getByTestId("session-management-screen").props.style)
        .backgroundColor,
    ).toBe(darkColors.background);
  });

  it("announces failures without exposing server internals", async () => {
    mockApi.list.mockRejectedValueOnce(new Error("internal database details"));

    await renderScreen();
    await waitFor(() => expect(screen.getByTestId("sessions-error")).toBeTruthy());
    expect(screen.queryByText("internal database details")).toBeNull();
    expect(screen.getByTestId("sessions-error").props.accessibilityRole).toBe("alert");
  });
});
