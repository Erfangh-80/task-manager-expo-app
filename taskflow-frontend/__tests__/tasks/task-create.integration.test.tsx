import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import type { PropsWithChildren } from "react";

import { AuthProvider } from "../../src/features/auth/state/AuthProvider";
import { preferencesStorage } from "../../src/features/auth/storage/preferences";
import { tokenStorage } from "../../src/features/auth/storage/token-storage";
import { TaskFormScreen } from "../../src/features/tasks/screens/TaskFormScreen";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { ThemeProvider } from "../../src/theme/ThemeProvider";
import type { Task } from "../../src/features/tasks/types";

jest.mock("expo-notifications", () => ({
  SchedulableTriggerInputTypes: { DATE: "date" },
  getPermissionsAsync: jest.fn().mockResolvedValue({
    status: "denied",
    granted: false,
    canAskAgain: true,
  }),
  getAllScheduledNotificationsAsync: jest.fn().mockResolvedValue([]),
  scheduleNotificationAsync: jest.fn().mockResolvedValue("notification-id"),
  cancelScheduledNotificationAsync: jest.fn().mockResolvedValue(undefined),
}));

interface RequestRecord {
  url: string;
  method: string;
  headers: Headers;
  body?: BodyInit | null;
}

const requests: RequestRecord[] = [];
const router = (globalThis as {
  __routerMock?: { push: jest.Mock; back: jest.Mock };
}).__routerMock;

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

function createdTask(): Task {
  return {
    id: "task-created",
    title: "Prepare release notes",
    description: null,
    status: "TODO",
    priority: "MEDIUM",
    completedAt: null,
    dueDate: null,
    categoryIds: [],
    categories: [],
    createdAt: "2026-12-12T10:00:00.000Z",
    updatedAt: "2026-12-12T10:00:00.000Z",
    deletedAt: null,
  };
}

function mockApiNetwork(
  taskResponse: () => Promise<Response>,
): jest.SpyInstance {
  return jest.spyOn(globalThis, "fetch").mockImplementation(
    async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const headers = new Headers(init?.headers);
      requests.push({ url, method, headers, body: init?.body });

      if (url.endsWith("/api/v1/auth/refresh") && method === "POST") {
        return jsonResponse({
          accessToken: "access-from-refresh",
          refreshToken: "rotated-refresh-token",
        });
      }

      if (url.includes("/api/v1/categories")) {
        return jsonResponse({ items: [], nextCursor: null });
      }

      if (url.endsWith("/api/v1/tasks") && method === "POST") {
        return taskResponse();
      }

      return jsonResponse(
        { error: { code: "NOT_FOUND", message: "Not found" } },
        404,
      );
    },
  );
}

function Providers({ children }: PropsWithChildren) {
  return (
    <ThemeProvider initialMode="light">
      <I18nProvider>
        <AuthProvider>{children}</AuthProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

async function renderCreateForm() {
  await tokenStorage.setRefreshToken("initial-refresh-token");
  return render(<TaskFormScreen mode="create" />, { wrapper: Providers });
}

beforeEach(async () => {
  requests.length = 0;
  router?.back.mockClear();
  router?.push.mockClear();
  await tokenStorage.clear();
  await preferencesStorage.setLocale("en");
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("task creation through the authenticated HTTP client", () => {
  it("sends the task from the native form and returns after a successful create", async () => {
    mockApiNetwork(async () => jsonResponse(createdTask(), 201));
    await renderCreateForm();

    await fireEvent.changeText(
      screen.getByTestId("task-form-title"),
      "  Prepare release notes  ",
    );
    await fireEvent.press(screen.getByTestId("task-form-submit"));

    await waitFor(() => expect(router?.back).toHaveBeenCalled());

    const createRequest = requests.find(
      ({ url, method }) => url.endsWith("/api/v1/tasks") && method === "POST",
    );
    expect(createRequest).toBeDefined();
    expect(createRequest?.headers.get("Authorization")).toBe(
      "Bearer access-from-refresh",
    );
    expect(JSON.parse(String(createRequest?.body))).toEqual({
      title: "Prepare release notes",
      description: null,
      status: "TODO",
      priority: "MEDIUM",
      dueDate: null,
      categoryIds: [],
    });
  });

  it("keeps the input visible and shows a recoverable message when create cannot reach the API", async () => {
    mockApiNetwork(async () => {
      throw new TypeError("Network request failed");
    });
    await renderCreateForm();

    await fireEvent.changeText(
      screen.getByTestId("task-form-title"),
      "Prepare release notes",
    );
    await fireEvent.press(screen.getByTestId("task-form-submit"));

    await waitFor(() =>
      expect(screen.getByText("Network error. Please try again.")).toBeTruthy(),
    );
    expect(screen.getByTestId("task-form-title").props.value).toBe(
      "Prepare release notes",
    );
    expect(router?.back).not.toHaveBeenCalled();
  });
});
