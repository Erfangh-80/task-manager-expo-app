import { createCategoriesApi } from "../../src/features/categories/api/categories-api";

const request = jest.fn();

beforeEach(() => {
  request.mockReset();
});

describe("categories API", () => {
  it("builds a list URL with only the provided parameters", async () => {
    request.mockResolvedValue({ items: [], nextCursor: null });
    const api = createCategoriesApi(request);

    await api.list({ q: "deep work", limit: 25, cursor: "abc" });

    expect(request).toHaveBeenCalledWith(
      "/api/v1/categories?q=deep+work&limit=25&cursor=abc",
      {},
    );
  });

  it("omits empty parameters and forwards the abort signal", async () => {
    request.mockResolvedValue({ items: [], nextCursor: null });
    const api = createCategoriesApi(request);
    const controller = new AbortController();

    await api.list({ q: "", limit: 50 }, controller.signal);

    expect(request).toHaveBeenCalledWith("/api/v1/categories?limit=50", {
      signal: controller.signal,
    });
  });

  it("gets a category by id", async () => {
    request.mockResolvedValue({ id: "cat-1" });
    const api = createCategoriesApi(request);
    const controller = new AbortController();

    await api.get("cat-1", controller.signal);

    expect(request).toHaveBeenCalledWith("/api/v1/categories/cat-1", {
      signal: controller.signal,
    });
  });

  it("creates a category with a JSON body", async () => {
    request.mockResolvedValue({ id: "cat-1" });
    const api = createCategoriesApi(request);

    await api.create({ name: "Work", color: "#0F766E" });

    expect(request).toHaveBeenCalledWith("/api/v1/categories", {
      method: "POST",
      body: JSON.stringify({ name: "Work", color: "#0F766E" }),
    });
  });

  it("patches a category with only the changed fields", async () => {
    request.mockResolvedValue({ id: "cat-1" });
    const api = createCategoriesApi(request);

    await api.update("cat-1", { color: null });

    expect(request).toHaveBeenCalledWith("/api/v1/categories/cat-1", {
      method: "PATCH",
      body: JSON.stringify({ color: null }),
    });
  });

  it("deletes a category", async () => {
    request.mockResolvedValue(undefined);
    const api = createCategoriesApi(request);

    await expect(api.remove("cat-1")).resolves.toBeUndefined();

    expect(request).toHaveBeenCalledWith("/api/v1/categories/cat-1", {
      method: "DELETE",
    });
  });
});
