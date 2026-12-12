-- Correct the Arabic Kaf mapping in app_canonicalize_text.
-- The initial migration mapped the third translate source (U+0643 Arabic Kaf)
-- to Persian Yeh. It must map to Persian Kaf (U+06A9) to match the approved
-- canonicalization contract and the TypeScript mirror.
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
            U&'\06CC\06CC\06A901234567890123456789'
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
