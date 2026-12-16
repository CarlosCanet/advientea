import { EditionStatus } from "@/generated/prisma/enums";

import { type EditionInfo, HOURS, toHourText } from "./advientea-rules";
import { toDateNumber, toEditionDate, toMadridDateTime } from "./advientea-time";

export type GuessCardState = "assignee" | "authorOnly" | "closed" | "noTea" | "open" | "signedOut";

export interface PlayedGuessSchedule {
  isPart1Released: boolean;
  isPersonNameReleased: boolean;
  isTeaReleased: boolean;
}

export interface GuessCardInput {
  canGuessPerson: boolean;
  canGuessTea: boolean;
  hasTea: boolean;
  isAssignee: boolean;
  isSignedIn: boolean;
}

export const MONTH_NAMES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

const WEEKDAY_NAMES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** What the guess card shows; the first rule that matches wins. */
export function getGuessCardState(input: GuessCardInput): GuessCardState {
  if (!input.isSignedIn) {
    return "signedOut";
  }
  if (!input.hasTea) {
    return "noTea";
  }
  if (input.isAssignee) {
    return "assignee";
  }
  if (input.canGuessTea) {
    return "open";
  }
  if (input.canGuessPerson) {
    return "authorOnly";
  }
  return "closed";
}

/**
 * What the others can still guess of a played tea, told to its owner from the reveal state of their day; the first
 * rule that matches wins. A tea with no day is given every flag set.
 */
export function toPlayedGuessText(schedule: PlayedGuessSchedule): string {
  if (!schedule.isPart1Released) {
    return `A partir de las ${toHourText(HOURS.PART1)} los demás adivinarán tu té y su ProponenTé.`;
  }
  if (!schedule.isTeaReleased) {
    return "Hoy los demás adivinan tu té y su ProponenTé.";
  }
  if (!schedule.isPersonNameReleased) {
    return "Tu té ya se ha desvelado; los demás aún pueden adivinar su ProponenTé.";
  }
  return "Los demás ya adivinaron tu té y su ProponenTé.";
}

/** When day N opens, in Spanish: "Se abre el 1 de diciembre". A day opens at midnight, so no hour. */
export function toDayOpeningLabel(year: number, dayNumber: number): string {
  const date = toEditionDate(year, dayNumber);
  return `Se abre el ${date.day} de ${MONTH_NAMES[date.month - 1]}`;
}

/** Day N of the edition as a full date, year included: «3 de diciembre de 2026», «7 de enero de 2027». */
export function toFullDateLabel(year: number, dayNumber: number): string {
  const date = toEditionDate(year, dayNumber);
  return `${date.day} de ${MONTH_NAMES[date.month - 1]} de ${date.year}`;
}

/** The date of day N as read under its title: "lunes, 7 de diciembre". The weekday comes from the UTC date, so no time zone moves it. */
export function toDayDateLabel(year: number, dayNumber: number): string {
  const date = toEditionDate(year, dayNumber);
  const weekday = new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
  return `${WEEKDAY_NAMES[weekday]}, ${date.day} de ${MONTH_NAMES[date.month - 1]}`;
}

/** When the bringers' names come out: the edition's last day at 20:00, "Se desvela el 24 de diciembre a las 20:00". */
export function toNameRevealLabel(year: number, lastDayNumber: number): string {
  const date = toEditionDate(year, lastDayNumber);
  return `Se desvela el ${date.day} de ${MONTH_NAMES[date.month - 1]} a las ${toHourText(HOURS.NAME)}`;
}

/** The day of an active edition whose date is today in Madrid, or null when no day falls today. */
export function getTodayDayNumber(edition: EditionInfo, now: Date): null | number {
  if (edition.status !== EditionStatus.ACTIVE) {
    return null;
  }
  const today = toDateNumber(toMadridDateTime(now));
  for (let dayNumber = 1; dayNumber <= edition.lastDayNumber; dayNumber++) {
    if (toDateNumber(toEditionDate(edition.year, dayNumber)) === today) {
      return dayNumber;
    }
  }
  return null;
}
