import { describe, expect, expectTypeOf, it } from "vitest";

import {
  BADGE_KEYS,
  BADGE_RULES,
  type BadgeKey,
  type BadgeTier,
  EDITION_BADGE_KEYS,
  INGREDIENTS_HIT_MIN_POINTS,
  isBadgeKey,
  NAME_HIT_MIN_POINTS,
  type SectionPoints,
  toEditionBadgeKeys,
  toGuessHits,
  toTier,
  toTierThresholds,
} from "@/lib/badge-rules";
import { INGREDIENTS_POINTS, PERSON_POINTS, TEA_NAME_POINTS, TEA_TYPE_POINTS } from "@/lib/tea-guess-scoring";

const CATALOGUE_2026: ReadonlyArray<string> = [
  "participant",
  "story",
  "guess-days",
  "tea-type",
  "tea-name",
  "ingredients",
  "early-guess",
  "late-guess",
  "whole-tea",
  "author",
  "daily-leader",
  "unguessed-tea",
];

const THIRDS_KEYS: ReadonlyArray<BadgeKey> = [
  "guess-days",
  "tea-type",
  "ingredients",
  "early-guess",
  "late-guess",
  "author",
];

const EXPECTED_THRESHOLDS: Record<BadgeKey, "thirds" | ReadonlyArray<number>> = {
  author: "thirds",
  "daily-leader": [1, 2, 3],
  "early-guess": "thirds",
  "guess-days": "thirds",
  ingredients: "thirds",
  "late-guess": "thirds",
  participant: [1],
  story: [1, 2, 3],
  "tea-name": [1, 3, 7],
  "tea-type": "thirds",
  "unguessed-tea": [1],
  "whole-tea": [1, 401, 800],
};

const WAITS_FOR_NAMES: ReadonlyArray<BadgeKey> = ["author", "unguessed-tea", "story"];

function points(overrides: Partial<SectionPoints> = {}): SectionPoints {
  return {
    ingredientsPoints: null,
    personPoints: null,
    teaNamePoints: null,
    teaTypePoints: null,
    ...overrides,
  };
}

const NO_HITS = { ingredients: false, person: false, teaName: false, teaType: false };

describe("BADGE_KEYS", () => {
  it("lists the twelve keys in catalogue order", () => {
    expect([...BADGE_KEYS]).toEqual(CATALOGUE_2026);
  });

  it("has no repeated key", () => {
    expect(new Set(BADGE_KEYS).size).toBe(BADGE_KEYS.length);
    expect(BADGE_KEYS).toHaveLength(12);
  });
});

describe("BADGE_RULES", () => {
  it("has a rule for exactly the known keys", () => {
    expect(Object.keys(BADGE_RULES).sort()).toEqual([...BADGE_KEYS].sort());
  });

  it.each(Object.entries(EXPECTED_THRESHOLDS))("gives %s its thresholds", (key, thresholds) => {
    expect(BADGE_RULES[key as BadgeKey].thresholds).toEqual(thresholds);
  });

  it("uses thirds for exactly the six badges that scale with the days", () => {
    const thirds = BADGE_KEYS.filter((key) => BADGE_RULES[key].thresholds === "thirds");
    expect([...thirds].sort()).toEqual([...THIRDS_KEYS].sort());
  });

  it.each(CATALOGUE_2026)("says whether %s waits for the names", (key) => {
    expect(BADGE_RULES[key as BadgeKey].waitsForNames).toBe(WAITS_FOR_NAMES.includes(key as BadgeKey));
  });

  it("makes only author, unguessed-tea and story wait for the names", () => {
    const waiting = BADGE_KEYS.filter((key) => BADGE_RULES[key].waitsForNames);
    expect([...waiting].sort()).toEqual([...WAITS_FOR_NAMES].sort());
  });
});

describe("EDITION_BADGE_KEYS and toEditionBadgeKeys", () => {
  it("gives a catalogue to 2026 only, with every key in order", () => {
    expect(Object.keys(EDITION_BADGE_KEYS)).toEqual(["2026"]);
    expect([...EDITION_BADGE_KEYS[2026]]).toEqual(CATALOGUE_2026);
  });

  it("returns the twelve keys in order for 2026", () => {
    expect([...toEditionBadgeKeys(2026)]).toEqual(CATALOGUE_2026);
  });

  it.each([2025, 2027, 1999, 0])("returns an empty list for %i, which has no catalogue", (year) => {
    expect(toEditionBadgeKeys(year)).toEqual([]);
  });

  it("only lists keys that have a rule", () => {
    for (const keys of Object.values(EDITION_BADGE_KEYS)) {
      for (const key of keys) {
        expect(BADGE_RULES).toHaveProperty(key);
      }
    }
  });
});

describe("hit thresholds", () => {
  it("sets the name hit at 125, half of the name points", () => {
    expect(NAME_HIT_MIN_POINTS).toBe(125);
    expect(NAME_HIT_MIN_POINTS).toBe(TEA_NAME_POINTS / 2);
  });

  it("sets the ingredients hit at 125, half of the ingredients points", () => {
    expect(INGREDIENTS_HIT_MIN_POINTS).toBe(125);
    expect(INGREDIENTS_HIT_MIN_POINTS).toBe(INGREDIENTS_POINTS / 2);
  });
});

describe("toGuessHits", () => {
  it("hits nothing when every section is null", () => {
    expect(toGuessHits(points())).toEqual(NO_HITS);
  });

  it("hits nothing when every section scored 0", () => {
    expect(toGuessHits(points({ ingredientsPoints: 0, personPoints: 0, teaNamePoints: 0, teaTypePoints: 0 }))).toEqual(
      NO_HITS,
    );
  });

  it("hits every section when each is at its maximum", () => {
    expect(
      toGuessHits(
        points({
          ingredientsPoints: INGREDIENTS_POINTS,
          personPoints: PERSON_POINTS,
          teaNamePoints: TEA_NAME_POINTS,
          teaTypePoints: TEA_TYPE_POINTS,
        }),
      ),
    ).toEqual({ ingredients: true, person: true, teaName: true, teaType: true });
  });

  describe("tea name", () => {
    it("hits with exactly 125", () => {
      expect(toGuessHits(points({ teaNamePoints: 125 }))).toEqual({ ...NO_HITS, teaName: true });
    });

    it("misses with 124", () => {
      expect(toGuessHits(points({ teaNamePoints: 124 }))).toEqual(NO_HITS);
    });

    it("hits above the threshold", () => {
      expect(toGuessHits(points({ teaNamePoints: 200 })).teaName).toBe(true);
    });
  });

  describe("tea type", () => {
    it("hits with exactly 100", () => {
      expect(toGuessHits(points({ teaTypePoints: 100 }))).toEqual({ ...NO_HITS, teaType: true });
    });

    it("misses with 99", () => {
      expect(toGuessHits(points({ teaTypePoints: 99 }))).toEqual(NO_HITS);
    });
  });

  describe("ingredients", () => {
    it("hits with exactly 125", () => {
      expect(toGuessHits(points({ ingredientsPoints: 125 }))).toEqual({ ...NO_HITS, ingredients: true });
    });

    it("misses with 124", () => {
      expect(toGuessHits(points({ ingredientsPoints: 124 }))).toEqual(NO_HITS);
    });

    it("hits above the threshold", () => {
      expect(toGuessHits(points({ ingredientsPoints: 250 })).ingredients).toBe(true);
    });
  });

  describe("person", () => {
    it("hits with exactly 200", () => {
      expect(toGuessHits(points({ personPoints: 200 }))).toEqual({ ...NO_HITS, person: true });
    });

    it("misses with 199", () => {
      expect(toGuessHits(points({ personPoints: 199 }))).toEqual(NO_HITS);
    });
  });

  it("judges each section on its own points, not on the others", () => {
    expect(
      toGuessHits(points({ ingredientsPoints: 124, personPoints: 200, teaNamePoints: 250, teaTypePoints: 99 })),
    ).toEqual({ ingredients: false, person: true, teaName: true, teaType: false });
    expect(
      toGuessHits(points({ ingredientsPoints: 125, personPoints: 199, teaNamePoints: 124, teaTypePoints: 100 })),
    ).toEqual({ ingredients: true, person: false, teaName: false, teaType: true });
  });

  it("does not let a null section hit even when the others do", () => {
    expect(
      toGuessHits(points({ ingredientsPoints: 250, personPoints: null, teaNamePoints: 250, teaTypePoints: 100 })),
    ).toEqual({ ingredients: true, person: false, teaName: true, teaType: true });
    expect(
      toGuessHits(points({ ingredientsPoints: null, personPoints: 200, teaNamePoints: null, teaTypePoints: null })),
    ).toEqual({ ...NO_HITS, person: true });
  });
});

describe("toTierThresholds", () => {
  it.each<[number, [number, number, number]]>([
    [25, [1, 9, 17]],
    [26, [1, 9, 18]],
    [24, [1, 8, 16]],
    [9, [1, 3, 6]],
    [6, [1, 2, 4]],
    [5, [1, 2, 4]],
    [4, [1, 2, 3]],
    [3, [1, 2, 3]],
    [2, [1, 2, 3]],
    [1, [1, 2, 3]],
    [0, [1, 2, 3]],
  ])("splits %i guessable days into thirds as %j", (guessableDays, expected) => {
    expect([...toTierThresholds("tea-type", guessableDays)]).toEqual(expected);
  });

  it.each([-1, -5])("falls back to 1, 2, 3 with %i guessable days", (guessableDays) => {
    expect([...toTierThresholds("tea-type", guessableDays)]).toEqual([1, 2, 3]);
  });

  it("gives three strictly increasing thresholds starting at 1 for every G from 0 to 60", () => {
    for (let guessableDays = 0; guessableDays <= 60; guessableDays++) {
      const thresholds = toTierThresholds("tea-type", guessableDays);
      expect(thresholds, `G = ${guessableDays}`).toHaveLength(3);
      expect(thresholds[0], `G = ${guessableDays}`).toBe(1);
      expect(thresholds[1], `G = ${guessableDays}`).toBeGreaterThan(thresholds[0]);
      expect(thresholds[2], `G = ${guessableDays}`).toBeGreaterThan(thresholds[1]);
    }
  });

  it("matches the thirds formula for every G from 0 to 60", () => {
    for (let guessableDays = 0; guessableDays <= 60; guessableDays++) {
      const second = Math.max(2, Math.ceil(guessableDays / 3));
      const third = Math.max(second + 1, Math.ceil((2 * guessableDays) / 3));
      expect([...toTierThresholds("tea-type", guessableDays)], `G = ${guessableDays}`).toEqual([1, second, third]);
    }
  });

  it.each(THIRDS_KEYS)("uses the thirds for %s", (key) => {
    expect([...toTierThresholds(key, 25)]).toEqual([1, 9, 17]);
    expect([...toTierThresholds(key, 26)]).toEqual([1, 9, 18]);
    expect([...toTierThresholds(key, 4)]).toEqual([1, 2, 3]);
  });

  it("gives tea-name 1, 3, 7 whatever G is", () => {
    for (const guessableDays of [0, 1, 4, 9, 25, 26, 60]) {
      expect([...toTierThresholds("tea-name", guessableDays)], `G = ${guessableDays}`).toEqual([1, 3, 7]);
    }
  });

  it("gives whole-tea, counted in points, 1, 401, 800 whatever G is", () => {
    for (const guessableDays of [0, 1, 4, 9, 25, 26, 60]) {
      expect([...toTierThresholds("whole-tea", guessableDays)], `G = ${guessableDays}`).toEqual([1, 401, 800]);
    }
  });

  it.each<BadgeKey>(["daily-leader", "story"])("gives %s 1, 2, 3 whatever G is", (key) => {
    for (const guessableDays of [0, 1, 4, 9, 25, 26, 60]) {
      expect([...toTierThresholds(key, guessableDays)], `G = ${guessableDays}`).toEqual([1, 2, 3]);
    }
  });

  it.each<BadgeKey>(["participant", "unguessed-tea"])("gives the single-tier %s [1] whatever G is", (key) => {
    for (const guessableDays of [0, 1, 4, 25, 26]) {
      expect([...toTierThresholds(key, guessableDays)], `G = ${guessableDays}`).toEqual([1]);
    }
  });
});

describe("toTier", () => {
  const thirdsOf25 = [1, 9, 17];

  it("is 0 with no progress", () => {
    expect(toTier(0, thirdsOf25)).toBe(0);
    expect(toTier(0, [1])).toBe(0);
    expect(toTier(0, [1, 3, 7])).toBe(0);
  });

  it("is 0 with negative progress", () => {
    expect(toTier(-1, thirdsOf25)).toBe(0);
  });

  it("is 0 with no thresholds", () => {
    expect(toTier(5, [])).toBe(0);
  });

  it("rises exactly at each threshold", () => {
    expect(toTier(1, thirdsOf25)).toBe(1);
    expect(toTier(8, thirdsOf25)).toBe(1);
    expect(toTier(9, thirdsOf25)).toBe(2);
    expect(toTier(16, thirdsOf25)).toBe(2);
    expect(toTier(17, thirdsOf25)).toBe(3);
  });

  it("stays at the last tier above the last threshold", () => {
    expect(toTier(25, thirdsOf25)).toBe(3);
    expect(toTier(100, thirdsOf25)).toBe(3);
  });

  it("stays at 1 above the only threshold of a single-tier badge", () => {
    expect(toTier(1, [1])).toBe(1);
    expect(toTier(5, [1])).toBe(1);
  });

  it.each([
    [1, 1],
    [2, 1],
    [3, 2],
    [6, 2],
    [7, 3],
    [8, 3],
  ])("gives progress %i tier %i with the fixed 1, 3, 7", (progress, tier) => {
    expect(toTier(progress, [1, 3, 7])).toBe(tier);
  });

  it.each([
    [0, 0],
    [1, 1],
    [400, 1],
    [401, 2],
    [799, 2],
    [800, 3],
    [1000, 3],
  ])("gives whole-tea %i points tier %i", (progress, tier) => {
    expect(toTier(progress, toTierThresholds("whole-tea", 25))).toBe(tier);
  });

  it("composes with toTierThresholds", () => {
    expect(toTier(2, toTierThresholds("tea-type", 4))).toBe(2);
    expect(toTier(3, toTierThresholds("tea-type", 4))).toBe(3);
    expect(toTier(3, toTierThresholds("tea-type", 5))).toBe(2);
    expect(toTier(4, toTierThresholds("tea-type", 5))).toBe(3);
  });

  it("returns a tier the type system knows", () => {
    expectTypeOf(toTier).returns.toEqualTypeOf<0 | BadgeTier>();
  });
});

describe("isBadgeKey", () => {
  it.each(CATALOGUE_2026)("accepts %s", (key) => {
    expect(isBadgeKey(key)).toBe(true);
  });

  it.each(["", "badge", "Participant", "PARTICIPANT", " participant", "tea_type", "whole tea"])(
    "rejects %j",
    (value) => {
      expect(isBadgeKey(value)).toBe(false);
    },
  );

  it("narrows a string to BadgeKey", () => {
    const value: string = "author";
    if (isBadgeKey(value)) {
      expectTypeOf(value).toEqualTypeOf<BadgeKey>();
    }
  });
});
