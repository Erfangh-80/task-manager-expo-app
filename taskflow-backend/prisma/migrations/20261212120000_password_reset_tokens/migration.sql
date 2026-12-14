-- Store only one-way digests of high-entropy password-reset tokens.
CREATE TABLE "password_reset_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "invalidated_at" TIMESTAMPTZ(6),

    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "password_reset_tokens_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "password_reset_tokens_token_hash_key"
ON "password_reset_tokens"("token_hash");

CREATE INDEX "password_reset_tokens_user_id_used_at_invalidated_at_idx"
ON "password_reset_tokens"("user_id", "used_at", "invalidated_at");

-- New requests invalidate old unused tokens before inserting the replacement.
-- This deterministic index also prevents two unused tokens for one account if
-- a concurrent or out-of-band writer bypasses the application lock.
CREATE UNIQUE INDEX "password_reset_tokens_one_unused_per_user_uidx"
ON "password_reset_tokens"("user_id")
WHERE "used_at" IS NULL AND "invalidated_at" IS NULL;
