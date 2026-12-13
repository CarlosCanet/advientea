import type { BadgeCatalogueEntry } from "@/lib/badge-catalogue";

import { type BadgeKey, type BadgeTier, isBadgeKey, toTierThresholds } from "@/lib/badge-rules";

export interface BadgeProgress {
  description: string;
  /** Earned, and the viewer has not opened its current tier yet. */
  isUnseen: boolean;
  key: BadgeKey;
  name: string;
  /**
   * Days counted so far (1 for an earned single-tier badge; the best tea points for InTéligenTé, the story's level for
   * HistorianTé); 0 when not earned.
   */
  progress: number;
  /** One threshold per tier, ascending, for this person and edition: [1], or for example [1, 9, 17]. */
  thresholds: ReadonlyArray<number>;
  /** 0 when not earned. */
  tier: 0 | BadgeTier;
  /** When the current tier was reached; null when not earned. */
  tierReachedAt: Date | null;
}

export interface BadgeProgressInput {
  /** The edition's catalogue, already in page order. */
  badges: ReadonlyArray<BadgeCatalogueEntry>;
  guessableDays: number;
  userBadges: ReadonlyArray<{
    badgeKey: string;
    progress: number;
    seenTier: number;
    tier: number;
    tierReachedAt: Date;
  }>;
}

export function toBadgeProgress(input: BadgeProgressInput): Array<BadgeProgress> {
  const userBadgeByKey = new Map(input.userBadges.map((userBadge) => [userBadge.badgeKey, userBadge]));
  // A key the rules do not know cannot be drawn or given thresholds, whatever the caller's types claim.
  const badges = input.badges.filter((badge) => isBadgeKey(badge.key));
  return badges.map(({ description, key, name }) => {
    const userBadge = userBadgeByKey.get(key);
    const tier = userBadge ? toClampedTier(userBadge.tier) : 0;
    return {
      description,
      isUnseen: userBadge !== undefined && tier >= 1 && userBadge.seenTier < tier,
      key,
      name,
      progress: userBadge?.progress ?? 0,
      thresholds: toTierThresholds(key, input.guessableDays),
      tier,
      tierReachedAt: userBadge?.tierReachedAt ?? null,
    };
  });
}

function toClampedTier(tier: number): BadgeTier {
  return Math.min(3, Math.max(1, tier)) as BadgeTier;
}

/** How `BadgeCake` draws a badge: an earned single-tier badge is drawn as tier 3, without teapots. */
export function toBadgeCakeProps(badge: Pick<BadgeProgress, "thresholds" | "tier">): {
  pipCount: 0 | 3;
  state: 1 | 2 | 3 | "locked";
} {
  const isSingleTier = badge.thresholds.length === 1;
  const pipCount = isSingleTier ? 0 : 3;
  if (badge.tier === 0) {
    return { pipCount, state: "locked" };
  }
  return { pipCount, state: isSingleTier ? 3 : badge.tier };
}

export type BadgeMeasure = "days" | "points" | "single" | "story";

/** What a badge's thresholds count: days, a day's points (InTéligenTé), the story's level, or nothing (one tier). */
export function toBadgeMeasure(badge: Pick<BadgeProgress, "key" | "thresholds">): BadgeMeasure {
  if (badge.thresholds.length === 1) {
    return "single";
  }
  if (badge.key === "whole-tea") {
    return "points";
  }
  if (badge.key === "story") {
    return "story";
  }
  return "days";
}

const STORY_STEP_LABELS: Record<BadgeTier, string> = {
  1: "Algo de historia",
  2: "Con imagen o vídeo",
  3: "Tres partes, imagen y vídeo",
};

/** The label under one step of the detail's ladder. */
export function toTierStepLabel(badge: Pick<BadgeProgress, "key" | "thresholds">, tier: BadgeTier): string {
  const measure = toBadgeMeasure(badge);
  if (measure === "single") {
    return "";
  }
  if (measure === "story") {
    return STORY_STEP_LABELS[tier];
  }
  const threshold = badge.thresholds[tier - 1];
  return `${threshold} ${toUnitWord(measure, threshold)}`;
}

/** The detail's bold line: how far the badge has got and what the next tier needs; null when there is no count. */
export function toProgressLine(badge: Pick<BadgeProgress, "key" | "progress" | "thresholds" | "tier">): null | string {
  const measure = toBadgeMeasure(badge);
  if (measure === "single" || measure === "story") {
    return null;
  }
  const { progress, tier } = badge;
  const soFar =
    measure === "points"
      ? `Tu mejor día: ${progress} ${toUnitWord(measure, progress)}.`
      : `Llevas ${progress} ${toUnitWord(measure, progress)}.`;
  if (tier === 3) {
    return `${soFar} Nivel máximo.`;
  }
  const next = tier + 1;
  const missing = Math.max(1, badge.thresholds[tier] - progress);
  const verb = missing === 1 ? "falta" : "faltan";
  if (progress === 0) {
    return `Te ${verb} ${missing} ${toUnitWord(measure, missing)} para el nivel ${next}.`;
  }
  return `${soFar} Te ${verb} ${missing} para el nivel ${next}.`;
}

const MADRID_DAY_MONTH = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", timeZone: "Europe/Madrid" });

const COUNTS_AT_NAMES_REVEAL = "Cuenta al revelarse los nombres, el último día.";
const COUNTS_AT_EDITION_START = "Cuenta al empezar la edición.";
const COUNTS_AT_TEA_REVEAL = "Cuenta cada día a las 20:00, al revelarse el té.";

const COUNTS_WHEN: Partial<Record<BadgeKey, string>> = {
  author: COUNTS_AT_NAMES_REVEAL,
  participant: COUNTS_AT_EDITION_START,
  story: COUNTS_AT_NAMES_REVEAL,
  "unguessed-tea": COUNTS_AT_NAMES_REVEAL,
};

/** The detail's grey line: since when the badge holds its tier, if earned, and when it is counted. */
export function toStatusLine(badge: Pick<BadgeProgress, "key" | "thresholds" | "tier" | "tierReachedAt">): string {
  const countsWhen = COUNTS_WHEN[badge.key] ?? COUNTS_AT_TEA_REVEAL;
  if (badge.tier === 0 || badge.tierReachedAt === null) {
    return countsWhen;
  }
  const date = MADRID_DAY_MONTH.format(badge.tierReachedAt);
  const since = badge.thresholds.length === 1 ? `Conseguido el ${date}.` : `Nivel ${badge.tier} desde el ${date}.`;
  return `${since} ${countsWhen}`;
}

/** The accessible name of a badge on the shelf. */
export function toBadgeButtonLabel(badge: Pick<BadgeProgress, "isUnseen" | "name" | "thresholds" | "tier">): string {
  const state = toBadgeStateLabel(badge);
  return badge.isUnseen ? `${badge.name}: ${state}, nuevo` : `${badge.name}: ${state}`;
}

function toBadgeStateLabel(badge: Pick<BadgeProgress, "thresholds" | "tier">): string {
  if (badge.tier === 0) {
    return "sin conseguir";
  }
  return badge.thresholds.length === 1 ? "conseguido" : `nivel ${badge.tier} de 3`;
}

function toUnitWord(measure: "days" | "points", count: number): string {
  if (measure === "points") {
    return count === 1 ? "punto" : "puntos";
  }
  return count === 1 ? "día" : "días";
}
