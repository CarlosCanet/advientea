import { describe, expect, it } from "vitest";

import { REVEAL_HOURS, toMsUntilNextReveal } from "@/lib/advientea-rules";
import { toMadridDateTime } from "@/lib/advientea-time";

// The edition runs in December and January, outside DST, so Madrid is UTC+1 in every case below.
const MADRID_WINTER_OFFSET = "+01:00";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Builds an instant from a Madrid wall-clock time, e.g. madrid("2026-12-03", "06:59:59.999"). */
function madrid(date: string, time: string): Date {
  return new Date(`${date}T${time}${MADRID_WINTER_OFFSET}`);
}

/** Independent oracle for winter instants: the reveal hours of the spec as offsets into the Madrid day. */
function toExpectedMs(now: Date): number {
  const msIntoMadridDay = (((now.getTime() + HOUR) % DAY) + DAY) % DAY;
  const nextHour = [0, 7, 13, 18, 20, 24].find((hour) => hour * HOUR > msIntoMadridDay);

  if (nextHour === undefined) {
    throw new Error("unreachable: 24 h is always after any moment of the day");
  }

  return nextHour * HOUR - msIntoMadridDay;
}

describe("REVEAL_HOURS", () => {
  it("lists midnight and every reveal hour of the day, ascending and without repeats", () => {
    expect([...REVEAL_HOURS]).toEqual([0, 7, 13, 18, 20]);
  });
});

describe("toMsUntilNextReveal", () => {
  describe("around each reveal hour (Madrid wall clock)", () => {
    const cases: { expected: number; time: string }[] = [
      { expected: 1, time: "06:59:59.999" },
      { expected: 6 * HOUR, time: "07:00:00.000" },
      { expected: 6 * HOUR - 1, time: "07:00:00.001" },
      { expected: 1, time: "12:59:59.999" },
      { expected: 5 * HOUR, time: "13:00:00.000" },
      { expected: 5 * HOUR - 1, time: "13:00:00.001" },
      { expected: 1, time: "17:59:59.999" },
      { expected: 2 * HOUR, time: "18:00:00.000" },
      { expected: 2 * HOUR - 1, time: "18:00:00.001" },
      { expected: 1, time: "19:59:59.999" },
      { expected: 4 * HOUR, time: "20:00:00.000" },
      { expected: 4 * HOUR - 1, time: "20:00:00.001" },
      { expected: 7 * HOUR, time: "00:00:00.000" },
      { expected: 7 * HOUR - 1, time: "00:00:00.001" },
    ];

    it.each(cases)("at $time the next reveal is $expected ms away", ({ expected, time }) => {
      expect(toMsUntilNextReveal(madrid("2026-12-03", time))).toBe(expected);
    });

    it("just before midnight the next reveal is the opening of the next day", () => {
      expect(toMsUntilNextReveal(madrid("2026-12-03", "23:59:59.999"))).toBe(1);
    });
  });

  describe("after 20:00 the next reveal is 00:00 of the next day", () => {
    it.each([
      { expected: 3 * HOUR + 59 * MINUTE, time: "20:01:00.000" },
      { expected: 2 * HOUR + 30 * MINUTE, time: "21:30:00.000" },
      { expected: HOUR, time: "23:00:00.000" },
      { expected: 30 * SECOND, time: "23:59:30.000" },
    ])("at $time it is $expected ms away", ({ expected, time }) => {
      expect(toMsUntilNextReveal(madrid("2026-12-03", time))).toBe(expected);
    });

    it("crosses the end of the month and the end of the year", () => {
      expect(toMsUntilNextReveal(madrid("2026-12-31", "23:30:00.000"))).toBe(30 * MINUTE);
    });

    it("works in January too", () => {
      expect(toMsUntilNextReveal(madrid("2027-01-06", "22:15:00.000"))).toBe(HOUR + 45 * MINUTE);
    });
  });

  describe("seconds and milliseconds of now", () => {
    it("counts them in the early morning", () => {
      expect(toMsUntilNextReveal(madrid("2026-12-03", "03:15:30.250"))).toBe(
        3 * HOUR + 44 * MINUTE + 29 * SECOND + 750,
      );
    });

    it("counts them before the 13:00 reveal", () => {
      expect(toMsUntilNextReveal(madrid("2026-12-03", "10:20:45.500"))).toBe(
        2 * HOUR + 39 * MINUTE + 14 * SECOND + 500,
      );
    });

    it("counts them after 20:00", () => {
      expect(toMsUntilNextReveal(madrid("2026-12-03", "22:00:59.001"))).toBe(HOUR + 59 * MINUTE + 999);
    });

    it("counts the seconds of a minute that is not the last one", () => {
      expect(toMsUntilNextReveal(madrid("2026-12-03", "17:30:15.000"))).toBe(29 * MINUTE + 45 * SECOND);
    });
  });

  describe("UTC instants (Madrid is one hour ahead in winter)", () => {
    it.each([
      { expected: 7 * HOUR, utc: "2026-12-02T23:00:00.000Z" },
      { expected: 1, utc: "2026-12-03T05:59:59.999Z" },
      { expected: 6 * HOUR, utc: "2026-12-03T06:00:00.000Z" },
      { expected: 5 * HOUR, utc: "2026-12-03T12:00:00.000Z" },
      { expected: 2 * HOUR, utc: "2026-12-03T17:00:00.000Z" },
      { expected: 4 * HOUR, utc: "2026-12-03T19:00:00.000Z" },
      { expected: 1, utc: "2026-12-03T22:59:59.999Z" },
      { expected: 6 * HOUR + 30 * MINUTE, utc: "2026-12-03T23:30:00.000Z" },
      { expected: 4 * HOUR - 1, utc: "2027-01-10T19:00:00.001Z" },
    ])("$utc is $expected ms before the next reveal", ({ expected, utc }) => {
      expect(toMsUntilNextReveal(new Date(utc))).toBe(expected);
    });

    it("treats 23:30Z as 00:30 of the next Madrid day, not as the evening", () => {
      expect(toMsUntilNextReveal(new Date("2026-12-03T23:30:00.000Z"))).toBe(6 * HOUR + 30 * MINUTE);
    });
  });

  describe("across a whole day", () => {
    // Steps of 7 min 13.457 s cover many minutes, seconds and milliseconds, both sides of every reveal hour.
    const start = madrid("2026-12-10", "00:00:00.000").getTime();
    const step = 7 * MINUTE + 13 * SECOND + 457;
    const instants: Date[] = [];
    for (let time = start - HOUR; time < start + DAY + HOUR; time += step) {
      instants.push(new Date(time));
    }

    it("always answers in (0, 24 h]", () => {
      for (const now of instants) {
        const ms = toMsUntilNextReveal(now);

        expect(ms, now.toISOString()).toBeGreaterThan(0);
        expect(ms, now.toISOString()).toBeLessThanOrEqual(DAY);
      }
    });

    it("lands exactly on a reveal hour at HH:00:00.000 Madrid time", () => {
      for (const now of instants) {
        const target = new Date(now.getTime() + toMsUntilNextReveal(now));
        const parts = toMadridDateTime(target);

        expect(REVEAL_HOURS, now.toISOString()).toContain(parts.hour);
        expect(parts.minute, now.toISOString()).toBe(0);
        expect(target.getUTCSeconds(), now.toISOString()).toBe(0);
        expect(target.getUTCMilliseconds(), now.toISOString()).toBe(0);
      }
    });

    it("never skips a reveal hour", () => {
      for (const now of instants) {
        expect(toMsUntilNextReveal(now), now.toISOString()).toBe(toExpectedMs(now));
      }
    });
  });

  it("does not modify now", () => {
    const now = madrid("2026-12-03", "19:59:59.999");
    const before = now.getTime();

    toMsUntilNextReveal(now);

    expect(now.getTime()).toBe(before);
  });

  it("does not modify now when the next reveal is on the next day", () => {
    const now = madrid("2026-12-03", "21:12:34.567");
    const before = now.getTime();

    toMsUntilNextReveal(now);

    expect(now.getTime()).toBe(before);
  });
});
