-- Tasks feature: additive migration.
-- Creates task enums, the tasks table with the completion invariant, the
-- canonical search key trigger/index, and the task_categories join table with
-- same-owner composite foreign keys.

-- CreateEnum
CREATE TYPE "task_status" AS ENUM ('TODO', 'IN_PROGRESS', 'DONE');

-- CreateEnum
CREATE TYPE "task_priority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');

-- CreateTable
CREATE TABLE "tasks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" "task_status" NOT NULL DEFAULT 'TODO',
    "priority" "task_priority" NOT NULL DEFAULT 'MEDIUM',
    "completed_at" TIMESTAMPTZ(6),
    "due_date" DATE,
    "search_key" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "tasks_status_completed_at_check" CHECK (
        ("status" = 'DONE' AND "completed_at" IS NOT NULL) OR
        ("status" <> 'DONE' AND "completed_at" IS NULL)
    ),
    CONSTRAINT "tasks_title_not_blank" CHECK (btrim("title") <> '')
);

-- CreateIndex
CREATE UNIQUE INDEX "tasks_id_user_id_key" ON "tasks"("id", "user_id");

-- CreateIndex
CREATE INDEX "tasks_user_id_deleted_at_created_at_idx" ON "tasks"("user_id", "deleted_at", "created_at" DESC);

-- CreateIndex
CREATE INDEX "tasks_user_id_deleted_at_due_date_idx" ON "tasks"("user_id", "deleted_at", "due_date");

-- CreateIndex
CREATE INDEX "tasks_user_id_deleted_at_status_idx" ON "tasks"("user_id", "deleted_at", "status");

-- CreateIndex
CREATE INDEX "tasks_user_id_deleted_at_priority_idx" ON "tasks"("user_id", "deleted_at", "priority");

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Canonical search support. The trigger is the only writer of search_key.
-- app_canonicalize_text was created by the Categories migrations.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE OR REPLACE FUNCTION app_tasks_set_search_key()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.search_key := app_canonicalize_text(
    coalesce(NEW.title, '') || ' ' || coalesce(NEW.description, '')
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER tasks_set_search_key
BEFORE INSERT OR UPDATE OF title, description ON tasks
FOR EACH ROW
EXECUTE FUNCTION app_tasks_set_search_key();

-- CreateIndex
CREATE INDEX "tasks_search_key_trgm_idx" ON "tasks" USING GIN ("search_key" gin_trgm_ops);

-- CreateTable
CREATE TABLE "task_categories" (
    "task_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "task_categories_pkey" PRIMARY KEY ("task_id", "category_id")
);

-- CreateIndex
CREATE INDEX "task_categories_category_id_task_id_idx" ON "task_categories"("category_id", "task_id");

-- CreateIndex
CREATE INDEX "task_categories_user_id_task_id_idx" ON "task_categories"("user_id", "task_id");

-- AddForeignKey: composite FKs make cross-user assignment impossible.
ALTER TABLE "task_categories" ADD CONSTRAINT "task_categories_task_id_user_id_fkey" FOREIGN KEY ("task_id", "user_id") REFERENCES "tasks"("id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_categories" ADD CONSTRAINT "task_categories_category_id_user_id_fkey" FOREIGN KEY ("category_id", "user_id") REFERENCES "categories"("id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE;
