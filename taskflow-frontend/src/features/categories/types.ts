export interface Category {
  id: string;
  name: string;
  color: string | null;
  taskCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryListResponse {
  items: Category[];
  nextCursor: string | null;
}

export interface ListCategoriesParams {
  q?: string;
  limit?: number;
  cursor?: string;
}

export interface CreateCategoryInput {
  name: string;
  color?: string;
}

export interface UpdateCategoryInput {
  name?: string;
  color?: string | null;
}
