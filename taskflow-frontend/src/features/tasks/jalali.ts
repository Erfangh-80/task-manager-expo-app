const JALALI_MONTHS = {
  fa: [
    "فروردین",
    "اردیبهشت",
    "خرداد",
    "تیر",
    "مرداد",
    "شهریور",
    "مهر",
    "آبان",
    "آذر",
    "دی",
    "بهمن",
    "اسفند",
  ],
  en: [
    "Farvardin",
    "Ordibehesht",
    "Khordad",
    "Tir",
    "Mordad",
    "Shahrivar",
    "Mehr",
    "Aban",
    "Azar",
    "Dey",
    "Bahman",
    "Esfand",
  ],
} as const;

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface JalaliDate {
  year: number;
  month: number;
  day: number;
}

function div(left: number, right: number): number {
  return Math.trunc(left / right);
}

function utcDate(year: number, monthIndex: number, day: number): Date {
  const date = new Date(0);
  date.setUTCFullYear(year, monthIndex, day);
  date.setUTCHours(0, 0, 0, 0);
  return date;
}

export function todayGregorianDateOnly(
  now: Date = new Date(),
  timeZone?: string,
): string {
  if (timeZone) {
    try {
      const parts = new Intl.DateTimeFormat("en-CA", {
        calendar: "gregory",
        numberingSystem: "latn",
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(now);
      const year = parts.find((part) => part.type === "year")?.value;
      const month = parts.find((part) => part.type === "month")?.value;
      const day = parts.find((part) => part.type === "day")?.value;

      return year && month && day ? `${year}-${month}-${day}` : "";
    } catch {
      // An invalid or missing configured timezone must not be replaced with
      // the device timezone; an incorrect overdue label is worse than none.
      return "";
    }
  }

  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

export function isValidGregorianDateOnly(value: string): boolean {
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

  const date = utcDate(year, month - 1, day);

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Gregorian to Jalali conversion using the standard 33-year cycle algorithm.
 * Display-only: storage and the API always remain Gregorian.
 */
export function gregorianToJalali(
  gregorianYear: number,
  gregorianMonth: number,
  gregorianDay: number,
): JalaliDate {
  const monthDays = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];

  let jalaliYear = gregorianYear <= 1600 ? 0 : 979;
  let year = gregorianYear <= 1600 ? gregorianYear - 621 : gregorianYear - 1600;
  const leapYear = gregorianMonth > 2 ? year + 1 : year;

  let days =
    365 * year +
    div(leapYear + 3, 4) -
    div(leapYear + 99, 100) +
    div(leapYear + 399, 400) -
    80 +
    gregorianDay +
    monthDays[gregorianMonth - 1];

  jalaliYear += 33 * div(days, 12053);
  days %= 12053;

  jalaliYear += 4 * div(days, 1461);
  days %= 1461;

  if (days > 365) {
    jalaliYear += div(days - 1, 365);
    days = (days - 1) % 365;
  }

  const month =
    days < 186 ? 1 + div(days, 31) : 7 + div(days - 186, 30);
  const day = 1 + (days < 186 ? days % 31 : (days - 186) % 30);

  return { year: jalaliYear, month, day };
}

function jalaliYearStartUtc(jalaliYear: number): number | null {
  const gregorianYear = jalaliYear + 621;

  for (let day = 19; day <= 22; day += 1) {
    const candidate = utcDate(gregorianYear, 2, day).getTime();
    const converted = gregorianToJalali(gregorianYear, 3, day);

    if (
      converted.year === jalaliYear &&
      converted.month === 1 &&
      converted.day === 1
    ) {
      return candidate;
    }
  }

  return null;
}

function jalaliToGregorianDateOnly(
  year: number,
  month: number,
  day: number,
): string | null {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    year < 1 ||
    month < 1 ||
    month > 12 ||
    day < 1
  ) {
    return null;
  }

  const yearStart = jalaliYearStartUtc(year);
  const nextYearStart = jalaliYearStartUtc(year + 1);

  if (yearStart === null || nextYearStart === null) {
    return null;
  }

  const yearLength = (nextYearStart - yearStart) / 86_400_000;
  const monthLength = month <= 6 ? 31 : month <= 11 ? 30 : yearLength - 336;

  if (day > monthLength) {
    return null;
  }

  const daysBeforeMonth =
    month <= 6 ? (month - 1) * 31 : 186 + (month - 7) * 30;
  const result = new Date(yearStart + (daysBeforeMonth + day - 1) * 86_400_000);
  const gregorianYear = result.getUTCFullYear();
  const gregorianMonth = String(result.getUTCMonth() + 1).padStart(2, "0");
  const gregorianDay = String(result.getUTCDate()).padStart(2, "0");
  const roundTrip = gregorianToJalali(
    gregorianYear,
    result.getUTCMonth() + 1,
    result.getUTCDate(),
  );

  if (
    roundTrip.year !== year ||
    roundTrip.month !== month ||
    roundTrip.day !== day
  ) {
    return null;
  }

  return `${gregorianYear}-${gregorianMonth}-${gregorianDay}`;
}

function toPersianDigits(value: string): string {
  return value.replace(/[0-9]/g, (digit) =>
    String.fromCharCode(0x06f0 + Number(digit)),
  );
}

function toAsciiDigits(value: string): string {
  return value.replace(/[\u06F0-\u06F9\u0660-\u0669]/g, (digit) => {
    const codePoint = digit.charCodeAt(0);
    const zero = codePoint >= 0x06f0 ? 0x06f0 : 0x0660;
    return String(codePoint - zero);
  });
}

export function formatJalaliInput(
  value: string,
  locale: "fa" | "en",
): string {
  if (!isValidGregorianDateOnly(value)) {
    return "";
  }

  const [year, month, day] = value.split("-").map(Number);
  const jalali = gregorianToJalali(year, month, day);
  const formatted = [
    String(jalali.year).padStart(4, "0"),
    String(jalali.month).padStart(2, "0"),
    String(jalali.day).padStart(2, "0"),
  ].join("/");

  return locale === "fa" ? toPersianDigits(formatted) : formatted;
}

export function parseJalaliDateInput(value: string): string | null {
  const normalized = toAsciiDigits(value.trim());
  const match = /^(\d{4})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{1,2})$/.exec(
    normalized,
  );

  if (!match) {
    return null;
  }

  return jalaliToGregorianDateOnly(
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
  );
}

export function formatJalaliDate(
  value: string,
  locale: "fa" | "en",
): string {
  if (!isValidGregorianDateOnly(value)) {
    return "";
  }

  const [year, month, day] = value.split("-").map(Number);
  const jalali = gregorianToJalali(year, month, day);
  const monthName = JALALI_MONTHS[locale][jalali.month - 1];
  const dayText = String(jalali.day);
  const yearText = String(jalali.year);

  if (locale === "fa") {
    return `${toPersianDigits(dayText)} ${monthName} ${toPersianDigits(yearText)}`;
  }

  return `${dayText} ${monthName} ${yearText}`;
}

/**
 * Formats an ISO instant (for example `deletedAt`) by first reading its local
 * calendar date, then converting that date to Jalali for display.
 */
export function formatJalaliInstant(
  iso: string,
  locale: "fa" | "en",
): string {
  const date = new Date(iso);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const jalali = gregorianToJalali(
    date.getFullYear(),
    date.getMonth() + 1,
    date.getDate(),
  );
  const monthName = JALALI_MONTHS[locale][jalali.month - 1];
  const dayText = String(jalali.day);
  const yearText = String(jalali.year);

  if (locale === "fa") {
    return `${toPersianDigits(dayText)} ${monthName} ${toPersianDigits(yearText)}`;
  }

  return `${dayText} ${monthName} ${yearText}`;
}
