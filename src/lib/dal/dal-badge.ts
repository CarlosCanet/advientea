import { EditionStatus, Prisma, UserBadge } from "@/generated/prisma/client";
import {
  BadgeAward,
  BadgeParticipation,
  BadgeSnapshot,
  BadgeUpdate,
  StoredBadge,
  toBadgeWrites,
} from "@/lib/badge-awards";
import { ConflictError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

/** First key of the advisory lock that serialises the badge recalculations of an edition; the second is the year. */
export const BADGE_LOCK_NAMESPACE = 7001;

/** The badge keys an edition has in the database, by key; empty when it has none. Texts and order live in code. */
export async function getBadges(year: number): Promise<Array<{ key: string }>> {
  return prisma.badge.findMany({ orderBy: { key: "asc" }, select: { key: true }, where: { year } });
}

/** The badges a user holds in an edition, by key. */
export async function getUserBadges(userId: string, year: number): Promise<Array<UserBadge>> {
  return prisma.userBadge.findMany({ orderBy: { badgeKey: "asc" }, where: { userId, year } });
}

const teaGuessForBadgesSelect = {
  createdAt: true,
  dayId: true,
  id: true,
  ingredientsAnsweredAt: true,
  ingredientsPoints: true,
  personPoints: true,
  points: true,
  teaNameAnsweredAt: true,
  teaNamePoints: true,
  teaTypeAnsweredAt: true,
  teaTypePoints: true,
  userId: true,
} satisfies Prisma.TeaGuessSelect;

// Only what HistorianTé reads of the story: its text, its video link and how many images it has, never the images.
const participationForBadgesSelect = {
  createdAt: true,
  dayId: true,
  id: true,
  tea: {
    select: {
      story: {
        select: {
          _count: { select: { images: true } },
          storyPart1: true,
          storyPart2: true,
          storyPart3: true,
          youtubeURL: true,
        },
      },
    },
  },
  userId: true,
} satisfies Prisma.ParticipationSelect;

type ParticipationForBadges = Prisma.ParticipationGetPayload<{ select: typeof participationForBadgesSelect }>;

function toBadgeParticipation({ createdAt, dayId, id, tea, userId }: ParticipationForBadges): BadgeParticipation {
  const story = tea?.story ?? null;
  return {
    createdAt,
    dayId,
    id,
    story: story && {
      imageCount: story._count.images,
      parts: [story.storyPart1, story.storyPart2, story.storyPart3],
      youtubeURL: story.youtubeURL,
    },
    userId,
  };
}

/**
 * Everything the badge rules read about an edition, or null when it does not exist: every stored attempt, not only
 * the latest, and the accounts that are enrolled or have guessed. Every read sees the same state (one repeatable
 * read transaction), so the calendar length and the enrolments agree even if someone enrols meanwhile.
 */
export async function getEditionBadgeSnapshot(year: number): Promise<BadgeSnapshot | null> {
  return prisma.$transaction(
    async (tx) => {
      const edition = await tx.edition.findUnique({
        select: { _count: { select: { participations: true } }, status: true, year: true },
        where: { year },
      });
      if (!edition) {
        return null;
      }
      // One after the other: the transaction holds a single connection.
      const days = await tx.day.findMany({ select: { dayNumber: true, id: true }, where: { year } });
      const participations = await tx.participation.findMany({ select: participationForBadgesSelect, where: { year } });
      const guesses = await tx.teaGuess.findMany({ select: teaGuessForBadgesSelect, where: { day: { year } } });
      const users = await tx.user.findMany({
        select: { id: true, role: true, username: true },
        where: { OR: [{ participations: { some: { year } } }, { guesses: { some: { day: { year } } } }] },
      });
      return {
        days,
        // As getEditionInfo: the calendar has as many days as enrolments, guests included.
        edition: { lastDayNumber: edition._count.participations, status: edition.status, year: edition.year },
        guesses,
        participations: participations.map(toBadgeParticipation),
        users,
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 5_000, timeout: 15_000 },
  );
}

const storedBadgeSelect = {
  badgeKey: true,
  progress: true,
  tier: true,
  tier1ReachedAt: true,
  tier2ReachedAt: true,
  tier3ReachedAt: true,
  userId: true,
} satisfies Prisma.UserBadgeSelect;

type UserBadgeForMerge = Prisma.UserBadgeGetPayload<{ select: typeof storedBadgeSelect }>;

function toStoredBadge(badge: UserBadgeForMerge): StoredBadge {
  return {
    badgeKey: badge.badgeKey,
    progress: badge.progress,
    tier: badge.tier,
    tierReachedAt: [badge.tier1ReachedAt, badge.tier2ReachedAt, badge.tier3ReachedAt],
    userId: badge.userId,
  };
}

/** The three date columns from one date per tier, the first at index 0; a missing one is null. */
function toTierDateColumns(
  tierReachedAt: ReadonlyArray<Date | null>,
): Pick<UserBadge, "tier1ReachedAt" | "tier2ReachedAt" | "tier3ReachedAt"> {
  return {
    tier1ReachedAt: tierReachedAt[0] ?? null,
    tier2ReachedAt: tierReachedAt[1] ?? null,
    tier3ReachedAt: tierReachedAt[2] ?? null,
  };
}

const RECALCULATION_RUNNING = "Ya hay un recálculo de logros en marcha. Espera unos segundos y vuelve a intentarlo.";
const DATA_CHANGED = "Los datos han cambiado durante el recálculo. Vuelve a intentarlo.";

/**
 * Every update in one statement, so a recalculation that touches hundreds of rows stays one round trip. A row that
 * no longer exists (its account deleted between the read and this write) updates nothing and the whole save is
 * refused, as a missing row was before.
 */
async function updateUserBadges(
  tx: Prisma.TransactionClient,
  year: number,
  updates: ReadonlyArray<BadgeUpdate>,
): Promise<void> {
  // Dates go as ISO text: cast to timestamp(3) they keep their UTC wall clock, as Prisma stores them.
  const toTimestampTexts = (index: 0 | 1 | 2) =>
    updates.map((update) => update.tierReachedAt[index]?.toISOString() ?? null);
  const updated = await tx.$executeRaw`
    UPDATE "UserBadge" AS "badge" SET
      "progress" = "row"."progress",
      "tier" = "row"."tier",
      "tier1ReachedAt" = "row"."tier1ReachedAt",
      "tier2ReachedAt" = "row"."tier2ReachedAt",
      "tier3ReachedAt" = "row"."tier3ReachedAt",
      "updatedAt" = ${new Date().toISOString()}::timestamp(3)
    FROM unnest(
      ${updates.map((update) => update.userId)}::text[],
      ${updates.map((update) => update.badgeKey)}::text[],
      ${updates.map((update) => update.progress)}::int[],
      ${updates.map((update) => update.tier)}::int[],
      ${toTimestampTexts(0)}::timestamp(3)[],
      ${toTimestampTexts(1)}::timestamp(3)[],
      ${toTimestampTexts(2)}::timestamp(3)[]
    ) AS "row"("userId", "badgeKey", "progress", "tier", "tier1ReachedAt", "tier2ReachedAt", "tier3ReachedAt")
    WHERE "badge"."userId" = "row"."userId" AND "badge"."year" = ${year} AND "badge"."badgeKey" = "row"."badgeKey"
  `;
  if (updated !== updates.length) {
    throw new ConflictError(DATA_CHANGED);
  }
}

export type SavedBadgeAwards = { created: number; raised: number; updated: number };

/**
 * Merges the badges calculated for an edition into the stored ones in one transaction: tier and progress only go
 * up, tier dates follow `toBadgeWrites`, nothing is deleted, and either every write lands or none. Two calls for the
 * same edition never overlap: the second finds the advisory lock taken and is refused instead of waiting. The only
 * game row locked is the edition's, FOR SHARE: an edition that no longer exists or is no longer active is refused and nothing is written.
 */
export async function saveBadgeAwards(
  year: number,
  awards: ReadonlyArray<BadgeAward>,
  now: Date,
): Promise<SavedBadgeAwards> {
  try {
    return await prisma.$transaction(
      async (tx) => {
        const lock = await tx.$queryRaw<Array<{ locked: boolean }>>`
          SELECT pg_try_advisory_xact_lock(${BADGE_LOCK_NAMESPACE}::int, ${year}::int) AS "locked"
        `;
        if (!lock[0]?.locked) {
          throw new ConflictError(RECALCULATION_RUNNING);
        }
        // FOR SHARE: a status change made meanwhile waits for this transaction to end, or this one sees it.
        const edition = await tx.$queryRaw<Array<{ status: EditionStatus }>>`
          SELECT "status" FROM "Edition" WHERE "year" = ${year} FOR SHARE
        `;
        if (edition[0]?.status !== EditionStatus.ACTIVE) {
          throw new ConflictError(
            `La edición ${year} no está activa: los logros solo se conceden con la edición en marcha.`,
          );
        }
        const stored = await tx.userBadge.findMany({ select: storedBadgeSelect, where: { year } });
        const { creates, updates } = toBadgeWrites(stored.map(toStoredBadge), awards);
        if (creates.length > 0) {
          await tx.userBadge.createMany({
            data: creates.map((award) => ({
              awardedAt: now,
              badgeKey: award.badgeKey,
              progress: award.progress,
              tier: award.tier,
              ...toTierDateColumns(award.tierReachedAt),
              userId: award.userId,
              year,
            })),
          });
        }
        if (updates.length > 0) {
          await updateUserBadges(tx, year, updates);
        }
        return {
          created: creates.length,
          raised: updates.filter((update) => update.isTierRaised).length,
          updated: updates.length,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, maxWait: 5_000, timeout: 15_000 },
    );
  } catch (error) {
    // P2003: an account deleted since the snapshot, a missing edition or a key outside the year's catalogue.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      throw new ConflictError(DATA_CHANGED);
    }
    throw error;
  }
}

/**
 * Marks the tier a user's badge has right now as seen, in one statement so that it never lowers `seenTier`. Without
 * a row it does nothing. A recalculation that raises the tier between opening the badge and this call gets the new
 * tier marked as seen too; accepted.
 */
export async function markBadgeSeen(userId: string, year: number, badgeKey: string): Promise<void> {
  await prisma.$executeRaw`
    UPDATE "UserBadge" SET "seenTier" = "tier"
    WHERE "userId" = ${userId} AND "year" = ${year} AND "badgeKey" = ${badgeKey} AND "seenTier" < "tier"
  `;
}
