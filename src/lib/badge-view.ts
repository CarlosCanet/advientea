import type { BadgeCatalogueEntry } from "@/lib/badge-catalogue";

import { HOURS, toHourText } from "@/lib/advientea-rules";
import { BADGE_RULES, type BadgeKey, type BadgeTier, isBadgeKey, toTierThresholds } from "@/lib/badge-rules";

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
  /** When each tier was reached, one per threshold, the first at index 0; null for a tier not reached. */
  tierReachedAt: ReadonlyArray<Date | null>;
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
    tier1ReachedAt: Date | null;
    tier2ReachedAt: Date | null;
    tier3ReachedAt: Date | null;
  }>;
}

export function toBadgeProgress(input: BadgeProgressInput): Array<BadgeProgress> {
  const userBadgeByKey = new Map(input.userBadges.map((userBadge) => [userBadge.badgeKey, userBadge]));
  // A key the rules do not know cannot be drawn or given thresholds, whatever the caller's types claim.
  const badges = input.badges.filter((badge) => isBadgeKey(badge.key));
  return badges.map(({ description, key, name }) => {
    const userBadge = userBadgeByKey.get(key);
    const tier = userBadge ? toClampedTier(userBadge.tier) : 0;
    const thresholds = toTierThresholds(key, input.guessableDays);
    const storedDates = userBadge
      ? [userBadge.tier1ReachedAt, userBadge.tier2ReachedAt, userBadge.tier3ReachedAt]
      : [null, null, null];
    return {
      description,
      isUnseen: userBadge !== undefined && tier >= 1 && userBadge.seenTier < tier,
      key,
      name,
      progress: userBadge?.progress ?? 0,
      thresholds,
      tier,
      tierReachedAt: thresholds.map((_, index) => (index < tier ? storedDates[index] : null)),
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

/** What the detail knows about the edition and the viewer, besides the badge. */
export interface BadgeViewContext {
  /** The edition is archived, or the names of its last day are out. */
  isFinished: boolean;
  /** The viewer plays the edition. */
  isInsider: boolean;
  /** The names of the last day are out; always true once the edition is archived. */
  isNameReleased: boolean;
  /** The names reveal of the last day. */
  lastRevealAt: Date;
}

const STORY_STEP_LABELS: Record<BadgeTier, string> = {
  1: "algo de historia",
  2: "texto con imagen o vídeo",
  3: "tres partes, imagen y vídeo",
};

/** What a tier asks for, shown after «Nivel k»; empty for a single-tier badge, whose row says only «Nivel 1». */
export function toTierStepLabel(badge: Pick<BadgeProgress, "key" | "thresholds">, tier: BadgeTier): string {
  const measure = toBadgeMeasure(badge);
  if (measure === "single") {
    return "";
  }
  if (measure === "story") {
    return STORY_STEP_LABELS[tier];
  }
  const threshold = badge.thresholds[tier - 1];
  const amount = `${threshold} ${toUnitWord(measure, threshold)}`;
  return measure === "points" ? `${amount} en un día` : amount;
}

const MADRID_DATE = new Intl.DateTimeFormat("es-ES", {
  day: "2-digit",
  month: "2-digit",
  timeZone: "Europe/Madrid",
  year: "numeric",
});

/** A tier's date as the detail shows it, in Madrid: "09/12/2026". */
export function toTierDateText(date: Date): string {
  return MADRID_DATE.format(date);
}

/** The figure in the detail's header: what the viewer has so far, with its unit and what a screen reader hears first. */
export interface BadgeTally {
  /** Read only by screen readers, before the value: "Llevas " or "Tu mejor día: ". */
  lead: string;
  unit: string;
  value: number;
}

/**
 * The header's figure, for a player and a badge counted in days or points; none for a ★ badge before the names
 * reveal, when nothing is counted yet.
 */
export function toBadgeTally(
  badge: Pick<BadgeProgress, "key" | "progress" | "thresholds">,
  context: Pick<BadgeViewContext, "isInsider" | "isNameReleased">,
): BadgeTally | null {
  const measure = toBadgeMeasure(badge);
  if (!context.isInsider || (measure !== "days" && measure !== "points") || isAwaitingNames(badge, context)) {
    return null;
  }
  return {
    lead: measure === "points" ? "Tu mejor día: " : "Llevas ",
    unit: toUnitWord(measure, badge.progress),
    value: badge.progress,
  };
}

/** The tier a player is working towards, with how far along they are and what is missing. */
export interface NextTier {
  /** Progress over the tier's threshold, from 0 to 1. */
  fraction: number;
  /** "Falta 1 día", "Faltan 138 puntos". */
  missingText: string;
  tier: BadgeTier;
}

/**
 * The next tier while the edition runs, for a player and a badge counted every day in days or points; none at the
 * top tier or for a ★ badge, which is counted only once.
 */
export function toNextTier(
  badge: Pick<BadgeProgress, "key" | "progress" | "thresholds" | "tier">,
  context: Pick<BadgeViewContext, "isFinished" | "isInsider">,
): NextTier | null {
  const measure = toBadgeMeasure(badge);
  if (
    !context.isInsider ||
    context.isFinished ||
    (measure !== "days" && measure !== "points") ||
    BADGE_RULES[badge.key].waitsForNames ||
    badge.tier === 3
  ) {
    return null;
  }
  const tier = (badge.tier + 1) as BadgeTier;
  const threshold = badge.thresholds[tier - 1];
  const missing = Math.max(1, threshold - badge.progress);
  return {
    fraction: Math.min(1, Math.max(0, badge.progress / threshold)),
    missingText: `${missing === 1 ? "Falta" : "Faltan"} ${missing} ${toUnitWord(measure, missing)}`,
    tier,
  };
}

const MADRID_DAY_MONTH = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", timeZone: "Europe/Madrid" });

/** When the badge is counted, for a player: the line by the clock at the foot of the detail. */
export function toClockLine(
  badge: Pick<BadgeProgress, "key">,
  context: Pick<BadgeViewContext, "isFinished" | "isInsider" | "lastRevealAt">,
): null | string {
  if (!context.isInsider) {
    return null;
  }
  const lastReveal = `${MADRID_DAY_MONTH.format(context.lastRevealAt)} a las ${toHourText(HOURS.NAME)}`;
  if (context.isFinished) {
    return `Se actualizó por última vez el ${lastReveal}.`;
  }
  if (badge.key === "participant") {
    return "Se actualiza al empezar la edición.";
  }
  if (BADGE_RULES[badge.key].waitsForNames) {
    return `Se actualiza el ${lastReveal}.`;
  }
  return `Se actualiza cada día a las ${toHourText(HOURS.TEA)}.`;
}

/** A ★ badge, counted only at the names reveal, before it. */
function isAwaitingNames(
  badge: Pick<BadgeProgress, "key">,
  context: Pick<BadgeViewContext, "isNameReleased">,
): boolean {
  return BADGE_RULES[badge.key].waitsForNames && !context.isNameReleased;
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
