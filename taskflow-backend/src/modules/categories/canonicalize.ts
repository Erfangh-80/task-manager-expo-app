/**
 * Application-side mirror of the PostgreSQL `app_canonicalize_text` function.
 *
 * The database function remains the authority for `categories.name_key`. This
 * mirror is used for advisory validation, duplicate pre-checks, and search
 * query canonicalization. Golden fixtures in the tests keep both sides in sync.
 */
export function canonicalizeText(input: string): string {
  return input
    .normalize("NFKC")
    .replace(/[\u064A\u0649]/g, "\u06CC")
    .replace(/\u0643/g, "\u06A9")
    .replace(/[\u06F0-\u06F9]/g, (digit) =>
      String(digit.charCodeAt(0) - 0x06f0),
    )
    .replace(/[\u0660-\u0669]/g, (digit) =>
      String(digit.charCodeAt(0) - 0x0660),
    )
    .replace(/[\u064B-\u065F\u0670\u0640\u200C\u200D]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}
