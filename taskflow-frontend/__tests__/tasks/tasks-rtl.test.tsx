import { render, screen, waitFor } from "@testing-library/react-native";

import { preferencesStorage } from "../../src/features/auth/storage/preferences";
import { TasksScreen } from "../../src/features/tasks/screens/TasksScreen";
import type { Task } from "../../src/features/tasks/types";
import { I18nProvider } from "../../src/i18n/I18nProvider";

const mockApi = {
  list: jest.fn(),
  get: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  listTrash: jest.fn(),
  restore: jest.fn(),
};
const mockRequestWithAuth = jest.fn();

jest.mock("../../src/features/tasks/api/tasks-api", () => ({
  createTasksApi: () => mockApi,
}));

jest.mock("../../src/features/tasks/hooks/useCategoryOptions", () => ({
  useCategoryOptions: () => ({ items: [], status: "success", reload: jest.fn() }),
}));

jest.mock("../../src/features/auth/state/AuthProvider", () => ({
  useAuth: () => ({
    state: { user: null },
    requestWithAuth: mockRequestWithAuth,
  }),
}));

const task: Task = {
  id: "task-1",
  title: "گزارش",
  description: null,
  status: "TODO",
  priority: "MEDIUM",
  completedAt: null,
  dueDate: null,
  categoryIds: [],
  categories: [],
  createdAt: "2026-12-07T10:00:00.000Z",
  updatedAt: "2026-12-07T10:00:00.000Z",
  deletedAt: null,
};

function renderScreen() {
  return render(<TasksScreen />, { wrapper: I18nProvider });
}

beforeEach(() => {
  Object.values(mockApi).forEach((fn) => fn.mockReset());
});

describe("tasks RTL and LTR", () => {
  it("mirrors the Persian layout and text", async () => {
    mockApi.list.mockResolvedValue({
      items: [task],
      page: 1,
      pageSize: 20,
      total: 1,
    });

    await renderScreen();

    await waitFor(() => expect(screen.getByText("گزارش")).toBeTruthy());

    expect(screen.getByText("کارها")).toHaveStyle({
      textAlign: "right",
      writingDirection: "rtl",
    });
    expect(screen.getByTestId("tasks-search")).toHaveStyle({
      textAlign: "right",
      writingDirection: "rtl",
    });
    expect(screen.getByText("گزارش")).toHaveStyle({
      textAlign: "right",
      writingDirection: "rtl",
    });
  });

  it("renders the English layout left-to-right", async () => {
    await preferencesStorage.setLocale("en");
    mockApi.list.mockResolvedValue({
      items: [{ ...task, title: "Report" }],
      page: 1,
      pageSize: 20,
      total: 1,
    });

    await renderScreen();

    await waitFor(() => expect(screen.getByText("Tasks")).toBeTruthy());
    await waitFor(() => expect(screen.getByText("Report")).toBeTruthy());

    expect(screen.getByText("Tasks")).toHaveStyle({
      textAlign: "left",
      writingDirection: "ltr",
    });
  });
});
