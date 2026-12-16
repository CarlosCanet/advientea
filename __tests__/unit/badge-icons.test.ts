import {
  AlarmClockCheck,
  BookOpenText,
  Brain,
  CalendarCheck,
  ChefHat,
  ClockExclamationPoint,
  Coffee,
  Leaf,
  SearchCheck,
  TrashLeaf,
  UserCheck,
} from "lucide-react";
import { describe, expect, it } from "vitest";

import { BADGE_ICONS } from "@/components/badges/badge-icons";
import TeapotIcon from "@/components/badges/TeapotIcon";
import { BADGE_KEYS, type BadgeKey } from "@/lib/badge-rules";

const EXPECTED: ReadonlyArray<[BadgeKey, unknown, [number, number]]> = [
  ["participant", Coffee, [0.8, 0.18]],
  ["story", BookOpenText, [0, 0]],
  ["guess-days", CalendarCheck, [0.03, 0.58]],
  ["tea-type", Leaf, [0.32, 0.11]],
  ["tea-name", UserCheck, [1.2, 0.2]],
  ["ingredients", ChefHat, [0.03, 0.16]],
  ["early-guess", AlarmClockCheck, [0.03, -0.16]],
  ["late-guess", ClockExclamationPoint, [0, 0]],
  ["whole-tea", Brain, [0.03, -0.12]],
  ["author", SearchCheck, [0.14, 0.13]],
  ["daily-leader", TeapotIcon, [0, 0]],
  ["unguessed-tea", TrashLeaf, [-0.5, -0.14]],
];

describe("BADGE_ICONS", () => {
  it("has exactly one entry per badge key", () => {
    expect(Object.keys(BADGE_ICONS).sort()).toEqual([...BADGE_KEYS].sort());
  });

  it("gives every badge an icon and a two-number offset", () => {
    for (const key of BADGE_KEYS) {
      expect(BADGE_ICONS[key].icon).toBeTruthy();
      expect(BADGE_ICONS[key].offset).toHaveLength(2);
    }
  });

  it("uses the app's own teapot for daily-leader", () => {
    expect(BADGE_ICONS["daily-leader"].icon).toBe(TeapotIcon);
  });

  it.each([
    ["participant", [0.8, 0.18]],
    ["tea-name", [1.2, 0.2]],
    ["unguessed-tea", [-0.5, -0.14]],
  ] as const)("moves the %s icon by %j", (key, offset) => {
    expect([...BADGE_ICONS[key].offset]).toEqual(offset);
  });

  it.each(EXPECTED)("draws %s with its icon and offset", (key, icon, offset) => {
    expect(BADGE_ICONS[key].icon).toBe(icon);
    expect([...BADGE_ICONS[key].offset]).toEqual(offset);
  });
});
