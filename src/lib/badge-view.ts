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
