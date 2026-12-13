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
  badges: ReadonlyArray<{ description: string; key: string; name: string; order: number }>;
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
  const badges = input.badges.toSorted((first, second) => first.order - second.order);
  const progresses: Array<BadgeProgress> = [];
  for (const badge of badges) {
    const { key } = badge;
    if (!isBadgeKey(key)) {
      continue;
    }
    const userBadge = userBadgeByKey.get(key);
    const tier = userBadge ? toClampedTier(userBadge.tier) : 0;
    progresses.push({
      description: badge.description,
      isUnseen: userBadge !== undefined && tier >= 1 && userBadge.seenTier < tier,
      key,
      name: badge.name,
      progress: userBadge?.progress ?? 0,
      thresholds: toTierThresholds(key, input.guessableDays),
      tier,
      tierReachedAt: userBadge?.tierReachedAt ?? null,
    });
  }
  return progresses;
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
