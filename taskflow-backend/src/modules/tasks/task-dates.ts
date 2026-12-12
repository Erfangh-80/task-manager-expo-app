const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Parses a DATE-only value without ever constructing a local timestamp.
 * The returned Date is UTC midnight, which is how Prisma represents a
 * PostgreSQL `date` value.
 */
export function dateOnlyToUtcDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

export function dateToDateOnly(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

export function isValidDateOnly(value: string): boolean {
  const match = DATE_ONLY_PATTERN.exec(value);

  if (!match) {
    return false;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export const DEFAULT_TIME_ZONE = "Asia/Tehran";

/**
 * Returns the current calendar date in the supplied IANA timezone as
 * `YYYY-MM-DD`. Due dates are dates, not instants, so no timezone shift is
 * applied to stored values; only "today" is computed in user-local time.
 */
export function todayInTimeZone(
  timeZone: string,
  now: Date = new Date(),
): string {
  const formatterFor = (zone: string) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });

  let formatter: Intl.DateTimeFormat;

  try {
    formatter = formatterFor(timeZone);
  } catch {
    formatter = formatterFor(DEFAULT_TIME_ZONE);
  }

  const parts = formatter.formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;

  if (!year || !month || !day) {
    return dateToDateOnly(now);
  }

  return `${year}-${month}-${day}`;
}
