import { EditionStatus, Role } from "@/generated/prisma/enums";

import { getNow, toDateNumber, toEditionDate, toMadridDateTime } from "./advientea-time";

export interface AdvienteaDayState {
  isPart1Released: boolean;
  isPart2Released: boolean;
  isPart3Released: boolean;
  isPersonNameReleased: boolean;
  isReleased: boolean;
  isTeaReleased: boolean;
}

export type EditionInfo = {
  lastDayNumber: number;
  status: EditionStatus;
  year: number;
};

export const HOURS = {
  NAME: 20,
  PART1: 7,
  PART2: 13,
  PART3: 18,
  TEA: 20,
} as const;

/** A reveal hour as the calendar shows it: 7 is "07:00". */
export function toHourLabel(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

/** An hour as people read it in the app: always with its «h», e.g. "07:00 h". `toHourLabel` stays for `dateTime`. */
export function toHourText(hour: number): string {
  return `${toHourLabel(hour)} h`;
}

/** The Madrid hours at which something can be revealed: a day opens at 0, then every gate in `HOURS`. */
export const REVEAL_HOURS: ReadonlyArray<number> = [...new Set([0, ...Object.values(HOURS)])].toSorted((a, b) => a - b);

const HOUR_MS = 60 * 60 * 1000;

/**
 * Milliseconds from `now` to the next reveal hour in Madrid, strictly after `now`. Madrid is a whole number of hours
 * off UTC, so the instant's own seconds and milliseconds are Madrid's; no daylight-saving change falls in an edition.
 */
export function toMsUntilNextReveal(now: Date): number {
  const madrid = toMadridDateTime(now);
  const msIntoDay =
    (madrid.hour * 60 + madrid.minute) * 60 * 1000 + now.getUTCSeconds() * 1000 + now.getUTCMilliseconds();
  const nextHour = REVEAL_HOURS.find((hour) => hour * HOUR_MS > msIntoDay) ?? REVEAL_HOURS[0] + 24;
  return nextHour * HOUR_MS - msIntoDay;
}

function allFlags(value: boolean): AdvienteaDayState {
  return {
    isPart1Released: value,
    isPart2Released: value,
    isPart3Released: value,
    isPersonNameReleased: value,
    isReleased: value,
    isTeaReleased: value,
  };
}

function gatesAt(hour: number) {
  return {
    isPart1Released: hour >= HOURS.PART1,
    isPart2Released: hour >= HOURS.PART2,
    isPart3Released: hour >= HOURS.PART3,
    isTeaReleased: hour >= HOURS.TEA,
  };
}

/** The calendar alone: what day N of the edition has released at `now`, whoever is looking. */
export function getDaySchedule(dayNumber: number, edition: EditionInfo, now: Date): AdvienteaDayState {
  if (edition.status === EditionStatus.ARCHIVED) {
    return allFlags(true);
  }
  if (edition.status === EditionStatus.PREPARING) {
    return allFlags(false);
  }
  const madrid = toMadridDateTime(now);
  const today = toDateNumber(madrid);
  const day = toDateNumber(toEditionDate(edition.year, dayNumber));
  const lastDay = toDateNumber(toEditionDate(edition.year, edition.lastDayNumber));
  const isPersonNameReleased = today > lastDay || (today === lastDay && madrid.hour >= HOURS.NAME);

  if (today < day) {
    return { ...allFlags(false), isPersonNameReleased };
  }
  if (today > day) {
    return { ...allFlags(true), isPersonNameReleased };
  }
  return { isReleased: true, ...gatesAt(madrid.hour), isPersonNameReleased };
}

/** The calendar as a viewer sees it: anonymous visitors never get names, calendar managers may simulate. */
export function getAdvienteaDayState(
  dayNumber: number,
  edition: EditionInfo,
  userRole: Role | undefined,
  isSimulated = false,
  now = getNow(),
): AdvienteaDayState {
  let base = getDaySchedule(dayNumber, edition, now);
  if (
    isSimulated &&
    edition.status !== EditionStatus.ARCHIVED &&
    (userRole === Role.ADMIN || userRole === Role.EXECUTEAVE)
  ) {
    base = { ...base, isReleased: true, ...gatesAt(toMadridDateTime(now).hour) };
  }
  if (!userRole) {
    base = { ...base, isPersonNameReleased: false };
  }
  return base;
}

/**
 * Who may change a tea: admins always, managers any tea of an edition not archived, users only their own there
 * and only until their day is played (part 1 is out, at 07:00, when guessing opens), since the guesses are scored
 * against it.
 */
export function canEditTea(
  role: Role | undefined,
  tea: { editionStatus: EditionStatus; isDayPlayed: boolean; isOwn: boolean },
): boolean {
  if (role === Role.ADMIN) {
    return true;
  }
  const isOpen = tea.editionStatus !== EditionStatus.ARCHIVED;
  if (role === Role.EXECUTEAVE) {
    return isOpen;
  }
  if (role === Role.USER) {
    return isOpen && tea.isOwn && !tea.isDayPlayed;
  }
  return false;
}

export type LateStoryPart = 2 | 3;

/** The story parts the holder of a played day may still write: those not published yet, in order. */
export function toOpenStoryParts(
  schedule: Pick<AdvienteaDayState, "isPart2Released" | "isPart3Released">,
): Array<LateStoryPart> {
  const parts: Array<LateStoryPart> = [];
  if (!schedule.isPart2Released) {
    parts.push(2);
  }
  if (!schedule.isPart3Released) {
    parts.push(3);
  }
  return parts;
}
