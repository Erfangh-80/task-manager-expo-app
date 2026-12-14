import { useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { useI18n } from "../../../i18n/I18nProvider";
import { textDirectionStyle } from "../../../i18n/direction";
import { useTheme } from "../../../theme/ThemeProvider";
import {
  formatJalaliDate,
  gregorianToJalali,
  isValidGregorianDateOnly,
  parseJalaliDateInput,
} from "../jalali";

export interface CalendarDatePickerProps {
  label: string;
  value: string;
  onChange(value: string): void;
  testID: string;
  minDate?: string;
  maxDate?: string;
}

interface CalendarMonth {
  year: number;
  month: number;
}

const GREGORIAN_MONTHS: Record<"en" | "fa", string[]> = {
  en: [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ],
  fa: [
    "ژانویه", "فوریه", "مارس", "آوریل", "مه", "ژوئن",
    "ژوئیه", "اوت", "سپتامبر", "اکتبر", "نوامبر", "دسامبر",
  ],
};

const PERSIAN_WEEKDAYS = ["ش", "ی", "د", "س", "چ", "پ", "ج"];
const ENGLISH_WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function toDateOnly(date: Date): string {
  return `${String(date.getUTCFullYear()).padStart(4, "0")}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

function todayAsUtcDate(): Date {
  const now = new Date();
  const today = new Date(0);
  today.setUTCFullYear(now.getFullYear(), now.getMonth(), now.getDate());
  today.setUTCHours(0, 0, 0, 0);
  return today;
}

function utcDate(year: number, monthIndex: number, day: number): Date {
  const date = new Date(0);
  date.setUTCFullYear(year, monthIndex, day);
  date.setUTCHours(0, 0, 0, 0);
  return date;
}

function fromDateOnly(value: string): Date | null {
  if (!isValidGregorianDateOnly(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);
  return date;
}

function shiftMonth(month: CalendarMonth, amount: number): CalendarMonth {
  if (month.month + amount < 1) return { year: month.year - 1, month: 12 };
  if (month.month + amount > 12) return { year: month.year + 1, month: 1 };
  return { year: month.year, month: month.month + amount };
}

function isBefore(left: string, right: string): boolean {
  return Boolean(left && right && left < right);
}

function isAfter(left: string, right: string): boolean {
  return Boolean(left && right && left > right);
}

function addMonth(month: CalendarMonth): CalendarMonth {
  return shiftMonth(month, 1);
}

function gregorianMonthFor(value: string, fallback: Date): CalendarMonth {
  const parsed = fromDateOnly(value);
  const date = parsed ?? fallback;
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
}

function jalaliMonthFor(value: string, fallback: Date): CalendarMonth {
  const parsed = fromDateOnly(value);
  const date = parsed ?? fallback;
  const parts = gregorianToJalali(
    date.getUTCFullYear(),
    date.getUTCMonth() + 1,
    date.getUTCDate(),
  );
  return { year: parts.year, month: parts.month };
}

function jalaliMonthStart(month: CalendarMonth): string | null {
  return jalaliDateToGregorian(month.year, month.month, 1);
}

function jalaliDateToGregorian(year: number, month: number, day: number): string | null {
  return parseJalaliDateInput(
    `${String(year).padStart(4, "0")}/${pad(month)}/${pad(day)}`,
  );
}

function nextJalaliMonth(month: CalendarMonth): CalendarMonth {
  if (month.month === 12) return { year: month.year + 1, month: 1 };
  return { year: month.year, month: month.month + 1 };
}

function previousJalaliMonth(month: CalendarMonth): CalendarMonth {
  if (month.month === 1) return { year: month.year - 1, month: 12 };
  return { year: month.year, month: month.month - 1 };
}

function getMonthDates(month: CalendarMonth, locale: "fa" | "en"): string[] {
  if (locale === "en") {
    const first = utcDate(month.year, month.month - 1, 1);
    const startOffset = first.getUTCDay();
    const count = utcDate(month.year, month.month, 0).getUTCDate();
    return Array.from({ length: startOffset + count }, (_, index) => {
      if (index < startOffset) return "";
      const date = new Date(0);
      date.setUTCFullYear(month.year, month.month - 1, index - startOffset + 1);
      date.setUTCHours(0, 0, 0, 0);
      return toDateOnly(date);
    });
  }

  const monthStart = jalaliMonthStart(month);
  const nextStart = jalaliMonthStart(nextJalaliMonth(month));
  const firstDate = monthStart ? fromDateOnly(monthStart) : null;
  const nextDate = nextStart ? fromDateOnly(nextStart) : null;
  if (!firstDate || !nextDate) return [];

  const daysInMonth = (nextDate.getTime() - firstDate.getTime()) / 86_400_000;
  // Jalali week starts Saturday. Translate UTC Gregorian Sunday-based weekday.
  const offset = (firstDate.getUTCDay() + 1) % 7;
  return Array.from({ length: offset + daysInMonth }, (_, index) => {
    if (index < offset) return "";
    const date = new Date(firstDate.getTime() + (index - offset) * 86_400_000);
    return toDateOnly(date);
  });
}

function localDigits(value: string, locale: "fa" | "en"): string {
  if (locale === "en") return value;
  return value.replace(/[0-9]/g, (digit) => String.fromCharCode(0x06f0 + Number(digit)));
}

export function CalendarDatePicker({
  label,
  value,
  onChange,
  testID,
  minDate,
  maxDate,
}: CalendarDatePickerProps) {
  const { locale, isRtl, t } = useI18n();
  const { theme } = useTheme();
  const { colors } = theme;
  const parsedValue = fromDateOnly(value);
  const parsedMin = minDate && fromDateOnly(minDate) ? minDate : "";
  const parsedMax = maxDate && fromDateOnly(maxDate) ? maxDate : "";
  const [open, setOpen] = useState(false);
  const [viewMonth, setViewMonth] = useState<CalendarMonth>(() =>
    locale === "fa"
      ? jalaliMonthFor(value, todayAsUtcDate())
      : gregorianMonthFor(value, todayAsUtcDate()),
  );

  const dates = useMemo(() => getMonthDates(viewMonth, locale), [locale, viewMonth]);
  const weeks = useMemo(() => {
    const rows: string[][] = [];
    for (let index = 0; index < dates.length; index += 7) {
      rows.push(dates.slice(index, index + 7));
    }
    return rows;
  }, [dates]);

  const monthTitle = locale === "fa"
    ? `${["", "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"][viewMonth.month]} ${localDigits(String(viewMonth.year), locale)}`
    : `${GREGORIAN_MONTHS[locale][viewMonth.month - 1]} ${viewMonth.year}`;
  const weekdays = locale === "fa" ? PERSIAN_WEEKDAYS : ENGLISH_WEEKDAYS;

  const canGoPrevious = (() => {
    if (!parsedMin) return true;
    const previous = locale === "fa"
      ? previousJalaliMonth(viewMonth)
      : shiftMonth(viewMonth, -1);
    const start = locale === "fa"
      ? jalaliMonthStart(previous)
      : `${String(previous.year).padStart(4, "0")}-${pad(previous.month)}-01`;
    return !start || !isBefore(start, parsedMin);
  })();
  const canGoNext = (() => {
    if (!parsedMax) return true;
    const next = locale === "fa"
      ? nextJalaliMonth(viewMonth)
      : addMonth(viewMonth);
    const nextStart = locale === "fa"
      ? jalaliMonthStart(next)
      : `${String(next.year).padStart(4, "0")}-${pad(next.month)}-01`;
    return !nextStart || !isAfter(nextStart, parsedMax);
  })();

  const titleColors = {
    color: colors.foreground,
    backgroundColor: colors.surface,
  };
  const borderStyle = { borderColor: colors.border };

  return (
    <View testID={testID} style={styles.field}>
      <Text
        style={[
          styles.label,
          textDirectionStyle(isRtl),
          { color: colors.foreground },
        ]}
      >
        {label}
      </Text>
      {value && !parsedValue ? (
        <Text
          testID={`${testID}-invalid`}
          accessibilityRole="alert"
          style={[styles.invalidText, textDirectionStyle(isRtl), { color: colors.destructive }]}
        >
          {t("tasks.datePicker.invalid")}
        </Text>
      ) : null}
      <View style={[styles.triggerRow, isRtl && styles.rtlRow]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={t("tasks.datePicker.openHint")}
          testID={`${testID}-open`}
          onPress={() => {
            setViewMonth(
              locale === "fa"
                ? jalaliMonthFor(value, todayAsUtcDate())
                : gregorianMonthFor(value, todayAsUtcDate()),
            );
            setOpen(true);
          }}
          style={({ pressed }) => [
            styles.trigger,
            borderStyle,
            titleColors,
            pressed && styles.pressed,
          ]}
        >
          <Text
            testID={value ? `${testID}-value` : `${testID}-empty`}
            style={[styles.triggerText, textDirectionStyle(isRtl), { color: colors.foreground }]}
          >
            {parsedValue
              ? locale === "fa"
                ? formatJalaliDate(value, locale)
                : new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(parsedValue)
              : t("tasks.datePicker.noDate")}
          </Text>
          <Text style={{ color: colors.foregroundMuted }} aria-hidden>
            ▦
          </Text>
        </Pressable>
        {value ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("tasks.datePicker.clear")}
            testID={`${testID}-clear-value`}
            onPress={() => onChange("")}
            style={styles.inlineClear}
          >
            <Text style={{ color: colors.primary }}>{t("tasks.datePicker.clear")}</Text>
          </Pressable>
        ) : null}
      </View>

      <Modal
        visible={open}
        animationType="fade"
        transparent
        onRequestClose={() => setOpen(false)}
        testID={`${testID}-modal`}
      >
        <View style={styles.modalBackdrop}>
          <View
            testID={`${testID}-calendar`}
            style={[
              styles.dialog,
              borderStyle,
              { backgroundColor: colors.background },
              isRtl && styles.rtlDirection,
            ]}
          >
            <View style={[styles.dialogHeader, isRtl && styles.rtlRow]}>
              <Text style={[styles.dialogTitle, textDirectionStyle(isRtl), { color: colors.foreground }]}>
                {label}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("tasks.datePicker.close")}
                testID={`${testID}-close`}
                onPress={() => setOpen(false)}
                hitSlop={8}
              >
                <Text style={[styles.closeText, { color: colors.foregroundMuted }]}>×</Text>
              </Pressable>
            </View>

            <View style={[styles.monthHeader, isRtl && styles.rtlRow]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("tasks.datePicker.previousMonth")}
                accessibilityState={{ disabled: !canGoPrevious }}
                disabled={!canGoPrevious}
                testID={`${testID}-previous-month`}
                onPress={() => setViewMonth((month) =>
                  locale === "fa" ? previousJalaliMonth(month) : shiftMonth(month, -1),
                )}
                style={[styles.monthButton, borderStyle, { opacity: canGoPrevious ? 1 : 0.35 }]}
              >
                <Text style={[styles.monthButtonText, { color: colors.foreground }]}>{isRtl ? "›" : "‹"}</Text>
              </Pressable>
              <Text
                testID={`${testID}-month-title`}
                accessibilityRole="header"
                style={[styles.monthTitle, textDirectionStyle(isRtl), { color: colors.foreground }]}
              >
                {monthTitle}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("tasks.datePicker.nextMonth")}
                accessibilityState={{ disabled: !canGoNext }}
                disabled={!canGoNext}
                testID={`${testID}-next-month`}
                onPress={() => setViewMonth((month) =>
                  locale === "fa" ? nextJalaliMonth(month) : shiftMonth(month, 1),
                )}
                style={[styles.monthButton, borderStyle, { opacity: canGoNext ? 1 : 0.35 }]}
              >
                <Text style={[styles.monthButtonText, { color: colors.foreground }]}>{isRtl ? "‹" : "›"}</Text>
              </Pressable>
            </View>

            <View style={[styles.weekRow, isRtl && styles.rtlRow]}>
              {weekdays.map((weekday, index) => (
                <Text
                  key={`${weekday}-${index}`}
                  testID={`${testID}-weekday-${index}`}
                  style={[styles.weekday, { color: colors.foregroundMuted }]}
                >
                  {weekday}
                </Text>
              ))}
            </View>

            <ScrollView contentContainerStyle={styles.calendarBody}>
              {weeks.length === 0 ? (
                <Text
                  testID={`${testID}-empty-state`}
                  style={[styles.emptyState, textDirectionStyle(isRtl), { color: colors.foregroundMuted }]}
                >
                  {t("tasks.datePicker.chooseMonth")}
                </Text>
              ) : weeks.map((week, weekIndex) => (
                <View key={`week-${weekIndex}`} style={[styles.weekRow, isRtl && styles.rtlRow]}>
                  {Array.from({ length: 7 }, (_, dayIndex) => {
                    const date = week[dayIndex] ?? "";
                    if (!date) return <View key={`blank-${weekIndex}-${dayIndex}`} style={styles.dayCell} />;

                    const dateObject = fromDateOnly(date);
                    if (!dateObject) return <View key={date} style={styles.dayCell} />;
                    const disabled = isBefore(date, parsedMin) || isAfter(date, parsedMax);
                    const selected = date === value;
                    const dayLabel = locale === "fa"
                      ? localDigits(
                          String(
                            gregorianToJalali(
                              dateObject.getUTCFullYear(),
                              dateObject.getUTCMonth() + 1,
                              dateObject.getUTCDate(),
                            ).day,
                          ),
                          locale,
                        )
                      : String(dateObject.getUTCDate());
                    const accessibleDateLabel = locale === "fa"
                      ? formatJalaliDate(date, locale)
                      : new Intl.DateTimeFormat("en", {
                          dateStyle: "full",
                          timeZone: "UTC",
                        }).format(dateObject);

                    return (
                      <Pressable
                        key={date}
                        accessibilityRole="button"
                        accessibilityLabel={accessibleDateLabel}
                        accessibilityState={{ selected, disabled }}
                        disabled={disabled}
                        testID={`${testID}-day-${date}`}
                        onPress={() => {
                          onChange(date);
                          setOpen(false);
                        }}
                        style={({ pressed }) => [
                          styles.dayCell,
                          styles.dayButton,
                          selected && { backgroundColor: colors.primary },
                          pressed && !disabled && styles.pressed,
                          disabled && styles.disabledDay,
                        ]}
                      >
                        <Text
                          style={[
                            styles.dayText,
                            { color: selected ? colors.onPrimary : disabled ? colors.disabledForeground : colors.foreground },
                          ]}
                        >
                          {dayLabel}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </ScrollView>

            <View style={[styles.footer, isRtl && styles.rtlRow]}>
              <Pressable
                accessibilityRole="button"
                testID={`${testID}-clear`}
                onPress={() => {
                  onChange("");
                  setOpen(false);
                }}
                style={[styles.footerButton, borderStyle]}
              >
                <Text style={{ color: colors.foreground }}>{t("tasks.datePicker.clear")}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                testID={`${testID}-done`}
                onPress={() => setOpen(false)}
                style={[styles.footerButton, { backgroundColor: colors.primary }]}
              >
                <Text style={{ color: colors.onPrimary }}>{t("tasks.datePicker.done")}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  label: { fontSize: 14, fontWeight: "600" },
  triggerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  rtlRow: { flexDirection: "row-reverse" },
  trigger: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  triggerText: { flex: 1, fontSize: 15 },
  inlineClear: { padding: 8 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.48)",
    justifyContent: "center",
    alignItems: "center",
    padding: 18,
  },
  dialog: {
    width: "100%",
    maxWidth: 420,
    maxHeight: "92%",
    borderWidth: 1,
    borderRadius: 20,
    padding: 18,
    gap: 16,
  },
  rtlDirection: { direction: "rtl" },
  dialogHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  dialogTitle: { fontSize: 18, fontWeight: "700", flex: 1 },
  closeText: { fontSize: 28, lineHeight: 30, paddingHorizontal: 6 },
  monthHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  monthButton: { width: 42, height: 42, borderWidth: 1, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  monthButtonText: { fontSize: 24, lineHeight: 28 },
  monthTitle: { fontSize: 17, fontWeight: "700", flex: 1 },
  weekRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-around" },
  weekday: { width: "14.2857%", textAlign: "center", fontSize: 13, fontWeight: "700", paddingVertical: 6 },
  calendarBody: { gap: 3 },
  dayCell: { width: "14.2857%", minHeight: 42, alignItems: "center", justifyContent: "center" },
  dayButton: { borderRadius: 12 },
  dayText: { fontSize: 15, fontWeight: "600" },
  invalidText: { fontSize: 13 },
  disabledDay: { opacity: 0.35 },
  emptyState: { textAlign: "center", padding: 28 },
  footer: { flexDirection: "row", justifyContent: "space-between", gap: 10, paddingTop: 4 },
  footerButton: { minHeight: 42, minWidth: 104, borderWidth: 1, borderRadius: 12, justifyContent: "center", alignItems: "center", paddingHorizontal: 14 },
  pressed: { opacity: 0.75 },
});
