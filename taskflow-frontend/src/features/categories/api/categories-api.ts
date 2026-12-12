import type {
  Category,
  CategoryListResponse,
  CreateCategoryInput,
  ListCategoriesParams,
  UpdateCategoryInput,
} from "../types";

export type AuthenticatedRequest = <T>(
  path: string,
  init?: RequestInit,
) => Promise<T>;

export function createCategoriesApi(request: AuthenticatedRequest) {
  return {
    list(
      params: ListCategoriesParams,
      signal?: AbortSignal,
    ): Promise<CategoryListResponse> {
      const search = new URLSearchParams();

      if (params.q) {
        search.set("q", params.q);
      }
      if (params.limit) {
        search.set("limit", String(params.limit));
      }
      if (params.cursor) {
        search.set("cursor", params.cursor);
      }

      const suffix = search.toString();

      return request<CategoryListResponse>(
        `/api/v1/categories${suffix ? `?${suffix}` : ""}`,
        signal ? { signal } : {},
      );
    },

    get(id: string, signal?: AbortSignal): Promise<Category> {
      return request<Category>(`/api/v1/categories/${id}`, signal ? { signal } : {});
    },

    create(input: CreateCategoryInput): Promise<Category> {
      return request<Category>("/api/v1/categories", {
        method: "POST",
        body: JSON.stringify(input),
      });
    },

    update(id: string, input: UpdateCategoryInput): Promise<Category> {
      return request<Category>(`/api/v1/categories/${id}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      });
    },

    remove(id: string): Promise<void> {
      return request<void>(`/api/v1/categories/${id}`, { method: "DELETE" });
    },
  };
}

export type CategoriesApi = ReturnType<typeof createCategoriesApi>;
