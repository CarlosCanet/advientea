import { type EditionInfo, getDaySchedule, HOURS, toHourText } from "./advientea-rules";
import { toDateNumber, toEditionDate, toMadridDateTime } from "./advientea-time";

export type DailyRankingDayStatus = "open" | "pending" | "upcoming";

export interface DailyRankingDay {
  dayNumber: number;
  status: DailyRankingDayStatus;
}

/** Indexed by `getUTCDay()`, which starts the week on Sunday. */
const WEEKDAY_NAMES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

type CalendarDate = { day: number; month: number; year: number };

/** UTC in and out because it is a date, not an instant: no time zone can move it to the next or previous day. */
function toShiftedDate(date: CalendarDate, days: number): CalendarDate {
  const shifted = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return { day: shifted.getUTCDate(), month: shifted.getUTCMonth() + 1, year: shifted.getUTCFullYear() };
}

/** Every day of the edition and whether its daily ranking is out, due today at the tea reveal, or still to come. */
export function toDailyRankingDays(
  edition: EditionInfo,
  existingDayNumbers: ReadonlyArray<number>,
  now: Date,
): Array<DailyRankingDay> {
  const existing = new Set(existingDayNumbers);
  const days: Array<DailyRankingDay> = [];
  for (let dayNumber = 1; dayNumber <= edition.lastDayNumber; dayNumber++) {
    days.push({ dayNumber, status: toDailyRankingDayStatus(dayNumber, edition, existing.has(dayNumber), now) });
  }
  return days;
}

function toDailyRankingDayStatus(
  dayNumber: number,
  edition: EditionInfo,
  hasRow: boolean,
  now: Date,
): DailyRankingDayStatus {
  if (!hasRow) {
    return "upcoming";
  }
  const schedule = getDaySchedule(dayNumber, edition, now);
  if (schedule.isTeaReleased) {
    return "open";
  }
  if (schedule.isReleased) {
    return "pending";
  }
  return "upcoming";
}

export function getLatestOpenDayNumber(days: ReadonlyArray<DailyRankingDay>): null | number {
  return days.reduce<null | number>(
    (latest, day) => (day.status === "open" && (latest === null || day.dayNumber > latest) ? day.dayNumber : latest),
    null,
  );
}

export function getPendingDayNumber(days: ReadonlyArray<DailyRankingDay>): null | number {
  return days.find((day) => day.status === "pending")?.dayNumber ?? null;
}

/** How a day reads next to its number, from Madrid's today: «hoy», «ayer» or its weekday. */
export function toRelativeDayLabel(year: number, dayNumber: number, now: Date): string {
  const today = toMadridDateTime(now);
  const date = toEditionDate(year, dayNumber);
  if (toDateNumber(date) === toDateNumber(today)) {
    return "hoy";
  }
  if (toDateNumber(date) === toDateNumber(toShiftedDate(today, -1))) {
    return "ayer";
  }
  return WEEKDAY_NAMES[new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay()];
}

/** When the first daily ranking comes out, for the page that has none to show yet. */
export function toFirstDailyRankingText(year: number, now: Date): string {
  const isFirstDay = toDateNumber(toMadridDateTime(now)) === toDateNumber(toEditionDate(year, 1));
  const when = isFirstDay ? "hoy" : "el 1 de diciembre";
  return `El primero se desvela ${when} a las ${toHourText(HOURS.TEA)}.`;
}
