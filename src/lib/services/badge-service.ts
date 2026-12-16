import { Edition, UserBadge } from "@/generated/prisma/client";
import { EditionStatus } from "@/generated/prisma/enums";
import { getDaySchedule, HOURS } from "@/lib/advientea-rules";
import { toEditionBadgeAwards } from "@/lib/badge-awards";
import { toEditionBadgeCatalogue } from "@/lib/badge-catalogue";
import { toEditionBadgeKeys } from "@/lib/badge-rules";
import { BadgeProgress, toBadgeProgress } from "@/lib/badge-view";
import {
  getAllEditions,
  getBadges,
  getEditionBadgeSnapshot,
  getEditionInfo,
  getParticipationByUserId,
  getUserBadges,
  markBadgeSeen as markStoredBadgeSeen,
  saveBadgeAwards,
  SavedBadgeAwards,
} from "@/lib/dal";
import { ConflictError } from "@/lib/errors";

import { getNow, toEditionDate, toMadridInstant } from "../advientea-time";
import { isEditionInsider, Viewer } from "./edition-access-service";

/**
 * Recalculates every badge of an edition and merges it into the stored ones: nothing ever goes down. Safe to repeat;
 * only an active edition with a catalogue is recalculated. Reporting a failure is the caller's job.
 */
export async function recalculateEditionBadges(year: number, now: Date = getNow()): Promise<SavedBadgeAwards> {
  if (toEditionBadgeKeys(year).length === 0) {
    throw new ConflictError(`La edición ${year} no tiene logros.`);
  }
  const snapshot = await getEditionBadgeSnapshot(year);
  if (!snapshot) {
    throw new ConflictError(`La edición ${year} no existe.`);
  }
  if (snapshot.edition.status !== EditionStatus.ACTIVE) {
    throw new ConflictError(`La edición ${year} no está activa: los logros solo se conceden con la edición en marcha.`);
  }
  return saveBadgeAwards(year, toEditionBadgeAwards(snapshot, now), now);
}

export interface BadgeSection {
  /** The edition's catalogue in its order, each with what the viewer has. */
  badges: Array<BadgeProgress>;
  /** How many of `badges` the viewer has earned (tier 1 or more). */
  earnedCount: number;
  /** True while the edition is running. */
  isActive: boolean;
  /** The edition is archived, or the names of its last day are out: nothing is counted any more. */
  isFinished: boolean;
  /** False for someone who does not play this edition: nothing is earned and the page says so once. */
  isInsider: boolean;
  /** The names of the last day are out; always true once the edition is archived. */
  isNameReleased: boolean;
  /** The names reveal of the last day. */
  lastRevealAt: Date;
  year: number;
}

/**
 * The viewer's own badges, one section per running or archived edition with badges in the database and a catalogue
 * in code, the latest first. Only reads, and only the viewer's rows: it never takes another user's id.
 */
export async function getBadgePage(viewer: Viewer, now: Date = getNow()): Promise<Array<BadgeSection>> {
  const editions = (await getAllEditions()).filter(
    (edition) => edition.status === EditionStatus.ACTIVE || edition.status === EditionStatus.ARCHIVED,
  );
  const sections = await Promise.all(editions.map((edition) => toBadgeSection(viewer, edition, now)));
  return sections.filter((section): section is BadgeSection => section !== null);
}

async function toBadgeSection(viewer: Viewer, edition: Edition, now: Date): Promise<BadgeSection | null> {
  const { year } = edition;
  const catalogue = toEditionBadgeCatalogue(year);
  if (!catalogue) {
    return null;
  }
  const storedKeys = new Set((await getBadges(year)).map((badge) => badge.key));
  if (storedKeys.size === 0) {
    return null;
  }
  // Only keys both sides know: the code gives the texts and the order, the database the keys awards can point to.
  const badges = catalogue.filter((entry) => storedKeys.has(entry.key));
  const [isInsider, editionInfo] = await Promise.all([isEditionInsider(viewer, year), getEditionInfo(year)]);
  const lastDayNumber = editionInfo.lastDayNumber;
  // An outsider sees the thresholds of a participant with a day of their own, the usual case.
  let guessableDays = lastDayNumber - 1;
  let userBadges: Array<UserBadge> = [];
  if (isInsider) {
    const [participation, storedBadges] = await Promise.all([
      getParticipationByUserId(viewer.userId, year),
      getUserBadges(viewer.userId, year),
    ]);
    const ownDayNumber = participation?.day?.dayNumber;
    const hasOwnDay = ownDayNumber !== undefined && ownDayNumber >= 1 && ownDayNumber <= lastDayNumber;
    guessableDays = hasOwnDay ? lastDayNumber - 1 : lastDayNumber;
    userBadges = storedBadges;
  }
  const progresses = toBadgeProgress({ badges, guessableDays, userBadges });
  const isNameReleased = getDaySchedule(lastDayNumber, editionInfo, now).isPersonNameReleased;
  return {
    badges: progresses,
    earnedCount: progresses.filter((badge) => badge.tier >= 1).length,
    isActive: edition.status === EditionStatus.ACTIVE,
    isFinished: edition.status === EditionStatus.ARCHIVED || isNameReleased,
    isInsider,
    isNameReleased,
    lastRevealAt: toMadridInstant(toEditionDate(year, lastDayNumber), HOURS.NAME),
    year,
  };
}

/** Marks the viewer's own badge as seen at its current tier. Only the viewer's id reaches the DAL. */
export async function markBadgeSeen(viewer: Viewer, year: number, badgeKey: string): Promise<void> {
  await markStoredBadgeSeen(viewer.userId, year, badgeKey);
}
