import { afterEach, describe, expect, it, vi } from "vitest";

import { EditionStatus } from "@/generated/prisma/enums";
import { type EditionInfo, HOURS, toHourLabel, toHourText } from "@/lib/advientea-rules";
import {
  getGuessCardState,
  getTodayDayNumber,
  type GuessCardInput,
  type GuessCardState,
  type PlayedGuessSchedule,
  toDayDateLabel,
  toDayOpeningLabel,
  toFullDateLabel,
  toNameRevealLabel,
  toPlayedGuessText,
} from "@/lib/day-view";

function edition(status: EditionStatus, year: number, lastDayNumber: number): EditionInfo {
  return { lastDayNumber, status, year };
}

function guessInput(overrides: Partial<GuessCardInput> = {}): GuessCardInput {
  return {
    canGuessPerson: false,
    canGuessTea: false,
    hasTea: true,
    isAssignee: false,
    isSignedIn: true,
    ...overrides,
  };
}

describe("getGuessCardState", () => {
  it("is signedOut when the viewer is not signed in", () => {
    expect(getGuessCardState(guessInput({ isSignedIn: false }))).toBe("signedOut");
  });

  it("is signedOut before anything else, even with no tea, as assignee and with guesses open", () => {
    expect(
      getGuessCardState({
        canGuessPerson: true,
        canGuessTea: true,
        hasTea: false,
        isAssignee: true,
        isSignedIn: false,
      }),
    ).toBe("signedOut");
  });

  it("is noTea when the day has no tea", () => {
    expect(getGuessCardState(guessInput({ hasTea: false }))).toBe("noTea");
  });

  it("is noTea before assignee and open guesses", () => {
    expect(
      getGuessCardState(guessInput({ canGuessPerson: true, canGuessTea: true, hasTea: false, isAssignee: true })),
    ).toBe("noTea");
  });

  it("is assignee when the viewer holds the day", () => {
    expect(getGuessCardState(guessInput({ isAssignee: true }))).toBe("assignee");
  });

  it("is assignee before open guesses", () => {
    expect(getGuessCardState(guessInput({ canGuessPerson: true, canGuessTea: true, isAssignee: true }))).toBe(
      "assignee",
    );
  });

  it("is open when the tea can be guessed and the author cannot", () => {
    expect(getGuessCardState(guessInput({ canGuessTea: true }))).toBe("open");
  });

  it("is open when both the tea and the author can be guessed", () => {
    expect(getGuessCardState(guessInput({ canGuessPerson: true, canGuessTea: true }))).toBe("open");
  });

  it("is authorOnly when only the author can be guessed", () => {
    expect(getGuessCardState(guessInput({ canGuessPerson: true }))).toBe("authorOnly");
  });

  it("is closed when nothing can be guessed", () => {
    expect(getGuessCardState(guessInput())).toBe("closed");
  });

  it("follows the precedence order for every combination of inputs", () => {
    const expected = (input: GuessCardInput): GuessCardState => {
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
    };

    for (let mask = 0; mask < 32; mask++) {
      const input: GuessCardInput = {
        canGuessPerson: (mask & 1) !== 0,
        canGuessTea: (mask & 2) !== 0,
        hasTea: (mask & 4) !== 0,
        isAssignee: (mask & 8) !== 0,
        isSignedIn: (mask & 16) !== 0,
      };

      expect(getGuessCardState(input), JSON.stringify(input)).toBe(expected(input));
    }
  });
});

describe("toDayOpeningLabel", () => {
  it("opens day 1 on 1 December, with no hour", () => {
    expect(toDayOpeningLabel(2026, 1)).toBe("Se abre el 1 de diciembre");
  });

  it("opens day 24 on 24 December", () => {
    expect(toDayOpeningLabel(2026, 24)).toBe("Se abre el 24 de diciembre");
  });

  it("opens day 25 on 25 December", () => {
    expect(toDayOpeningLabel(2026, 25)).toBe("Se abre el 25 de diciembre");
  });

  it("opens day 31 on 31 December", () => {
    expect(toDayOpeningLabel(2026, 31)).toBe("Se abre el 31 de diciembre");
  });

  it("rolls day 32 into 1 January", () => {
    expect(toDayOpeningLabel(2026, 32)).toBe("Se abre el 1 de enero");
  });

  it("rolls day 40 into 9 January, with no leading zero", () => {
    expect(toDayOpeningLabel(2026, 40)).toBe("Se abre el 9 de enero");
  });

  it("writes single-digit December days without a leading zero", () => {
    expect(toDayOpeningLabel(2026, 5)).toBe("Se abre el 5 de diciembre");
  });

  it("carries no hour, no year and no trailing punctuation", () => {
    const label = toDayOpeningLabel(2026, 1);

    expect(label).not.toMatch(/\d{1,2}:\d{2}/);
    expect(label).not.toContain("2026");
    expect(label).toMatch(/[a-z]$/);
  });

  it("gives the same label in another edition year", () => {
    expect(toDayOpeningLabel(2025, 1)).toBe("Se abre el 1 de diciembre");
    expect(toDayOpeningLabel(2027, 33)).toBe("Se abre el 2 de enero");
  });
});

describe("toDayDateLabel", () => {
  const originalTimeZone = process.env.TZ;

  afterEach(() => {
    vi.useRealTimers();
    if (originalTimeZone === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = originalTimeZone;
    }
  });

  it("labels day 1 of 2026 as Tuesday 1 December", () => {
    expect(toDayDateLabel(2026, 1)).toBe("martes, 1 de diciembre");
  });

  it("labels day 7 of 2026 as Monday 7 December", () => {
    expect(toDayDateLabel(2026, 7)).toBe("lunes, 7 de diciembre");
  });

  it("labels day 25 of 2026 as Friday 25 December", () => {
    expect(toDayDateLabel(2026, 25)).toBe("viernes, 25 de diciembre");
  });

  it("labels day 31 of 2026 as Thursday 31 December", () => {
    expect(toDayDateLabel(2026, 31)).toBe("jueves, 31 de diciembre");
  });

  it("rolls day 32 into Friday 1 January of the next year", () => {
    expect(toDayDateLabel(2026, 32)).toBe("viernes, 1 de enero");
  });

  it("rolls day 40 into Saturday 9 January, with no leading zero", () => {
    expect(toDayDateLabel(2026, 40)).toBe("sábado, 9 de enero");
  });

  it("uses every Spanish weekday name, lowercase and accented, across the first week", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((dayNumber) => toDayDateLabel(2026, dayNumber))).toEqual([
      "martes, 1 de diciembre",
      "miércoles, 2 de diciembre",
      "jueves, 3 de diciembre",
      "viernes, 4 de diciembre",
      "sábado, 5 de diciembre",
      "domingo, 6 de diciembre",
      "lunes, 7 de diciembre",
    ]);
  });

  it("follows the calendar of the edition year", () => {
    expect(toDayDateLabel(2025, 1)).toBe("lunes, 1 de diciembre");
    expect(toDayDateLabel(2025, 25)).toBe("jueves, 25 de diciembre");
    expect(toDayDateLabel(2027, 33)).toBe("domingo, 2 de enero");
  });

  it("carries no year, no hour and no trailing punctuation", () => {
    const label = toDayDateLabel(2026, 32);

    expect(label).not.toContain("2026");
    expect(label).not.toContain("2027");
    expect(label).not.toMatch(/\d{1,2}:\d{2}/);
    expect(label).toMatch(/[a-z]$/);
  });

  it("gives the same labels in UTC, Pacific/Kiritimati (UTC+14) and Pacific/Pago_Pago (UTC-11)", () => {
    const dayNumbers = [1, 7, 25, 31, 32, 40];

    process.env.TZ = "UTC";
    const inUtc = dayNumbers.map((dayNumber) => toDayDateLabel(2026, dayNumber));

    process.env.TZ = "Pacific/Kiritimati";
    const inKiritimati = dayNumbers.map((dayNumber) => toDayDateLabel(2026, dayNumber));

    process.env.TZ = "Pacific/Pago_Pago";
    const inPagoPago = dayNumbers.map((dayNumber) => toDayDateLabel(2026, dayNumber));

    const expected = [
      "martes, 1 de diciembre",
      "lunes, 7 de diciembre",
      "viernes, 25 de diciembre",
      "jueves, 31 de diciembre",
      "viernes, 1 de enero",
      "sábado, 9 de enero",
    ];
    expect(inUtc).toEqual(expected);
    expect(inKiritimati).toEqual(expected);
    expect(inPagoPago).toEqual(expected);
  });

  it("does not depend on the current time", () => {
    vi.useFakeTimers();

    vi.setSystemTime(new Date("2020-06-15T03:00:00Z"));
    expect(toDayDateLabel(2026, 1)).toBe("martes, 1 de diciembre");
    expect(toDayDateLabel(2026, 32)).toBe("viernes, 1 de enero");

    vi.setSystemTime(new Date("2026-12-31T23:59:59Z"));
    expect(toDayDateLabel(2026, 1)).toBe("martes, 1 de diciembre");
    expect(toDayDateLabel(2026, 32)).toBe("viernes, 1 de enero");

    vi.setSystemTime(new Date("2031-01-01T00:00:00+14:00"));
    expect(toDayDateLabel(2025, 1)).toBe("lunes, 1 de diciembre");
  });
});

describe("toNameRevealLabel", () => {
  const originalTimeZone = process.env.TZ;

  afterEach(() => {
    vi.useRealTimers();
    if (originalTimeZone === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = originalTimeZone;
    }
  });

  it("reveals the names of a 24-day edition on 24 December at 20:00", () => {
    expect(toNameRevealLabel(2026, 24)).toBe("Se desvela el 24 de diciembre a las 20:00 h");
  });

  it("reveals the names of a 25-day edition on 25 December at 20:00", () => {
    expect(toNameRevealLabel(2026, 25)).toBe("Se desvela el 25 de diciembre a las 20:00 h");
  });

  it("reveals the names of a 31-day edition on 31 December at 20:00", () => {
    expect(toNameRevealLabel(2026, 31)).toBe("Se desvela el 31 de diciembre a las 20:00 h");
  });

  it("rolls a last day 32 into 1 January", () => {
    expect(toNameRevealLabel(2026, 32)).toBe("Se desvela el 1 de enero a las 20:00 h");
  });

  it("rolls a last day 33 into 2 January", () => {
    expect(toNameRevealLabel(2026, 33)).toBe("Se desvela el 2 de enero a las 20:00 h");
  });

  it("writes single-digit days without a leading zero", () => {
    expect(toNameRevealLabel(2026, 6)).toBe("Se desvela el 6 de diciembre a las 20:00 h");
    expect(toNameRevealLabel(2026, 40)).toBe("Se desvela el 9 de enero a las 20:00 h");
  });

  it("always uses 20:00 as the hour", () => {
    for (const lastDayNumber of [1, 6, 24, 25, 31, 32, 33, 40]) {
      expect(toNameRevealLabel(2026, lastDayNumber)).toMatch(/ a las 20:00 h$/);
    }
  });

  it("carries no year, no weekday and no trailing punctuation", () => {
    const label = toNameRevealLabel(2026, 33);

    expect(label).not.toContain("2026");
    expect(label).not.toContain("2027");
    expect(label).not.toMatch(/lunes|martes|miércoles|jueves|viernes|sábado|domingo/);
    expect(label).toMatch(/\d h$/);
  });

  it("gives the same label in another edition year", () => {
    expect(toNameRevealLabel(2025, 25)).toBe("Se desvela el 25 de diciembre a las 20:00 h");
    expect(toNameRevealLabel(2027, 33)).toBe("Se desvela el 2 de enero a las 20:00 h");
  });

  it("gives the same labels in UTC, Pacific/Kiritimati (UTC+14) and Pacific/Pago_Pago (UTC-11)", () => {
    const lastDayNumbers = [6, 24, 25, 31, 32, 33];

    process.env.TZ = "UTC";
    const inUtc = lastDayNumbers.map((lastDayNumber) => toNameRevealLabel(2026, lastDayNumber));

    process.env.TZ = "Pacific/Kiritimati";
    const inKiritimati = lastDayNumbers.map((lastDayNumber) => toNameRevealLabel(2026, lastDayNumber));

    process.env.TZ = "Pacific/Pago_Pago";
    const inPagoPago = lastDayNumbers.map((lastDayNumber) => toNameRevealLabel(2026, lastDayNumber));

    const expected = [
      "Se desvela el 6 de diciembre a las 20:00 h",
      "Se desvela el 24 de diciembre a las 20:00 h",
      "Se desvela el 25 de diciembre a las 20:00 h",
      "Se desvela el 31 de diciembre a las 20:00 h",
      "Se desvela el 1 de enero a las 20:00 h",
      "Se desvela el 2 de enero a las 20:00 h",
    ];
    expect(inUtc).toEqual(expected);
    expect(inKiritimati).toEqual(expected);
    expect(inPagoPago).toEqual(expected);
  });

  it("does not depend on the current time", () => {
    vi.useFakeTimers();

    vi.setSystemTime(new Date("2020-06-15T03:00:00Z"));
    expect(toNameRevealLabel(2026, 25)).toBe("Se desvela el 25 de diciembre a las 20:00 h");

    vi.setSystemTime(new Date("2026-12-25T19:59:59Z"));
    expect(toNameRevealLabel(2026, 25)).toBe("Se desvela el 25 de diciembre a las 20:00 h");

    vi.setSystemTime(new Date("2027-01-02T23:00:00Z"));
    expect(toNameRevealLabel(2026, 33)).toBe("Se desvela el 2 de enero a las 20:00 h");
  });
});

describe("getTodayDayNumber", () => {
  const active25 = edition(EditionStatus.ACTIVE, 2026, 25);
  const active33 = edition(EditionStatus.ACTIVE, 2026, 33);

  it("is 1 at 00:30 Madrid on 1 December, still 30 November in UTC", () => {
    expect(getTodayDayNumber(active25, new Date("2026-11-30T23:30:00Z"))).toBe(1);
  });

  it("is null at 23:59 Madrid on 30 November", () => {
    expect(getTodayDayNumber(active25, new Date("2026-11-30T22:59:00Z"))).toBeNull();
  });

  it("is 1 at 23:59 Madrid on 1 December", () => {
    expect(getTodayDayNumber(active25, new Date("2026-12-01T22:59:00Z"))).toBe(1);
  });

  it("is 2 at midnight Madrid on 2 December, still 1 December in UTC", () => {
    expect(getTodayDayNumber(active25, new Date("2026-12-01T23:00:00Z"))).toBe(2);
  });

  it("uses the winter offset of +01:00 in December, not the summer +02:00", () => {
    // 23:30 Madrid on 1 December; a +02:00 reading would already be 2 December.
    expect(getTodayDayNumber(active25, new Date("2026-12-01T22:30:00Z"))).toBe(1);
    expect(getTodayDayNumber(active25, new Date("2026-12-10T12:00:00+01:00"))).toBe(10);
  });

  it("does not depend on the hour of the day", () => {
    expect(getTodayDayNumber(active25, new Date("2026-12-05T00:00:00+01:00"))).toBe(5);
    expect(getTodayDayNumber(active25, new Date("2026-12-05T06:59:00+01:00"))).toBe(5);
    expect(getTodayDayNumber(active25, new Date("2026-12-05T20:00:00+01:00"))).toBe(5);
  });

  it("is the last day on its own date", () => {
    expect(getTodayDayNumber(active25, new Date("2026-12-25T12:00:00+01:00"))).toBe(25);
  });

  it("is null on 26 December when the last day is 25", () => {
    expect(getTodayDayNumber(active25, new Date("2026-12-26T00:00:00+01:00"))).toBeNull();
  });

  it("is null in January when the last day is 25", () => {
    expect(getTodayDayNumber(active25, new Date("2027-01-02T12:00:00+01:00"))).toBeNull();
  });

  it("counts into January when the last day goes past the 31st", () => {
    expect(getTodayDayNumber(active33, new Date("2026-12-31T12:00:00+01:00"))).toBe(31);
    expect(getTodayDayNumber(active33, new Date("2027-01-01T00:00:00+01:00"))).toBe(32);
    expect(getTodayDayNumber(active33, new Date("2027-01-02T12:00:00+01:00"))).toBe(33);
  });

  it("is 32 at midnight Madrid on 1 January, still 31 December in UTC", () => {
    expect(getTodayDayNumber(active33, new Date("2026-12-31T23:30:00Z"))).toBe(32);
  });

  it("is null the day after a last day in January", () => {
    expect(getTodayDayNumber(active33, new Date("2027-01-03T00:00:00+01:00"))).toBeNull();
  });

  it("is null in December of another year", () => {
    expect(getTodayDayNumber(active25, new Date("2025-12-05T12:00:00+01:00"))).toBeNull();
    expect(getTodayDayNumber(active25, new Date("2027-12-05T12:00:00+01:00"))).toBeNull();
  });

  it("is null in summer, when Madrid is +02:00", () => {
    expect(getTodayDayNumber(active25, new Date("2026-07-01T12:00:00+02:00"))).toBeNull();
  });

  it("is null before 1 December", () => {
    expect(getTodayDayNumber(active25, new Date("2026-11-15T12:00:00+01:00"))).toBeNull();
  });

  it("is null while the edition is PREPARING, even on a calendar day", () => {
    expect(
      getTodayDayNumber(edition(EditionStatus.PREPARING, 2026, 25), new Date("2026-12-05T12:00:00+01:00")),
    ).toBeNull();
  });

  it("is null once the edition is ARCHIVED, even on a calendar day", () => {
    expect(
      getTodayDayNumber(edition(EditionStatus.ARCHIVED, 2026, 25), new Date("2026-12-05T12:00:00+01:00")),
    ).toBeNull();
  });
});

describe("toPlayedGuessText", () => {
  const BEFORE_PART1 = "A partir de las 07:00 h los demás adivinarán tu té y su ProponenTé.";
  const GUESSING_TODAY = "Hoy los demás adivinan tu té y su ProponenTé.";
  const TEA_REVEALED = "Tu té ya se ha desvelado; los demás aún pueden adivinar su ProponenTé.";
  const ALL_REVEALED = "Los demás ya adivinaron tu té y su ProponenTé.";

  function schedule(overrides: Partial<PlayedGuessSchedule> = {}): PlayedGuessSchedule {
    return { isPart1Released: true, isPersonNameReleased: true, isTeaReleased: true, ...overrides };
  }

  it("says guessing opens at 07:00 before part 1 is released", () => {
    expect(toPlayedGuessText({ isPart1Released: false, isPersonNameReleased: false, isTeaReleased: false })).toBe(
      BEFORE_PART1,
    );
  });

  it("takes the hour from the part 1 schedule", () => {
    expect(toHourLabel(HOURS.PART1)).toBe("07:00");
    expect(toPlayedGuessText(schedule({ isPart1Released: false }))).toContain(`las ${toHourText(HOURS.PART1)} `);
  });

  it("says the others guess today once part 1 is out and the tea is not", () => {
    expect(toPlayedGuessText({ isPart1Released: true, isPersonNameReleased: false, isTeaReleased: false })).toBe(
      GUESSING_TODAY,
    );
  });

  it("says the tea is revealed and the author can still be guessed once the tea is out and the name is not", () => {
    expect(toPlayedGuessText({ isPart1Released: true, isPersonNameReleased: false, isTeaReleased: true })).toBe(
      TEA_REVEALED,
    );
  });

  it("says everything was guessed once everything is out", () => {
    expect(toPlayedGuessText({ isPart1Released: true, isPersonNameReleased: true, isTeaReleased: true })).toBe(
      ALL_REVEALED,
    );
  });

  it("gives the last text to a tea with no day, whose callers pass every flag true", () => {
    expect(toPlayedGuessText(schedule())).toBe(ALL_REVEALED);
  });

  it("keeps part 1 first even when the tea or the name are already out", () => {
    expect(toPlayedGuessText(schedule({ isPart1Released: false }))).toBe(BEFORE_PART1);
    expect(toPlayedGuessText(schedule({ isPart1Released: false, isPersonNameReleased: false }))).toBe(BEFORE_PART1);
    expect(toPlayedGuessText(schedule({ isPart1Released: false, isTeaReleased: false }))).toBe(BEFORE_PART1);
  });

  it("keeps the tea before the name even when the name is out and the tea is not", () => {
    expect(toPlayedGuessText(schedule({ isTeaReleased: false }))).toBe(GUESSING_TODAY);
  });

  it("follows the order of the rules for every combination of flags", () => {
    const expected = (input: PlayedGuessSchedule): string => {
      if (!input.isPart1Released) {
        return BEFORE_PART1;
      }
      if (!input.isTeaReleased) {
        return GUESSING_TODAY;
      }
      if (!input.isPersonNameReleased) {
        return TEA_REVEALED;
      }
      return ALL_REVEALED;
    };

    for (let mask = 0; mask < 8; mask++) {
      const input: PlayedGuessSchedule = {
        isPart1Released: (mask & 1) !== 0,
        isPersonNameReleased: (mask & 2) !== 0,
        isTeaReleased: (mask & 4) !== 0,
      };

      expect(toPlayedGuessText(input), JSON.stringify(input)).toBe(expected(input));
    }
  });
});

describe("toFullDateLabel", () => {
  const originalTimeZone = process.env.TZ;

  afterEach(() => {
    vi.useRealTimers();
    if (originalTimeZone === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = originalTimeZone;
    }
  });

  it.each([
    [2026, 3, "3 de diciembre de 2026"],
    [2026, 31, "31 de diciembre de 2026"],
    [2026, 32, "1 de enero de 2027"],
    [2026, 38, "7 de enero de 2027"],
  ])("labels edition %i, day %i, as «%s»", (year, dayNumber, label) => {
    expect(toFullDateLabel(year, dayNumber)).toBe(label);
  });

  it("labels the first day of the edition", () => {
    expect(toFullDateLabel(2026, 1)).toBe("1 de diciembre de 2026");
    expect(toFullDateLabel(2025, 1)).toBe("1 de diciembre de 2025");
  });

  it("writes single-digit days without a leading zero and the month in lowercase", () => {
    const label = toFullDateLabel(2026, 5);

    expect(label).toBe("5 de diciembre de 2026");
    expect(label).not.toMatch(/\b0\d/);
    expect(label).toBe(label.toLowerCase());
  });

  it("carries the year into January", () => {
    expect(toFullDateLabel(2025, 33)).toBe("2 de enero de 2026");
    expect(toFullDateLabel(2027, 40)).toBe("9 de enero de 2028");
  });

  it("gives the same labels in UTC, Pacific/Kiritimati (UTC+14) and Pacific/Pago_Pago (UTC-11)", () => {
    const dayNumbers = [1, 3, 31, 32, 38];
    const labelsIn = (timeZone: string) => {
      process.env.TZ = timeZone;
      return dayNumbers.map((dayNumber) => toFullDateLabel(2026, dayNumber));
    };

    const expected = [
      "1 de diciembre de 2026",
      "3 de diciembre de 2026",
      "31 de diciembre de 2026",
      "1 de enero de 2027",
      "7 de enero de 2027",
    ];
    expect(labelsIn("UTC")).toEqual(expected);
    expect(labelsIn("Pacific/Kiritimati")).toEqual(expected);
    expect(labelsIn("Pacific/Pago_Pago")).toEqual(expected);
  });

  it("does not depend on the current time", () => {
    vi.useFakeTimers();

    vi.setSystemTime(new Date("2020-06-15T03:00:00Z"));
    expect(toFullDateLabel(2026, 32)).toBe("1 de enero de 2027");

    vi.setSystemTime(new Date("2026-12-31T23:59:59Z"));
    expect(toFullDateLabel(2026, 31)).toBe("31 de diciembre de 2026");
  });
});
