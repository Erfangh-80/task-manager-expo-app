import { Router } from "express";

import { requireAuth } from "../../middleware/require-auth";
import {
  createCategoryHandler,
  deleteCategoryHandler,
  getCategoryHandler,
  listCategoriesHandler,
  updateCategoryHandler,
} from "./categories.controller";

export const categoriesRouter = Router();

categoriesRouter.use(requireAuth);
categoriesRouter.get("/", listCategoriesHandler);
categoriesRouter.post("/", createCategoryHandler);
categoriesRouter.get("/:categoryId", getCategoryHandler);
categoriesRouter.patch("/:categoryId", updateCategoryHandler);
categoriesRouter.delete("/:categoryId", deleteCategoryHandler);
