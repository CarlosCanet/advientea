import { describe, expect, it } from "vitest";

import { EditionStatus } from "@/generated/prisma/enums";
import { type EditionInfo } from "@/lib/advientea-rules";
import {
  getLatestOpenDayNumber,
  getPendingDayNumber,
  toDailyRankingDays,
  toFirstDailyRankingText,
  toRelativeDayLabel,
} from "@/lib/ranking-days";

/** The shapes as specified, kept here so the test does not lean on the module's own types. */
type Status = "open" | "pending" | "upcoming";
interface Day {
  dayNumber: number;
  status: Status;
}

const YEAR = 2026;
const LAST_DAY = 26;
const ALL_ROWS = Array.from({ length: LAST_DAY }, (_, index) => index + 1);

function edition(status: EditionStatus, lastDayNumber = LAST_DAY, year = YEAR): EditionInfo {
  return { lastDayNumber, status, year };
}

const active = edition(EditionStatus.ACTIVE);

/** Days 1..LAST_DAY with the status each range gives, e.g. statuses([1, 15, "open"], [16, 16, "pending"]). */
function statuses(...ranges: Array<[number, number, Status]>): Array<Day> {
  return ALL_ROWS.map((dayNumber) => {
    const range = ranges.find(([from, to]) => dayNumber >= from && dayNumber <= to);
    if (!range) {
      throw new Error(`No status given for day ${dayNumber}`);
    }
    return { dayNumber, status: range[2] };
  });
}

function day(dayNumber: number, status: Status): Day {
  return { dayNumber, status };
}

describe("toDailyRankingDays", () => {
  it("opens the days before today and leaves today pending before 20:00 Madrid", () => {
    const days = toDailyRankingDays(active, ALL_ROWS, new Date("2026-12-16T14:00:00Z"));

    expect(days).toEqual(statuses([1, 15, "open"], [16, 16, "pending"], [17, 26, "upcoming"]));
    expect(getLatestOpenDayNumber(days)).toBe(15);
    expect(getPendingDayNumber(days)).toBe(16);
  });

  it("opens today's ranking at 20:00 Madrid exactly", () => {
    const days = toDailyRankingDays(active, ALL_ROWS, new Date("2026-12-16T19:00:00Z"));

    expect(days).toEqual(statuses([1, 16, "open"], [17, 26, "upcoming"]));
    expect(getLatestOpenDayNumber(days)).toBe(16);
    expect(getPendingDayNumber(days)).toBeNull();
  });

  it("keeps today pending one second before 20:00 Madrid", () => {
    const days = toDailyRankingDays(active, ALL_ROWS, new Date("2026-12-16T18:59:59Z"));

    expect(days).toEqual(statuses([1, 15, "open"], [16, 16, "pending"], [17, 26, "upcoming"]));
  });

  it("leaves every day upcoming before the edition starts", () => {
    const days = toDailyRankingDays(active, ALL_ROWS, new Date("2026-11-30T12:00:00Z"));

    expect(days).toEqual(statuses([1, 26, "upcoming"]));
    expect(getLatestOpenDayNumber(days)).toBeNull();
    expect(getPendingDayNumber(days)).toBeNull();
  });

  it("leaves day 1 pending on its morning and the rest upcoming", () => {
    const days = toDailyRankingDays(active, ALL_ROWS, new Date("2026-12-01T09:00:00Z"));

    expect(days).toEqual(statuses([1, 1, "pending"], [2, 26, "upcoming"]));
    expect(getLatestOpenDayNumber(days)).toBeNull();
    expect(getPendingDayNumber(days)).toBe(1);
  });

  it("opens every day after the last one", () => {
    const days = toDailyRankingDays(active, ALL_ROWS, new Date("2026-12-27T12:00:00Z"));

    expect(days).toEqual(statuses([1, 26, "open"]));
    expect(getLatestOpenDayNumber(days)).toBe(26);
    expect(getPendingDayNumber(days)).toBeNull();
  });

  it("leaves a day without a row upcoming and changes nothing else", () => {
    const rows = ALL_ROWS.filter((dayNumber) => dayNumber !== 5);

    const days = toDailyRankingDays(active, rows, new Date("2026-12-16T14:00:00Z"));

    expect(days).toEqual(
      statuses([1, 4, "open"], [5, 5, "upcoming"], [6, 15, "open"], [16, 16, "pending"], [17, 26, "upcoming"]),
    );
    expect(getLatestOpenDayNumber(days)).toBe(15);
    expect(getPendingDayNumber(days)).toBe(16);
  });

  it("leaves today upcoming when it has no row", () => {
    const rows = ALL_ROWS.filter((dayNumber) => dayNumber !== 16);

    const days = toDailyRankingDays(active, rows, new Date("2026-12-16T14:00:00Z"));

    expect(days).toEqual(statuses([1, 15, "open"], [16, 26, "upcoming"]));
    expect(getPendingDayNumber(days)).toBeNull();
  });

  it("accepts the rows in any order and ignores day numbers outside the edition", () => {
    const rows = [0, 27, 40, -3, ...ALL_ROWS.toReversed()];

    const days = toDailyRankingDays(active, rows, new Date("2026-12-16T14:00:00Z"));

    expect(days).toEqual(statuses([1, 15, "open"], [16, 16, "pending"], [17, 26, "upcoming"]));
  });

  it("lists one entry per day up to the last one even with no rows at all", () => {
    const days = toDailyRankingDays(active, [], new Date("2026-12-27T12:00:00Z"));

    expect(days).toEqual(statuses([1, 26, "upcoming"]));
  });

  it("follows the edition's own last day", () => {
    const days = toDailyRankingDays(edition(EditionStatus.ACTIVE, 3), [1, 2, 3], new Date("2026-12-02T12:00:00Z"));

    expect(days).toEqual([day(1, "open"), day(2, "pending"), day(3, "upcoming")]);
  });

  it.each([0, -1])("returns no days when the last day number is %i", (lastDayNumber) => {
    const days = toDailyRankingDays(
      edition(EditionStatus.ACTIVE, lastDayNumber),
      [1, 2],
      new Date("2026-12-16T14:00:00Z"),
    );

    expect(days).toEqual([]);
  });

  it("opens every day with a row of an archived edition, whatever the date", () => {
    const rows = ALL_ROWS.filter((dayNumber) => dayNumber !== 5);

    const days = toDailyRankingDays(edition(EditionStatus.ARCHIVED), rows, new Date("2026-11-30T12:00:00Z"));

    expect(days).toEqual(statuses([1, 4, "open"], [5, 5, "upcoming"], [6, 26, "open"]));
    expect(getLatestOpenDayNumber(days)).toBe(26);
    expect(getPendingDayNumber(days)).toBeNull();
  });

  it("leaves every day of an edition in preparation upcoming, whatever the date", () => {
    const days = toDailyRankingDays(edition(EditionStatus.PREPARING), ALL_ROWS, new Date("2026-12-16T14:00:00Z"));

    expect(days).toEqual(statuses([1, 26, "upcoming"]));
    expect(getLatestOpenDayNumber(days)).toBeNull();
    expect(getPendingDayNumber(days)).toBeNull();
  });

  it("counts the days into January", () => {
    const days = toDailyRankingDays(edition(EditionStatus.ACTIVE, 33), [31, 32, 33], new Date("2027-01-01T12:00:00Z"));

    expect(days).toHaveLength(33);
    expect(days.slice(29)).toEqual([day(30, "upcoming"), day(31, "open"), day(32, "pending"), day(33, "upcoming")]);
  });
});

describe("getLatestOpenDayNumber", () => {
  it("returns the highest open day, skipping gaps", () => {
    const days = [day(1, "open"), day(2, "upcoming"), day(3, "open"), day(4, "pending"), day(5, "upcoming")];

    expect(getLatestOpenDayNumber(days)).toBe(3);
  });

  it("returns null when no day is open", () => {
    expect(getLatestOpenDayNumber([day(1, "pending"), day(2, "upcoming")])).toBeNull();
  });

  it("returns null for no days", () => {
    expect(getLatestOpenDayNumber([])).toBeNull();
  });
});

describe("getPendingDayNumber", () => {
  it("returns the day of the first pending entry", () => {
    const days = [day(1, "open"), day(2, "pending"), day(3, "upcoming"), day(4, "pending")];

    expect(getPendingDayNumber(days)).toBe(2);
  });

  it("returns null when no day is pending", () => {
    expect(getPendingDayNumber([day(1, "open"), day(2, "upcoming")])).toBeNull();
  });

  it("returns null for no days", () => {
    expect(getPendingDayNumber([])).toBeNull();
  });
});

describe("toRelativeDayLabel", () => {
  // 16 December 2026 is a Wednesday; 15:00 in Madrid.
  const wednesdayAfternoon = new Date("2026-12-16T14:00:00Z");

  it.each([
    { dayNumber: 16, label: "hoy" },
    { dayNumber: 15, label: "ayer" },
    { dayNumber: 13, label: "domingo" },
    { dayNumber: 9, label: "miércoles" },
    { dayNumber: 17, label: "jueves" },
  ])("reads day $dayNumber as $label on Wednesday 16 December", ({ dayNumber, label }) => {
    expect(toRelativeDayLabel(YEAR, dayNumber, wednesdayAfternoon)).toBe(label);
  });

  it("goes by Madrid's date: 23:30 UTC on the 15th is already the 16th", () => {
    const now = new Date("2026-12-15T23:30:00Z");

    expect(toRelativeDayLabel(YEAR, 16, now)).toBe("hoy");
    expect(toRelativeDayLabel(YEAR, 15, now)).toBe("ayer");
  });

  it.each([
    { dayNumber: 7, label: "lunes" },
    { dayNumber: 8, label: "martes" },
    { dayNumber: 9, label: "miércoles" },
    { dayNumber: 10, label: "jueves" },
    { dayNumber: 11, label: "viernes" },
    { dayNumber: 12, label: "sábado" },
    { dayNumber: 13, label: "domingo" },
  ])("names day $dayNumber by its weekday, $label, when it is neither today nor yesterday", ({ dayNumber, label }) => {
    expect(toRelativeDayLabel(YEAR, dayNumber, new Date("2026-12-01T12:00:00Z"))).toBe(label);
  });

  it("names a day into January by its own weekday", () => {
    // Day 32 of 2026 is Friday 1 January 2027.
    expect(toRelativeDayLabel(YEAR, 32, wednesdayAfternoon)).toBe("viernes");
  });

  it("reads 1 January as yesterday on 2 January in Madrid", () => {
    expect(toRelativeDayLabel(YEAR, 32, new Date("2027-01-02T12:00:00Z"))).toBe("ayer");
  });

  it("reads 31 December as yesterday on 1 January in Madrid, across the year", () => {
    // 23:30 UTC on 31 December is 00:30 on 1 January in Madrid.
    const now = new Date("2026-12-31T23:30:00Z");

    expect(toRelativeDayLabel(YEAR, 31, now)).toBe("ayer");
    expect(toRelativeDayLabel(YEAR, 32, now)).toBe("hoy");
  });

  it("reads the day after today by its weekday, never as yesterday or today", () => {
    expect(toRelativeDayLabel(YEAR, 17, new Date("2026-12-16T22:59:00Z"))).toBe("jueves");
  });

  it("compares with the edition's own year", () => {
    // 16 December 2025 was a Tuesday.
    expect(toRelativeDayLabel(2025, 16, wednesdayAfternoon)).toBe("martes");
  });
});

describe("toFirstDailyRankingText", () => {
  const LATER = "El primero se desvela el 1 de diciembre a las 20:00 h.";
  const TODAY = "El primero se desvela hoy a las 20:00 h.";

  it("says today on 1 December in Madrid", () => {
    expect(toFirstDailyRankingText(YEAR, new Date("2026-12-01T09:00:00Z"))).toBe(TODAY);
  });

  it("says today once 1 December has started in Madrid, still 30 November in UTC", () => {
    expect(toFirstDailyRankingText(YEAR, new Date("2026-11-30T23:30:00Z"))).toBe(TODAY);
  });

  it("gives the date before 1 December", () => {
    expect(toFirstDailyRankingText(YEAR, new Date("2026-11-30T12:00:00Z"))).toBe(LATER);
  });

  it("gives the date on any other day, also 1 December of another year", () => {
    expect(toFirstDailyRankingText(YEAR, new Date("2026-12-02T12:00:00Z"))).toBe(LATER);
    expect(toFirstDailyRankingText(2027, new Date("2026-12-01T09:00:00Z"))).toBe(LATER);
  });
});
