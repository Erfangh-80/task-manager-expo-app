-- Canonical text normalization shared by category identity and search.
-- The function mirrors the TypeScript canonicalizer in
-- src/modules/categories/canonicalize.ts; keep the golden fixtures in sync.
CREATE OR REPLACE FUNCTION app_canonicalize_text(input text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT lower(
    btrim(
      regexp_replace(
        regexp_replace(
          translate(
            normalize(coalesce(input, ''), NFKC),
            U&'\064A\0649\0643\06F0\06F1\06F2\06F3\06F4\06F5\06F6\06F7\06F8\06F9\0660\0661\0662\0663\0664\0665\0666\0667\0668\0669',
            U&'\06CC\06CC\06CC01234567890123456789'
          ),
          U&'[\064B-\065F\0670\0640\200C\200D]',
          '',
          'g'
        ),
        '\s+',
        ' ',
        'g'
      )
    )
  );
$$;

-- The uniqueness contract relies on this function being immutable. Fail the
-- migration loudly instead of silently creating a non-deterministic key.
DO $$
BEGIN
  IF (
    SELECT provolatile
    FROM pg_proc
    WHERE proname = 'app_canonicalize_text'
      AND pronamespace = 'public'::regnamespace
  ) <> 'i' THEN
    RAISE EXCEPTION 'app_canonicalize_text must be IMMUTABLE';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION app_categories_set_name_key()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.name_key := app_canonicalize_text(NEW.name);
  RETURN NEW;
END;
$$;

CREATE TRIGGER categories_set_name_key
BEFORE INSERT OR UPDATE OF name ON categories
FOR EACH ROW
EXECUTE FUNCTION app_categories_set_name_key();

ALTER TABLE categories
  ADD CONSTRAINT categories_name_key_not_empty CHECK (name_key <> '');

ALTER TABLE categories
  ADD CONSTRAINT categories_color_hex
  CHECK (color IS NULL OR color ~ '^#[0-9A-F]{6}$');
