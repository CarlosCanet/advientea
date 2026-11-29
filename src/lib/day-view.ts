import { EditionStatus } from "@/generated/prisma/enums";

import { type AdvienteaDayState, type EditionInfo, HOURS, toHourLabel } from "./advientea-rules";
import { toDateNumber, toEditionDate, toMadridDateTime } from "./advientea-time";

export interface RevealStep {
  hour: number;
  isNext: boolean;
  isReleased: boolean;
  label: string;
  title: string;
}

export type GuessCardState = "assignee" | "authorOnly" | "closed" | "noTea" | "open" | "signedOut";

export interface GuessCardInput {
  canGuessPerson: boolean;
  canGuessTea: boolean;
  hasTea: boolean;
  isAssignee: boolean;
  isSignedIn: boolean;
}

const MONTH_NAMES = [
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

/** The four moments of a day, in order; the first one not released yet is the next. */
export function getRevealSteps(state: AdvienteaDayState): RevealStep[] {
  const steps = [
    { hour: HOURS.PART1, isReleased: state.isPart1Released, title: "Parte 1" },
    { hour: HOURS.PART2, isReleased: state.isPart2Released, title: "Parte 2" },
    { hour: HOURS.PART3, isReleased: state.isPart3Released, title: "Parte 3" },
    { hour: HOURS.TEA, isReleased: state.isTeaReleased, title: "El té" },
  ];
  const nextIndex = steps.findIndex((step) => !step.isReleased);
  return steps.map((step, index) => ({ ...step, isNext: index === nextIndex, label: toHourLabel(step.hour) }));
}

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

/** When day N opens, in Spanish: "Se abre el 1 de diciembre". A day opens at midnight, so no hour. */
export function toDayOpeningLabel(year: number, dayNumber: number): string {
  const date = toEditionDate(year, dayNumber);
  return `Se abre el ${date.day} de ${MONTH_NAMES[date.month - 1]}`;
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
  return `Se desvela el ${date.day} de ${MONTH_NAMES[date.month - 1]} a las ${toHourLabel(HOURS.NAME)}`;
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
