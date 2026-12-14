-- Persist per-user reminder settings and an idempotent in-app reminder inbox.
CREATE TYPE "notification_inbox_item_type" AS ENUM ('TASK_REMINDER');

CREATE TABLE "notification_preferences" (
    "user_id" UUID NOT NULL,
    "task_reminders_enabled" BOOLEAN NOT NULL DEFAULT TRUE,
    "reminder_time" VARCHAR(5) NOT NULL DEFAULT '09:00',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("user_id"),
    CONSTRAINT "notification_preferences_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "notification_preferences_reminder_time_check"
      CHECK ("reminder_time" ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$')
);

CREATE TABLE "notification_inbox_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "type" "notification_inbox_item_type" NOT NULL DEFAULT 'TASK_REMINDER',
    "task_title" TEXT NOT NULL,
    "due_date" DATE NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read_at" TIMESTAMPTZ(6),

    CONSTRAINT "notification_inbox_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "notification_inbox_items_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "notification_inbox_items_user_task_due_date_key"
ON "notification_inbox_items"("user_id", "task_id", "due_date");

CREATE INDEX "notification_inbox_items_user_created_at_idx"
ON "notification_inbox_items"("user_id", "created_at" DESC);

CREATE INDEX "notification_inbox_items_user_read_at_idx"
ON "notification_inbox_items"("user_id", "read_at");
