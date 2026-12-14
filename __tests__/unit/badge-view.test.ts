import { describe, expect, it } from "vitest";

import type { BadgeCatalogueEntry } from "@/lib/badge-catalogue";
import type { BadgeKey } from "@/lib/badge-rules";

import { type BadgeProgress, toBadgeCakeProps, toBadgeProgress } from "@/lib/badge-view";

interface UserBadgeRow {
  badgeKey: string;
  progress: number;
  seenTier: number;
  tier: number;
  tier1ReachedAt: Date | null;
  tier2ReachedAt: Date | null;
  tier3ReachedAt: Date | null;
}

const CATALOGUE_2026: ReadonlyArray<BadgeCatalogueEntry> = [
  { description: "Té inscribisTé en la edición", key: "participant", name: "ParticipanTé" },
  { description: "ContasTé la historia de tu Té", key: "story", name: "HistorianTé" },
  { description: "InTéntasTé adivinar", key: "guess-days", name: "AdivinanTé" },
  { description: "AcertasTé el tipo de té", key: "tea-type", name: "InfusanTé" },
  { description: "AcertasTé el nombre del té", key: "tea-name", name: "NombranTé" },
  { description: "AcertasTé ingredienTés", key: "ingredients", name: "IngredianTé" },
  { description: "AcertasTé algo del Té antes de las 13:00 h", key: "early-guess", name: "MadruganTé" },
  { description: "AcertasTé algo del Té en los últimos 15 minutos", key: "late-guess", name: "ApuranTé" },
  { description: "Tu mejor día en puntos del Té", key: "whole-tea", name: "InTéligenTé" },
  { description: "AcertasTé quién era le ProponenTé", key: "author", name: "DeTéctive" },
  { description: "EncabezasTé el ranking del día", key: "daily-leader", name: "Tétera" },
  { description: "Nadie acertó nada de tu Té", key: "unguessed-tea", name: "PaqueTé" },
];

const KEYS_IN_ORDER: ReadonlyArray<BadgeKey> = [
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
const FIXED_1_2_3_KEYS: ReadonlyArray<BadgeKey> = ["daily-leader", "story"];
const SINGLE_TIER_KEYS: ReadonlyArray<BadgeKey> = ["participant", "unguessed-tea"];

const REACHED_AT = new Date(Date.UTC(2026, 11, 5, 19, 0, 0));

function userBadge(badgeKey: string, overrides: Partial<Omit<UserBadgeRow, "badgeKey">> = {}): UserBadgeRow {
  return {
    progress: 1,
    seenTier: 0,
    tier: 1,
    tier1ReachedAt: REACHED_AT,
    tier2ReachedAt: null,
    tier3ReachedAt: null,
    ...overrides,
    badgeKey,
  };
}

function shuffled(rows: ReadonlyArray<BadgeCatalogueEntry>): Array<BadgeCatalogueEntry> {
  // A fixed permutation, so the test is deterministic and the input is clearly out of order.
  const permutation = [7, 2, 11, 9, 0, 5, 10, 3, 8, 1, 6, 4];
  return permutation.map((index) => rows[index]);
}

function byKey(progress: ReadonlyArray<BadgeProgress>, key: BadgeKey): BadgeProgress {
  const found = progress.find((badge) => badge.key === key);
  if (!found) {
    throw new Error(`missing badge ${key}`);
  }
  return found;
}

describe("toBadgeProgress", () => {
  it("returns the twelve badges in the order of the catalogue it is given", () => {
    const result = toBadgeProgress({ badges: CATALOGUE_2026, guessableDays: 25, userBadges: [] });

    expect(result.map((badge) => badge.key)).toEqual(KEYS_IN_ORDER);
  });

  it("keeps the order it is given and sorts nothing, even when the entries arrive shuffled", () => {
    const badges = shuffled(CATALOGUE_2026);

    const result = toBadgeProgress({ badges, guessableDays: 25, userBadges: [] });

    expect(result.map((badge) => badge.key)).toEqual(badges.map((badge) => badge.key));
  });

  it("returns only the entries it is given, in their order", () => {
    const badges: Array<BadgeCatalogueEntry> = [CATALOGUE_2026[9], CATALOGUE_2026[0], CATALOGUE_2026[3]];

    const result = toBadgeProgress({ badges, guessableDays: 25, userBadges: [] });

    expect(result.map((badge) => badge.key)).toEqual(["author", "participant", "tea-type"]);
  });

  it("copies name and description from the entry as they are", () => {
    const result = toBadgeProgress({ badges: CATALOGUE_2026, guessableDays: 25, userBadges: [] });

    for (const entry of CATALOGUE_2026) {
      const badge = byKey(result, entry.key);
      expect(badge.name).toBe(entry.name);
      expect(badge.description).toBe(entry.description);
    }
  });

  it("ignores an entry whose key is not a known badge key", () => {
    const badges = [
      ...CATALOGUE_2026,
      { description: "Ya no existe", key: "retired-badge", name: "RetiradoTé" },
      { description: "Vacía", key: "", name: "VacíoTé" },
    ] as unknown as ReadonlyArray<BadgeCatalogueEntry>;

    const result = toBadgeProgress({
      badges,
      guessableDays: 25,
      userBadges: [userBadge("retired-badge", { progress: 4, tier: 2 })],
    });

    expect(result.map((badge) => badge.key)).toEqual(KEYS_IN_ORDER);
  });

  it("ignores a user badge whose key is not among the entries", () => {
    const badges = CATALOGUE_2026.filter((row) => row.key !== "author");

    const result = toBadgeProgress({
      badges,
      guessableDays: 25,
      userBadges: [userBadge("author", { progress: 9, tier: 2 }), userBadge("unknown-key", { progress: 3, tier: 3 })],
    });

    expect(result).toHaveLength(11);
    expect(result.map((badge) => badge.key)).not.toContain("author");
    for (const badge of result) {
      expect(badge.tier).toBe(0);
      expect(badge.progress).toBe(0);
      expect(badge.tierReachedAt).toEqual(badge.thresholds.map(() => null));
    }
  });

  it("leaves a badge without a user row at tier 0, progress 0 and no date", () => {
    const result = toBadgeProgress({
      badges: CATALOGUE_2026,
      guessableDays: 25,
      userBadges: [userBadge("tea-type", { progress: 3, tier: 1 })],
    });

    const author = byKey(result, "author");
    expect(author.tier).toBe(0);
    expect(author.progress).toBe(0);
    expect(author.tierReachedAt).toEqual([null, null, null]);
    expect(byKey(result, "participant").tierReachedAt).toEqual([null]);
    expect(byKey(result, "unguessed-tea").tierReachedAt).toEqual([null]);
  });

  it("takes tier, progress and the date of each tier from the user row", () => {
    const secondTier = new Date(Date.UTC(2026, 11, 14, 19, 0, 5));

    const result = toBadgeProgress({
      badges: CATALOGUE_2026,
      guessableDays: 25,
      userBadges: [
        userBadge("tea-type", { progress: 11, tier: 2, tier1ReachedAt: REACHED_AT, tier2ReachedAt: secondTier }),
        userBadge("participant", { progress: 1, tier: 1, tier1ReachedAt: REACHED_AT }),
      ],
    });

    const teaType = byKey(result, "tea-type");
    expect(teaType.tier).toBe(2);
    expect(teaType.progress).toBe(11);
    expect(teaType.tierReachedAt).toEqual([REACHED_AT, secondTier, null]);

    const participant = byKey(result, "participant");
    expect(participant.tier).toBe(1);
    expect(participant.progress).toBe(1);
    expect(participant.tierReachedAt).toEqual([REACHED_AT]);
  });

  it("gives as many dates as thresholds: one for a single-tier badge, three for the rest", () => {
    const third = new Date(Date.UTC(2026, 11, 20, 19, 0, 0));

    const result = toBadgeProgress({
      badges: CATALOGUE_2026,
      guessableDays: 25,
      userBadges: [
        userBadge("whole-tea", {
          progress: 800,
          tier: 3,
          tier1ReachedAt: REACHED_AT,
          tier2ReachedAt: REACHED_AT,
          tier3ReachedAt: third,
        }),
        userBadge("unguessed-tea", { progress: 1, tier: 1, tier1ReachedAt: third }),
      ],
    });

    expect(byKey(result, "whole-tea").tierReachedAt).toEqual([REACHED_AT, REACHED_AT, third]);
    expect(byKey(result, "unguessed-tea").tierReachedAt).toEqual([third]);
    for (const badge of result) {
      expect(badge.tierReachedAt).toHaveLength(badge.thresholds.length);
    }
  });

  it("keeps a missing date of a reached tier as null", () => {
    const result = toBadgeProgress({
      badges: CATALOGUE_2026,
      guessableDays: 25,
      userBadges: [userBadge("guess-days", { progress: 9, tier: 2, tier1ReachedAt: null, tier2ReachedAt: REACHED_AT })],
    });

    expect(byKey(result, "guess-days").tierReachedAt).toEqual([null, REACHED_AT, null]);
  });

  it("matches user rows to badges by key, whatever order they arrive in", () => {
    const result = toBadgeProgress({
      badges: CATALOGUE_2026,
      guessableDays: 25,
      userBadges: [
        userBadge("daily-leader", { progress: 2, tier: 2 }),
        userBadge("guess-days", { progress: 17, tier: 3 }),
        userBadge("tea-name", { progress: 1, tier: 1 }),
      ],
    });

    expect(result.map((badge) => [badge.key, badge.tier, badge.progress])).toEqual([
      ["participant", 0, 0],
      ["story", 0, 0],
      ["guess-days", 3, 17],
      ["tea-type", 0, 0],
      ["tea-name", 1, 1],
      ["ingredients", 0, 0],
      ["early-guess", 0, 0],
      ["late-guess", 0, 0],
      ["whole-tea", 0, 0],
      ["author", 0, 0],
      ["daily-leader", 2, 2],
      ["unguessed-tea", 0, 0],
    ]);
  });

  it("clamps a stored tier above 3 down to 3", () => {
    const result = toBadgeProgress({
      badges: CATALOGUE_2026,
      guessableDays: 25,
      userBadges: [userBadge("tea-type", { progress: 25, tier: 4 }), userBadge("author", { progress: 25, tier: 99 })],
    });

    expect(byKey(result, "tea-type").tier).toBe(3);
    expect(byKey(result, "author").tier).toBe(3);
  });

  it("clamps a stored tier below 1 up to 1", () => {
    const result = toBadgeProgress({
      badges: CATALOGUE_2026,
      guessableDays: 25,
      userBadges: [userBadge("tea-type", { progress: 1, tier: 0 }), userBadge("author", { progress: 1, tier: -2 })],
    });

    expect(byKey(result, "tea-type").tier).toBe(1);
    expect(byKey(result, "author").tier).toBe(1);
  });

  describe("thresholds", () => {
    it.each(THIRDS_KEYS)("gives %s 1, 9 and 17 with 25 guessable days", (key) => {
      const result = toBadgeProgress({ badges: CATALOGUE_2026, guessableDays: 25, userBadges: [] });

      expect([...byKey(result, key).thresholds]).toEqual([1, 9, 17]);
    });

    it.each(THIRDS_KEYS)("gives %s 1, 9 and 18 with 26 guessable days", (key) => {
      const result = toBadgeProgress({ badges: CATALOGUE_2026, guessableDays: 26, userBadges: [] });

      expect([...byKey(result, key).thresholds]).toEqual([1, 9, 18]);
    });

    it("gives tea-name 1, 3 and 7 whatever the guessable days", () => {
      for (const guessableDays of [25, 26, 4]) {
        const result = toBadgeProgress({ badges: CATALOGUE_2026, guessableDays, userBadges: [] });

        expect([...byKey(result, "tea-name").thresholds]).toEqual([1, 3, 7]);
      }
    });

    it("gives whole-tea, counted in points, 1, 401 and 800 whatever the guessable days", () => {
      for (const guessableDays of [25, 26, 4]) {
        const result = toBadgeProgress({ badges: CATALOGUE_2026, guessableDays, userBadges: [] });

        expect([...byKey(result, "whole-tea").thresholds]).toEqual([1, 401, 800]);
      }
    });

    it.each(FIXED_1_2_3_KEYS)("gives %s 1, 2 and 3", (key) => {
      for (const guessableDays of [25, 26]) {
        const result = toBadgeProgress({ badges: CATALOGUE_2026, guessableDays, userBadges: [] });

        expect([...byKey(result, key).thresholds]).toEqual([1, 2, 3]);
      }
    });

    it.each(SINGLE_TIER_KEYS)("gives %s a single threshold of 1", (key) => {
      for (const guessableDays of [25, 26]) {
        const result = toBadgeProgress({ badges: CATALOGUE_2026, guessableDays, userBadges: [] });

        expect([...byKey(result, key).thresholds]).toEqual([1]);
      }
    });

    it("does not change the thresholds when the person has user rows", () => {
      const result = toBadgeProgress({
        badges: CATALOGUE_2026,
        guessableDays: 25,
        userBadges: [userBadge("tea-type", { progress: 10, tier: 2 })],
      });

      expect([...byKey(result, "tea-type").thresholds]).toEqual([1, 9, 17]);
    });
  });

  it("leaves everything at 0 without user badges, as someone outside the edition sees it", () => {
    const result = toBadgeProgress({ badges: CATALOGUE_2026, guessableDays: 25, userBadges: [] });

    expect(result).toHaveLength(12);
    for (const badge of result) {
      expect(badge.tier).toBe(0);
      expect(badge.progress).toBe(0);
      expect(badge.tierReachedAt).toEqual(badge.thresholds.map(() => null));
    }
  });

  describe("isUnseen", () => {
    it("marks an earned badge whose tier has never been opened", () => {
      const result = toBadgeProgress({
        badges: CATALOGUE_2026,
        guessableDays: 25,
        userBadges: [
          userBadge("participant", { seenTier: 0, tier: 1 }),
          userBadge("tea-type", { progress: 9, seenTier: 0, tier: 2 }),
        ],
      });

      expect(byKey(result, "participant").isUnseen).toBe(true);
      expect(byKey(result, "tea-type").isUnseen).toBe(true);
    });

    it("marks a badge that went up a tier since it was last opened", () => {
      const result = toBadgeProgress({
        badges: CATALOGUE_2026,
        guessableDays: 25,
        userBadges: [
          userBadge("tea-type", { progress: 9, seenTier: 1, tier: 2 }),
          userBadge("guess-days", { progress: 17, seenTier: 1, tier: 3 }),
          userBadge("author", { progress: 17, seenTier: 2, tier: 3 }),
        ],
      });

      expect(byKey(result, "tea-type").isUnseen).toBe(true);
      expect(byKey(result, "guess-days").isUnseen).toBe(true);
      expect(byKey(result, "author").isUnseen).toBe(true);
    });

    it("does not mark a badge whose current tier has been opened", () => {
      const result = toBadgeProgress({
        badges: CATALOGUE_2026,
        guessableDays: 25,
        userBadges: [
          userBadge("participant", { seenTier: 1, tier: 1 }),
          userBadge("tea-type", { progress: 9, seenTier: 2, tier: 2 }),
          userBadge("guess-days", { progress: 17, seenTier: 3, tier: 3 }),
        ],
      });

      expect(byKey(result, "participant").isUnseen).toBe(false);
      expect(byKey(result, "tea-type").isUnseen).toBe(false);
      expect(byKey(result, "guess-days").isUnseen).toBe(false);
    });

    it("does not mark a badge seen at a tier above the one it has", () => {
      const result = toBadgeProgress({
        badges: CATALOGUE_2026,
        guessableDays: 25,
        userBadges: [userBadge("tea-type", { progress: 9, seenTier: 3, tier: 2 })],
      });

      expect(byKey(result, "tea-type").isUnseen).toBe(false);
    });

    it("does not mark a badge without a user row", () => {
      const result = toBadgeProgress({
        badges: CATALOGUE_2026,
        guessableDays: 25,
        userBadges: [userBadge("tea-type", { progress: 9, seenTier: 0, tier: 2 })],
      });

      for (const badge of result.filter((candidate) => candidate.key !== "tea-type")) {
        expect(badge.isUnseen).toBe(false);
      }
    });

    it("marks nothing for someone with no user rows, as someone outside the edition sees it", () => {
      const result = toBadgeProgress({ badges: CATALOGUE_2026, guessableDays: 25, userBadges: [] });

      expect(result.map((badge) => badge.isUnseen)).toEqual(Array.from({ length: 12 }, () => false));
    });

    it("matches each row's seenTier to its own badge", () => {
      const result = toBadgeProgress({
        badges: CATALOGUE_2026,
        guessableDays: 25,
        userBadges: [
          userBadge("daily-leader", { progress: 2, seenTier: 2, tier: 2 }),
          userBadge("tea-name", { progress: 3, seenTier: 1, tier: 2 }),
        ],
      });

      expect(result.map((badge) => [badge.key, badge.isUnseen])).toEqual([
        ["participant", false],
        ["story", false],
        ["guess-days", false],
        ["tea-type", false],
        ["tea-name", true],
        ["ingredients", false],
        ["early-guess", false],
        ["late-guess", false],
        ["whole-tea", false],
        ["author", false],
        ["daily-leader", false],
        ["unguessed-tea", false],
      ]);
    });
  });

  it("returns an empty list when there are no badge rows", () => {
    expect(
      toBadgeProgress({ badges: [], guessableDays: 25, userBadges: [userBadge("participant", { tier: 1 })] }),
    ).toEqual([]);
  });
});

describe("toBadgeCakeProps", () => {
  it("draws a three-tier badge not yet earned as locked, with three teapots", () => {
    expect(toBadgeCakeProps({ thresholds: [1, 9, 17], tier: 0 })).toEqual({ pipCount: 3, state: "locked" });
  });

  it("draws a single-tier badge not yet earned as locked, without teapots", () => {
    expect(toBadgeCakeProps({ thresholds: [1], tier: 0 })).toEqual({ pipCount: 0, state: "locked" });
  });

  it.each([1, 2, 3] as const)("draws a three-tier badge at tier %i in that state, with three teapots", (tier) => {
    expect(toBadgeCakeProps({ thresholds: [1, 9, 17], tier })).toEqual({ pipCount: 3, state: tier });
  });

  it("draws fixed three-tier thresholds the same way", () => {
    expect(toBadgeCakeProps({ thresholds: [1, 3, 7], tier: 2 })).toEqual({ pipCount: 3, state: 2 });
    expect(toBadgeCakeProps({ thresholds: [1, 2, 3], tier: 1 })).toEqual({ pipCount: 3, state: 1 });
  });

  it("draws an earned single-tier badge as tier 3, without teapots", () => {
    expect(toBadgeCakeProps({ thresholds: [1], tier: 1 })).toEqual({ pipCount: 0, state: 3 });
  });

  it.each(["author", "unguessed-tea"] as const)(
    "draws %s without a user row as locked, like any other badge",
    (key) => {
      const result = toBadgeProgress({ badges: CATALOGUE_2026, guessableDays: 25, userBadges: [] });

      expect(toBadgeCakeProps(byKey(result, key)).state).toBe("locked");
    },
  );

  it("draws author without a user row with three teapots and unguessed-tea without any", () => {
    const result = toBadgeProgress({ badges: CATALOGUE_2026, guessableDays: 25, userBadges: [] });

    expect(toBadgeCakeProps(byKey(result, "author"))).toEqual({ pipCount: 3, state: "locked" });
    expect(toBadgeCakeProps(byKey(result, "unguessed-tea"))).toEqual({ pipCount: 0, state: "locked" });
  });
});
