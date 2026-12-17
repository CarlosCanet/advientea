import { type EditionInfo, getDaySchedule, HOURS, toHourText } from "./advientea-rules";
import { toDateNumber, toEditionDate, toMadridDateTime } from "./advientea-time";
import { MONTH_NAMES } from "./day-view";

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
  if (isMadridToday(year, dayNumber, now)) {
    return "hoy";
  }
  if (toDateNumber(date) === toDateNumber(toShiftedDate(today, -1))) {
    return "ayer";
  }
  return WEEKDAY_NAMES[new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay()];
}

/** The day card's ranking button: «de hoy» only on Madrid's today, «del día» on any other day. */
export function toDayRankingLinkText(year: number, dayNumber: number, now: Date): string {
  if (isMadridToday(year, dayNumber, now)) {
    return "Ranking de hoy";
  }
  return "Ranking del día";
}

function isMadridToday(year: number, dayNumber: number, now: Date): boolean {
  return toDateNumber(toEditionDate(year, dayNumber)) === toDateNumber(toMadridDateTime(now));
}

/** When the first daily ranking comes out, for the page that has none open yet; never a moment already past. */
export function toFirstDailyRankingText(
  edition: EditionInfo,
  existingDayNumbers: ReadonlyArray<number>,
  now: Date,
): string {
  const hour = toHourText(HOURS.TEA);
  if (getPendingDayNumber(toDailyRankingDays(edition, existingDayNumbers, now)) !== null) {
    return `El primero se desvela hoy a las ${hour}.`;
  }
  if (existingDayNumbers.includes(1) && !getDaySchedule(1, edition, now).isTeaReleased) {
    const firstDate = toEditionDate(edition.year, 1);
    if (toDateNumber(firstDate) === toDateNumber(toMadridDateTime(now))) {
      return `El primero se desvela hoy a las ${hour}.`;
    }
    return `El primero se desvela el ${firstDate.day} de ${MONTH_NAMES[firstDate.month - 1]} a las ${hour}.`;
  }
  return `Cada ranking se desvela a las ${hour} de su día.`;
}
