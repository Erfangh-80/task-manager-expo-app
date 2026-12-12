import { en, type MessageKey, type Messages } from "./messages/en";
import { fa } from "./messages/fa";

export type Locale = "fa" | "en";

export const dictionaries: Record<Locale, Messages> = { fa, en };

export function translate(
  locale: Locale,
  key: MessageKey,
  params?: Record<string, string | number>,
): string {
  const template = dictionaries[locale][key] ?? key;

  if (!params) {
    return template;
  }

  return Object.entries(params).reduce(
    (result, [name, value]) => result.replaceAll(`{${name}}`, String(value)),
    template,
  );
}

export { en, fa };
export type { MessageKey, Messages };
