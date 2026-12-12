import type { Request, RequestHandler } from "express";

import { HttpError } from "../../shared/http-error";
import {
  categoryParamsSchema,
  createCategorySchema,
  listCategoriesQuerySchema,
  listCategoryTasksQuerySchema,
  updateCategorySchema,
} from "./categories.schemas";
import {
  createCategory,
  deleteCategory,
  getCategory,
  listCategories,
  listCategoryTasks,
  updateCategory,
} from "./categories.service";

function authenticatedUserId(request: Request): string {
  const userId = request.auth?.userId;

  if (!userId) {
    throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
  }

  return userId;
}

export const listCategoriesHandler: RequestHandler = async (request, response) => {
  const userId = authenticatedUserId(request);
  const query = listCategoriesQuerySchema.parse(request.query);

  response.status(200).json(await listCategories(userId, query));
};

export const listCategoryTasksHandler: RequestHandler = async (
  request,
  response,
) => {
  const userId = authenticatedUserId(request);
  const { categoryId } = categoryParamsSchema.parse(request.params);
  const query = listCategoryTasksQuerySchema.parse(request.query);

  response
    .status(200)
    .json(await listCategoryTasks(userId, categoryId, query));
};

export const createCategoryHandler: RequestHandler = async (request, response) => {
  const userId = authenticatedUserId(request);
  const input = createCategorySchema.parse(request.body);

  response.status(201).json(await createCategory(userId, input));
};

export const getCategoryHandler: RequestHandler = async (request, response) => {
  const userId = authenticatedUserId(request);
  const { categoryId } = categoryParamsSchema.parse(request.params);

  response.status(200).json(await getCategory(userId, categoryId));
};

export const updateCategoryHandler: RequestHandler = async (request, response) => {
  const userId = authenticatedUserId(request);
  const { categoryId } = categoryParamsSchema.parse(request.params);
  const input = updateCategorySchema.parse(request.body);

  response.status(200).json(await updateCategory(userId, categoryId, input));
};

export const deleteCategoryHandler: RequestHandler = async (request, response) => {
  const userId = authenticatedUserId(request);
  const { categoryId } = categoryParamsSchema.parse(request.params);

  await deleteCategory(userId, categoryId);
  response.status(204).send();
};
