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

export function todayGregorianDateOnly(now: Date = new Date()): string {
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

  const date = new Date(Date.UTC(year, month - 1, day));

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

function toPersianDigits(value: string): string {
  return value.replace(/[0-9]/g, (digit) =>
    String.fromCharCode(0x06f0 + Number(digit)),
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
