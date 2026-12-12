-- The rotation procedure sets replaced_by_token_id before inserting the
-- replacement row. Deferring this self-FK lets the update and insert occur in
-- the approved order inside one transaction while still validating at commit.
ALTER TABLE "refresh_tokens"
  DROP CONSTRAINT "refresh_tokens_replaced_by_token_id_fkey";

ALTER TABLE "refresh_tokens"
  ADD CONSTRAINT "refresh_tokens_replaced_by_token_id_fkey"
  FOREIGN KEY ("replaced_by_token_id")
  REFERENCES "refresh_tokens"("id")
  ON DELETE SET NULL
  ON UPDATE CASCADE
  DEFERRABLE INITIALLY DEFERRED;
