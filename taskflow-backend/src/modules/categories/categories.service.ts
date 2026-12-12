import { HttpError } from "../../shared/http-error";
import { canonicalizeText } from "./canonicalize";
import { decodeCursor, encodeCursor } from "./cursor";
import { toTaskDto } from "../tasks/tasks.mappers";
import type { TaskListDto } from "../tasks/tasks.types";
import { toCategoryDto } from "./categories.mappers";
import {
  createCategory as createCategoryRecord,
  deleteCategory as deleteCategoryRecord,
  findCategoryByCanonicalName,
  findCategoryById,
  listCategories as listCategoryRecords,
  listCategoryTasks as listCategoryTaskRecords,
  updateCategory as updateCategoryRecord,
} from "./categories.repository";
import type {
  CategoryListDto,
  CreateCategoryInput,
  ListCategoriesQuery,
  ListCategoryTasksQuery,
  UpdateCategoryInput,
} from "./categories.types";

function categoryNotFound(): HttpError {
  return new HttpError(404, "Category not found", "NOT_FOUND");
}

function categoryNameTaken(): HttpError {
  return new HttpError(
    409,
    "A category with this name already exists.",
    "CATEGORY_NAME_TAKEN",
  );
}

function invalidCursor(): HttpError {
  return new HttpError(400, "Invalid category cursor", "VALIDATION_ERROR");
}

function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }

  const candidate = error as { code?: unknown; meta?: { code?: unknown } };

  return (
    candidate.code === "P2002" ||
    candidate.code === "23505" ||
    candidate.meta?.code === "23505"
  );
}

export async function createCategory(
  userId: string,
  input: CreateCategoryInput,
): Promise<ReturnType<typeof toCategoryDto>> {
  const nameKey = canonicalizeText(input.name);

  if (nameKey.length === 0) {
    throw new HttpError(
      400,
      "Category name must contain a visible character",
      "VALIDATION_ERROR",
    );
  }

  const existing = await findCategoryByCanonicalName(userId, nameKey);

  if (existing) {
    throw categoryNameTaken();
  }

  try {
    const result = await createCategoryRecord({
      userId,
      name: input.name,
      color: input.color ?? null,
    });

    if (result.status === "limit_reached") {
      throw new HttpError(
        409,
        "Category limit reached",
        "CATEGORY_LIMIT_REACHED",
      );
    }

    return toCategoryDto(result.category);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw categoryNameTaken();
    }

    throw error;
  }
}

export async function listCategories(
  userId: string,
  query: ListCategoriesQuery,
): Promise<CategoryListDto> {
  const canonicalQuery = query.q ? canonicalizeText(query.q) : "";
  let cursorId: string | null = null;

  if (query.cursor) {
    cursorId = decodeCursor(query.cursor);

    if (!cursorId) {
      throw invalidCursor();
    }

    const cursorCategory = await findCategoryById(userId, cursorId);

    if (!cursorCategory) {
      throw invalidCursor();
    }
  }

  const rows = await listCategoryRecords({
    userId,
    canonicalQuery,
    limit: query.limit,
    cursorId,
  });

  const hasMore = rows.length > query.limit;
  const page = hasMore ? rows.slice(0, query.limit) : rows;
  const last = page[page.length - 1];

  return {
    items: page.map(toCategoryDto),
    nextCursor: hasMore && last ? encodeCursor(last.id) : null,
  };
}

export async function getCategory(
  userId: string,
  categoryId: string,
): Promise<ReturnType<typeof toCategoryDto>> {
  const category = await findCategoryById(userId, categoryId);

  if (!category) {
    throw categoryNotFound();
  }

  return toCategoryDto(category);
}

export async function updateCategory(
  userId: string,
  categoryId: string,
  input: UpdateCategoryInput,
): Promise<ReturnType<typeof toCategoryDto>> {
  const current = await findCategoryById(userId, categoryId);

  if (!current) {
    throw categoryNotFound();
  }

  const nextName = input.name ?? current.name;
  const nextColor =
    input.color === undefined ? current.color : input.color;
  const nameChanged =
    input.name !== undefined && input.name !== current.name;
  const colorChanged =
    input.color !== undefined && input.color !== current.color;

  if (!nameChanged && !colorChanged) {
    return toCategoryDto(current);
  }

  if (input.name !== undefined) {
    const nextNameKey = canonicalizeText(input.name);

    if (nextNameKey.length === 0) {
      throw new HttpError(
        400,
        "Category name must contain a visible character",
        "VALIDATION_ERROR",
      );
    }

    if (nextNameKey !== current.nameKey) {
      const duplicate = await findCategoryByCanonicalName(
        userId,
        nextNameKey,
        current.id,
      );

      if (duplicate) {
        throw categoryNameTaken();
      }
    }
  }

  try {
    const updated = await updateCategoryRecord({
      id: current.id,
      userId,
      name: nextName,
      color: nextColor,
    });

    if (!updated) {
      throw categoryNotFound();
    }

    return toCategoryDto(updated);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw categoryNameTaken();
    }

    throw error;
  }
}

export async function listCategoryTasks(
  userId: string,
  categoryId: string,
  query: ListCategoryTasksQuery,
): Promise<TaskListDto> {
  const category = await findCategoryById(userId, categoryId);

  if (!category) {
    throw categoryNotFound();
  }

  const result = await listCategoryTaskRecords({
    userId,
    categoryId,
    page: query.page,
    pageSize: query.pageSize,
  });

  return {
    items: result.items.map(toTaskDto),
    page: query.page,
    pageSize: query.pageSize,
    total: result.total,
  };
}

export async function deleteCategory(
  userId: string,
  categoryId: string,
): Promise<void> {
  await deleteCategoryRecord(userId, categoryId);
}
