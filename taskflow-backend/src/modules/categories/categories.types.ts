export interface CategoryDto {
  id: string;
  name: string;
  color: string | null;
  taskCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryListDto {
  items: CategoryDto[];
  nextCursor: string | null;
}

export interface CreateCategoryInput {
  name: string;
  color?: string;
}

export interface UpdateCategoryInput {
  name?: string;
  color?: string | null;
}

export interface ListCategoriesQuery {
  q?: string;
  limit: number;
  cursor?: string;
}
