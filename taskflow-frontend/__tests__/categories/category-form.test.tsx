import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { CategoryFormScreen } from "../../src/features/categories/screens/CategoryFormScreen";
import type { Category } from "../../src/features/categories/types";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { ApiError } from "../../src/lib/api-client";

const mockApi = {
  list: jest.fn(),
  get: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
};

jest.mock("../../src/features/categories/api/categories-api", () => ({
  createCategoriesApi: () => mockApi,
}));

jest.mock("../../src/features/auth/state/AuthProvider", () => ({
  useAuth: () => ({ requestWithAuth: jest.fn() }),
}));

const router = (globalThis as {
  __routerMock?: { push: jest.Mock; back: jest.Mock };
}).__routerMock;

const work: Category = {
  id: "cat-1",
  name: "Work",
  color: "#0F766E",
  taskCount: 0,
  createdAt: "2026-12-07T10:00:00.000Z",
  updatedAt: "2026-12-07T10:00:00.000Z",
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

function renderCreate() {
  return render(<CategoryFormScreen mode="create" />, {
    wrapper: I18nProvider,
  });
}

function renderEdit() {
  return render(<CategoryFormScreen mode="edit" categoryId="cat-1" />, {
    wrapper: I18nProvider,
  });
}

beforeEach(() => {
  Object.values(mockApi).forEach((fn) => fn.mockReset());
});

describe("create category form", () => {
  it("validates a blank name locally and does not submit", async () => {
    await renderCreate();

    await fireEvent.press(screen.getByTestId("category-form-submit"));

    await waitFor(() =>
      expect(screen.getByTestId("category-form-name-error")).toHaveTextContent(
        "نام دسته‌بندی الزامی است.",
      ),
    );
    expect(mockApi.create).not.toHaveBeenCalled();
  });

  it("submits a trimmed name and selected color, then returns", async () => {
    mockApi.create.mockResolvedValueOnce(work);

    await renderCreate();

    await fireEvent.changeText(screen.getByTestId("category-form-name"), "  Work  ");
    await fireEvent.press(screen.getByTestId("category-form-color-teal"));
    await fireEvent.press(screen.getByTestId("category-form-submit"));

    await waitFor(() =>
      expect(mockApi.create).toHaveBeenCalledWith({
        name: "Work",
        color: "#0F766E",
      }),
    );
    expect(router?.back).toHaveBeenCalled();
  });

  it("omits color when no color is selected", async () => {
    mockApi.create.mockResolvedValueOnce({ ...work, color: null });

    await renderCreate();

    await fireEvent.changeText(screen.getByTestId("category-form-name"), "Work");
    await fireEvent.press(screen.getByTestId("category-form-submit"));

    await waitFor(() =>
      expect(mockApi.create).toHaveBeenCalledWith({ name: "Work" }),
    );
  });

  it("prevents duplicate submits while the request is pending", async () => {
    const pending = deferred<Category>();
    mockApi.create.mockReturnValueOnce(pending.promise);

    await renderCreate();

    await fireEvent.changeText(screen.getByTestId("category-form-name"), "Work");
    await fireEvent.press(screen.getByTestId("category-form-submit"));
    await fireEvent.press(screen.getByTestId("category-form-submit"));

    expect(mockApi.create).toHaveBeenCalledTimes(1);

    pending.resolve(work);
    await waitFor(() => expect(router?.back).toHaveBeenCalled());
  });

  it("shows a name error on a canonical duplicate", async () => {
    mockApi.create.mockRejectedValueOnce(
      new ApiError(409, "CATEGORY_NAME_TAKEN", "Taken"),
    );

    await renderCreate();

    await fireEvent.changeText(screen.getByTestId("category-form-name"), "Work");
    await fireEvent.press(screen.getByTestId("category-form-submit"));

    await waitFor(() =>
      expect(screen.getByTestId("category-form-name-error")).toHaveTextContent(
        "دسته‌بندی با این نام از قبل وجود دارد.",
      ),
    );
    expect(router?.back).not.toHaveBeenCalled();
  });

  it("maps a server validation issue to the name field", async () => {
    mockApi.create.mockRejectedValueOnce(
      new ApiError(400, "VALIDATION_ERROR", "Invalid", {
        issues: [{ path: ["name"], code: "custom", message: "invalid" }],
      }),
    );

    await renderCreate();

    await fireEvent.changeText(screen.getByTestId("category-form-name"), "Work");
    await fireEvent.press(screen.getByTestId("category-form-submit"));

    await waitFor(() =>
      expect(screen.getByTestId("category-form-name-error")).toBeTruthy(),
    );
  });

  it("shows a retryable form error for a network failure", async () => {
    mockApi.create.mockRejectedValueOnce(
      new TypeError("Network request failed"),
    );

    await renderCreate();

    await fireEvent.changeText(screen.getByTestId("category-form-name"), "Work");
    await fireEvent.press(screen.getByTestId("category-form-submit"));

    await waitFor(() =>
      expect(screen.getByTestId("category-form-error")).toHaveTextContent(
        "خطای شبکه. دوباره تلاش کنید.",
      ),
    );
  });
});

describe("edit category form", () => {
  it("loads and prefills the category", async () => {
    mockApi.get.mockResolvedValueOnce(work);

    await renderEdit();

    await waitFor(() =>
      expect(screen.getByTestId("category-form-name")).toHaveDisplayValue(
        "Work",
      ),
    );
    expect(
      screen.getByTestId("category-form-color-teal").props.accessibilityState,
    ).toEqual({ selected: true });
  });

  it("saves only the changed fields and returns", async () => {
    mockApi.get.mockResolvedValueOnce(work);
    mockApi.update.mockResolvedValueOnce({ ...work, name: "Deep Work" });

    await renderEdit();
    await waitFor(() =>
      expect(screen.getByTestId("category-form-name")).toHaveDisplayValue(
        "Work",
      ),
    );

    await fireEvent.changeText(
      screen.getByTestId("category-form-name"),
      "Deep Work",
    );
    await fireEvent.press(screen.getByTestId("category-form-submit"));

    await waitFor(() =>
      expect(mockApi.update).toHaveBeenCalledWith("cat-1", {
        name: "Deep Work",
      }),
    );
    expect(router?.back).toHaveBeenCalled();
  });

  it("returns without a request when nothing changed", async () => {
    mockApi.get.mockResolvedValueOnce(work);

    await renderEdit();
    await waitFor(() =>
      expect(screen.getByTestId("category-form-name")).toHaveDisplayValue(
        "Work",
      ),
    );

    await fireEvent.press(screen.getByTestId("category-form-submit"));

    await waitFor(() => expect(router?.back).toHaveBeenCalled());
    expect(mockApi.update).not.toHaveBeenCalled();
  });

  it("shows not-found and returns when the category was deleted", async () => {
    mockApi.get.mockRejectedValueOnce(
      new ApiError(404, "NOT_FOUND", "Missing"),
    );

    await renderEdit();

    await waitFor(() =>
      expect(screen.getByText("این دسته‌بندی دیگر وجود ندارد.")).toBeTruthy(),
    );

    await fireEvent.press(screen.getByTestId("category-form-error-retry"));

    expect(router?.back).toHaveBeenCalled();
  });

  it("returns when a save reports the category is gone", async () => {
    mockApi.get.mockResolvedValueOnce(work);
    mockApi.update.mockRejectedValueOnce(
      new ApiError(404, "NOT_FOUND", "Missing"),
    );

    await renderEdit();
    await waitFor(() =>
      expect(screen.getByTestId("category-form-name")).toHaveDisplayValue(
        "Work",
      ),
    );

    await fireEvent.changeText(screen.getByTestId("category-form-name"), "Renamed");
    await fireEvent.press(screen.getByTestId("category-form-submit"));

    await waitFor(() => expect(mockApi.update).toHaveBeenCalled());
    expect(router?.back).toHaveBeenCalled();
  });
});
