import { describe, expect, it } from "vitest";

import { HOURS, toHourLabel, toHourText } from "@/lib/advientea-rules";

describe("toHourLabel", () => {
  it.each([
    [7, "07:00"],
    [13, "13:00"],
    [20, "20:00"],
    [0, "00:00"],
  ])("formats %i as %s", (hour, label) => {
    expect(toHourLabel(hour)).toBe(label);
  });
});

describe("toHourText", () => {
  it.each([
    [7, "07:00 h"],
    [13, "13:00 h"],
    [18, "18:00 h"],
    [20, "20:00 h"],
    [0, "00:00 h"],
  ])("formats %i as %s", (hour, text) => {
    expect(toHourText(hour)).toBe(text);
  });

  it("is the hour label followed by a space and h", () => {
    for (const hour of [0, 5, 7, 9, 10, 13, 18, 20, 23]) {
      expect(toHourText(hour)).toBe(`${toHourLabel(hour)} h`);
    }
  });

  it("pads single-digit hours with a zero", () => {
    expect(toHourText(5)).toMatch(/^05:00 h$/);
  });
});

describe("HOURS", () => {
  it("holds the reveal hours of the day", () => {
    expect(HOURS).toMatchObject({ NAME: 20, PART1: 7, PART2: 13, PART3: 18, TEA: 20 });
  });
});
