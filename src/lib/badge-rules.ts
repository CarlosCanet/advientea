import { INGREDIENTS_POINTS, PERSON_POINTS, TEA_NAME_POINTS, TEA_TYPE_POINTS } from "@/lib/tea-guess-scoring";

export const BADGE_KEYS = [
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
] as const;
export type BadgeKey = (typeof BADGE_KEYS)[number];
export type BadgeTier = 1 | 2 | 3;

/** The badges of each edition, in display order; an edition missing here has none. */
export const EDITION_BADGE_KEYS: Readonly<Record<number, ReadonlyArray<BadgeKey>>> = {
  2026: BADGE_KEYS,
};

const NO_BADGE_KEYS: ReadonlyArray<BadgeKey> = [];

export function toEditionBadgeKeys(year: number): ReadonlyArray<BadgeKey> {
  return EDITION_BADGE_KEYS[year] ?? NO_BADGE_KEYS;
}

export interface BadgeRule {
  /** One threshold per tier, or "thirds": 1, a third and two thirds of the days the person can guess. */
  thresholds: "thirds" | ReadonlyArray<number>;
  /** True for the badges that say something about who wrote a day: nothing before the names are out. */
  waitsForNames: boolean;
}

export const BADGE_RULES: Record<BadgeKey, BadgeRule> = {
  author: { thresholds: "thirds", waitsForNames: true },
  "daily-leader": { thresholds: [1, 2, 3], waitsForNames: false },
  "early-guess": { thresholds: "thirds", waitsForNames: false },
  "guess-days": { thresholds: "thirds", waitsForNames: false },
  ingredients: { thresholds: "thirds", waitsForNames: false },
  "late-guess": { thresholds: "thirds", waitsForNames: false },
  participant: { thresholds: [1], waitsForNames: false },
  story: { thresholds: [1, 2, 3], waitsForNames: true },
  "tea-name": { thresholds: [1, 3, 7], waitsForNames: false },
  "tea-type": { thresholds: "thirds", waitsForNames: false },
  "unguessed-tea": { thresholds: [1], waitsForNames: true },
  // Tea points of the best counted guess, not days: any point, past half of the 800 possible, all 800.
  "whole-tea": { thresholds: [1, 401, 800], waitsForNames: false },
};

// Name and ingredients score partial credit, so a hit is half of their maximum; type and person score all or nothing.
export const NAME_HIT_MIN_POINTS = TEA_NAME_POINTS / 2;
export const INGREDIENTS_HIT_MIN_POINTS = INGREDIENTS_POINTS / 2;

/** Madrid time from which a tea hit counts for ApuranTé: the last quarter of an hour before the tea closes at 20:00. */
export const LATE_GUESS_FROM = { hour: 19, minute: 45 } as const;

export function isBadgeKey(value: string): value is BadgeKey {
  return (BADGE_KEYS as ReadonlyArray<string>).includes(value);
}

export interface SectionPoints {
  ingredientsPoints: null | number;
  personPoints: null | number;
  teaNamePoints: null | number;
  teaTypePoints: null | number;
}

export interface GuessHits {
  ingredients: boolean;
  person: boolean;
  teaName: boolean;
  teaType: boolean;
}

export function toGuessHits(points: SectionPoints): GuessHits {
  return {
    ingredients: isAtLeast(points.ingredientsPoints, INGREDIENTS_HIT_MIN_POINTS),
    person: isAtLeast(points.personPoints, PERSON_POINTS),
    teaName: isAtLeast(points.teaNamePoints, NAME_HIT_MIN_POINTS),
    teaType: isAtLeast(points.teaTypePoints, TEA_TYPE_POINTS),
  };
}

function isAtLeast(points: null | number, minimum: number): boolean {
  return points !== null && points >= minimum;
}

/** One threshold per tier, ascending: [1] for a single-tier badge, three numbers otherwise. */
export function toTierThresholds(key: BadgeKey, guessableDays: number): ReadonlyArray<number> {
  const { thresholds } = BADGE_RULES[key];
  if (thresholds !== "thirds") {
    return thresholds;
  }
  // The floors keep the tiers strictly ascending when there are few days to guess.
  const second = Math.max(2, Math.ceil(guessableDays / 3));
  const third = Math.max(second + 1, Math.ceil((2 * guessableDays) / 3));
  return [1, second, third];
}

/** How many thresholds `progress` reaches: 0 when none. */
export function toTier(progress: number, thresholds: ReadonlyArray<number>): 0 | BadgeTier {
  return thresholds.filter((threshold) => threshold <= progress).length as 0 | BadgeTier;
}
