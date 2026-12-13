import { EditionStatus, Role } from "@/generated/prisma/enums";
import { EditionInfo, getDaySchedule, HOURS } from "@/lib/advientea-rules";
import { toDateNumber, toEditionDate, toMadridDateTime, toMadridInstant } from "@/lib/advientea-time";
import {
  BADGE_RULES,
  BadgeKey,
  BadgeTier,
  GuessHits,
  LATE_GUESS_FROM,
  toEditionBadgeKeys,
  toGuessHits,
  toTier,
  toTierThresholds,
} from "@/lib/badge-rules";

export interface BadgeDay {
  dayNumber: number;
  id: string;
}

/** What HistorianTé reads of a participation's story: its three parts, its video link and how many images it has. */
export interface BadgeStory {
  imageCount: number;
  parts: readonly [null | string, null | string, null | string];
  youtubeURL: null | string;
}

export interface BadgeParticipation {
  /** When the person enrolled: the replay at an earlier instant leaves the participation out. */
  createdAt: Date;
  dayId: null | string;
  id: string;
  /** The story of the participation's tea; null without a tea or without a story. */
  story: BadgeStory | null;
  userId: null | string;
}

export interface BadgeUser {
  id: string;
  role: Role;
  username: string;
}

export interface BadgeGuess {
  createdAt: Date;
  dayId: string;
  id: string;
  ingredientsAnsweredAt: Date | null;
  ingredientsPoints: null | number;
  personPoints: null | number;
  points: number;
  teaNameAnsweredAt: Date | null;
  teaNamePoints: null | number;
  teaTypeAnsweredAt: Date | null;
  teaTypePoints: null | number;
  userId: string;
}

export interface BadgeSnapshot {
  days: Array<BadgeDay>;
  edition: EditionInfo;
  /** Every stored attempt of the edition, in any order. */
  guesses: Array<BadgeGuess>;
  participations: Array<BadgeParticipation>;
  users: Array<BadgeUser>;
}

export interface BadgeAward {
  badgeKey: BadgeKey;
  progress: number;
  tier: BadgeTier;
  /** When each tier was reached: one per tier up to `tier`, the first at index 0. */
  tierReachedAt: ReadonlyArray<Date>;
  userId: string;
}

export interface StoredBadge {
  badgeKey: string;
  progress: number;
  tier: number;
  /** One per tier, the first at index 0; null for a tier without a date. */
  tierReachedAt: ReadonlyArray<Date | null>;
  userId: string;
}

export interface BadgeUpdate {
  badgeKey: BadgeKey;
  isTierRaised: boolean;
  progress: number;
  tier: number;
  /** The three tiers' dates to write, the first at index 0; null for a tier without one. */
  tierReachedAt: ReadonlyArray<Date | null>;
  userId: string;
}

export interface BadgeWrites {
  creates: Array<BadgeAward>;
  updates: Array<BadgeUpdate>;
}

/** A counted guess with its section hits worked out once. */
interface CountedGuess {
  guess: BadgeGuess;
  hits: GuessHits;
}

// Ids are compared by code unit, not by locale, so the order is the same on every machine.
function compareIds(id1: string, id2: string): number {
  if (id1 === id2) {
    return 0;
  }
  return id1 < id2 ? -1 : 1;
}

function isManager(role: Role): boolean {
  return role === Role.ADMIN || role === Role.EXECUTEAVE;
}

function isLaterGuess(guess: BadgeGuess, current: BadgeGuess): boolean {
  const byCreation = guess.createdAt.getTime() - current.createdAt.getTime();
  if (byCreation !== 0) {
    return byCreation > 0;
  }
  return compareIds(guess.id, current.id) > 0;
}

/**
 * The guess that counts for each user and day: the latest one, dropped when it has no section points (a 2025 row)
 * or it is on the guesser's own day. Earlier attempts never stand in for a dropped one.
 */
function toCountedGuesses(
  guesses: ReadonlyArray<BadgeGuess>,
  countedDayIds: ReadonlySet<string>,
  ownDayIdByUserId: ReadonlyMap<string, string>,
): Array<CountedGuess> {
  const latestByUserAndDay = new Map<string, Map<string, BadgeGuess>>();
  for (const guess of guesses) {
    if (!countedDayIds.has(guess.dayId)) {
      continue;
    }
    const latestByDay = latestByUserAndDay.get(guess.userId) ?? new Map<string, BadgeGuess>();
    latestByUserAndDay.set(guess.userId, latestByDay);
    const current = latestByDay.get(guess.dayId);
    if (!current || isLaterGuess(guess, current)) {
      latestByDay.set(guess.dayId, guess);
    }
  }
  const counted: Array<CountedGuess> = [];
  for (const [userId, latestByDay] of latestByUserAndDay) {
    for (const [dayId, guess] of latestByDay) {
      if (guess.teaNamePoints === null || ownDayIdByUserId.get(userId) === dayId) {
        continue;
      }
      counted.push({ guess, hits: toGuessHits(guess) });
    }
  }
  return counted;
}

function isEarlyHit(isHit: boolean, answeredAt: Date | null): boolean {
  return isHit && answeredAt !== null && toMadridDateTime(answeredAt).hour < HOURS.PART2;
}

function isEarlyGuess({ guess, hits }: CountedGuess): boolean {
  return (
    isEarlyHit(hits.teaName, guess.teaNameAnsweredAt) ||
    isEarlyHit(hits.teaType, guess.teaTypeAnsweredAt) ||
    isEarlyHit(hits.ingredients, guess.ingredientsAnsweredAt)
  );
}

/** A hit answered from `LATE_GUESS_FROM` on, Madrid time, on the tea's own date (`teaDate`, as `toDateNumber`). */
function isLateHit(isHit: boolean, answeredAt: Date | null, teaDate: number): boolean {
  if (!isHit || answeredAt === null) {
    return false;
  }
  const madrid = toMadridDateTime(answeredAt);
  if (toDateNumber(madrid) !== teaDate) {
    return false;
  }
  return (
    madrid.hour > LATE_GUESS_FROM.hour ||
    (madrid.hour === LATE_GUESS_FROM.hour && madrid.minute >= LATE_GUESS_FROM.minute)
  );
}

function isLateGuess({ guess, hits }: CountedGuess, teaDate: number): boolean {
  return (
    isLateHit(hits.teaName, guess.teaNameAnsweredAt, teaDate) ||
    isLateHit(hits.teaType, guess.teaTypeAnsweredAt, teaDate) ||
    isLateHit(hits.ingredients, guess.ingredientsAnsweredAt, teaDate)
  );
}

/** A guess's points without the author's: name, type, ingredients and time. */
function toTeaPoints(guess: BadgeGuess): number {
  return guess.points - (guess.personPoints ?? 0);
}

function hasText(text: null | string): boolean {
  return text !== null && text.trim() !== "";
}

/**
 * How complete a story is: 1 with any part written, 2 with that and an image or a video link, 3 with the three parts,
 * an image and a video link. 0 without a story or without any written part.
 */
export function toStoryLevel(story: BadgeStory | null): 0 | 1 | 2 | 3 {
  if (story === null) {
    return 0;
  }
  const writtenParts = story.parts.filter(hasText).length;
  if (writtenParts === 0) {
    return 0;
  }
  const hasImage = story.imageCount > 0;
  const hasVideo = hasText(story.youtubeURL);
  if (writtenParts === story.parts.length && hasImage && hasVideo) {
    return 3;
  }
  return hasImage || hasVideo ? 2 : 1;
}

/** When the guesser settled the tea: the last of its three answer times, or `null` when it has none. */
function toTeaAnsweredAt(guess: BadgeGuess): null | number {
  const times = [guess.teaNameAnsweredAt, guess.teaTypeAnsweredAt, guess.ingredientsAnsweredAt]
    .filter((answeredAt) => answeredAt !== null)
    .map((answeredAt) => answeredAt.getTime());
  return times.length > 0 ? Math.max(...times) : null;
}

/** Whether `instant` falls before the tea reveal of the day whose date is `teaDate` (as `toDateNumber`): 20:00 Madrid. */
function isBeforeTeaReveal(instant: Date, teaDate: number): boolean {
  const madrid = toMadridDateTime(instant);
  const date = toDateNumber(madrid);
  return date < teaDate || (date === teaDate && madrid.hour < HOURS.TEA);
}

/**
 * How many days each user tops the daily ranking as it stood at the day's tea reveal. Mirrors `getDailyRanking` in
 * `ranking-service.ts` before the names reveal: tea points only (the author's are still hidden then), then the earlier
 * tea answer (none goes last), then username and id. A ranked user takes part in a day when any of their attempts on
 * it was stored before its tea reveal, even one that only names the author; they then rank with their counted guess.
 * Someone whose first attempt came after the reveal was not in that ranking, and a day nobody entered has no leader.
 * Managers hold no place there, so they are left out here too. `teaDateByDayId`: each counted day's date.
 */
function toDailyLeaderDays(
  guesses: ReadonlyArray<BadgeGuess>,
  countedGuesses: ReadonlyArray<CountedGuess>,
  rankedUsersById: ReadonlyMap<string, BadgeUser>,
  teaDateByDayId: ReadonlyMap<string, number>,
): Map<string, number> {
  const enteredKeys = new Set<string>();
  for (const guess of guesses) {
    const teaDate = teaDateByDayId.get(guess.dayId);
    if (teaDate !== undefined && rankedUsersById.has(guess.userId) && isBeforeTeaReveal(guess.createdAt, teaDate)) {
      enteredKeys.add(JSON.stringify([guess.userId, guess.dayId]));
    }
  }
  const rankedByDay = new Map<string, Array<{ teaAnsweredAt: null | number; teaPoints: number; user: BadgeUser }>>();
  for (const { guess } of countedGuesses) {
    const user = rankedUsersById.get(guess.userId);
    if (!user || !enteredKeys.has(JSON.stringify([guess.userId, guess.dayId]))) {
      continue;
    }
    const ranked = rankedByDay.get(guess.dayId) ?? [];
    rankedByDay.set(guess.dayId, ranked);
    ranked.push({ teaAnsweredAt: toTeaAnsweredAt(guess), teaPoints: toTeaPoints(guess), user });
  }
  const leaderDays = new Map<string, number>();
  for (const ranked of rankedByDay.values()) {
    const [leader] = ranked.toSorted(
      (entry1, entry2) =>
        entry2.teaPoints - entry1.teaPoints ||
        compareTeaAnsweredAt(entry1.teaAnsweredAt, entry2.teaAnsweredAt) ||
        entry1.user.username.localeCompare(entry2.user.username, "es", { sensitivity: "base" }) ||
        compareIds(entry1.user.id, entry2.user.id),
    );
    leaderDays.set(leader.user.id, (leaderDays.get(leader.user.id) ?? 0) + 1);
  }
  return leaderDays;
}

/** The earlier tea answer first; a guess without one goes after any with one. */
function compareTeaAnsweredAt(answeredAt1: null | number, answeredAt2: null | number): number {
  if (answeredAt1 === answeredAt2) {
    return 0;
  }
  if (answeredAt1 === null) {
    return 1;
  }
  if (answeredAt2 === null) {
    return -1;
  }
  return answeredAt1 - answeredAt2;
}

/** The days on which somebody guessed and nobody hit any section, the author included. */
function toUnguessedDayIds(countedGuesses: ReadonlyArray<CountedGuess>): Set<string> {
  const guessedDayIds = new Set<string>();
  const hitDayIds = new Set<string>();
  for (const { guess, hits } of countedGuesses) {
    guessedDayIds.add(guess.dayId);
    if (hits.teaName || hits.teaType || hits.ingredients || hits.person) {
      hitDayIds.add(guess.dayId);
    }
  }
  return new Set([...guessedDayIds].filter((dayId) => !hitDayIds.has(dayId)));
}

/** `teaDateByDayId`: each counted day's calendar date, as `toDateNumber`. */
function toGuessProgress(
  countedGuesses: ReadonlyArray<CountedGuess>,
  teaDateByDayId: ReadonlyMap<string, number>,
): Record<BadgeKey, number> {
  const progress = toEmptyProgress();
  for (const countedGuess of countedGuesses) {
    const { guess, hits } = countedGuess;
    const teaDate = teaDateByDayId.get(guess.dayId);
    progress["guess-days"] += 1;
    progress["tea-type"] += hits.teaType ? 1 : 0;
    progress["tea-name"] += hits.teaName ? 1 : 0;
    progress.ingredients += hits.ingredients ? 1 : 0;
    // The best tea score of any day, not a count of days.
    progress["whole-tea"] = Math.max(progress["whole-tea"], toTeaPoints(guess));
    progress["early-guess"] += isEarlyGuess(countedGuess) ? 1 : 0;
    progress["late-guess"] += teaDate !== undefined && isLateGuess(countedGuess, teaDate) ? 1 : 0;
    progress.author += hits.person ? 1 : 0;
  }
  return progress;
}

function toEmptyProgress(): Record<BadgeKey, number> {
  return {
    author: 0,
    "daily-leader": 0,
    "early-guess": 0,
    "guess-days": 0,
    ingredients: 0,
    "late-guess": 0,
    participant: 0,
    story: 0,
    "tea-name": 0,
    "tea-type": 0,
    "unguessed-tea": 0,
    "whole-tea": 0,
  };
}

/**
 * Every badge each user has reached in the edition at `now`, tier 1 or above, sorted by user id and then in catalogue
 * order, each tier with the instant it was reached. Does not look at the edition status: the caller only recalculates
 * an active edition.
 */
export function toEditionBadgeAwards(snapshot: BadgeSnapshot, now: Date): Array<BadgeAward> {
  const awards = toAwardTiers(snapshot, now);
  if (awards.length === 0) {
    return [];
  }
  const instants = toCountInstants(snapshot.edition, now);
  // The replay runs the edition as it stood at each instant: running, whatever its status now.
  const runningEdition: EditionInfo = { ...snapshot.edition, status: EditionStatus.ACTIVE };
  const tiersByInstant = instants.map((instant) => {
    const isStoredBy = (row: { createdAt: Date }) => row.createdAt.getTime() <= instant.getTime();
    const replayed = toAwardTiers(
      {
        ...snapshot,
        edition: runningEdition,
        guesses: snapshot.guesses.filter(isStoredBy),
        participations: snapshot.participations.filter(isStoredBy),
      },
      instant,
    );
    return { instant, tiers: new Map(replayed.map((award) => [toAwardKey(award), award.tier])) };
  });
  // Only data corrected after the fact can leave a tier reached at no instant; the next recalculation that reaches
  // it at an instant puts that date instead.
  return awards.map((award) => {
    const awardKey = toAwardKey(award);
    const tierReachedAt: Array<Date> = [];
    for (let tier = 1; tier <= award.tier; tier++) {
      const reached = tiersByInstant.find(({ tiers }) => (tiers.get(awardKey) ?? 0) >= tier);
      tierReachedAt.push(reached?.instant ?? now);
    }
    return { ...award, tierReachedAt };
  });
}

/**
 * The instants at which badges are counted, up to `now`, ascending and without repeats: the tea reveal of every day
 * already revealed, and the names reveal of the last day once it has passed.
 */
function toCountInstants(edition: EditionInfo, now: Date): Array<Date> {
  const instants = new Map<number, Date>();
  const add = (dayNumber: number, hour: number) => {
    const instant = toMadridInstant(toEditionDate(edition.year, dayNumber), hour);
    instants.set(instant.getTime(), instant);
  };
  for (let dayNumber = 1; dayNumber <= edition.lastDayNumber; dayNumber++) {
    if (getDaySchedule(dayNumber, edition, now).isTeaReleased) {
      add(dayNumber, HOURS.TEA);
    }
  }
  if (edition.lastDayNumber >= 1 && getDaySchedule(edition.lastDayNumber, edition, now).isPersonNameReleased) {
    add(edition.lastDayNumber, HOURS.NAME);
  }
  return [...instants.values()].toSorted((instant1, instant2) => instant1.getTime() - instant2.getTime());
}

type TierAward = Omit<BadgeAward, "tierReachedAt">;

/** What `toEditionBadgeAwards` awards at `now`, without the dates. */
function toAwardTiers(snapshot: BadgeSnapshot, now: Date): Array<TierAward> {
  const { edition } = snapshot;
  const badgeKeys = toEditionBadgeKeys(edition.year);
  if (badgeKeys.length === 0) {
    return [];
  }
  const lastDayNumber = edition.lastDayNumber;
  const isNameReleased = getDaySchedule(lastDayNumber, edition, now).isPersonNameReleased;
  // A Day row above the last day is a leftover of a removed participant and is never part of the calendar.
  const calendarDays = snapshot.days.filter((day) => day.dayNumber >= 1 && day.dayNumber <= lastDayNumber);
  const calendarDayIds = new Set(calendarDays.map((day) => day.id));
  const countedDays = calendarDays.filter((day) => getDaySchedule(day.dayNumber, edition, now).isTeaReleased);
  const countedDayIds = new Set(countedDays.map((day) => day.id));
  const teaDateByDayId = new Map(
    countedDays.map((day) => [day.id, toDateNumber(toEditionDate(edition.year, day.dayNumber))]),
  );

  const enrolledUserIds = new Set<string>();
  const ownDayIdByUserId = new Map<string, string>();
  const storyLevelByUserId = new Map<string, number>();
  for (const participation of snapshot.participations) {
    if (participation.userId === null) {
      continue;
    }
    enrolledUserIds.add(participation.userId);
    if (participation.dayId !== null && calendarDayIds.has(participation.dayId)) {
      ownDayIdByUserId.set(participation.userId, participation.dayId);
      storyLevelByUserId.set(participation.userId, toStoryLevel(participation.story));
    }
  }

  const countedGuesses = toCountedGuesses(snapshot.guesses, countedDayIds, ownDayIdByUserId);
  const countedGuessesByUserId = new Map<string, Array<CountedGuess>>();
  for (const countedGuess of countedGuesses) {
    const userGuesses = countedGuessesByUserId.get(countedGuess.guess.userId) ?? [];
    countedGuessesByUserId.set(countedGuess.guess.userId, userGuesses);
    userGuesses.push(countedGuess);
  }
  const rankedUsersById = new Map(
    snapshot.users
      .filter((user) => enrolledUserIds.has(user.id) && !isManager(user.role))
      .map((user) => [user.id, user]),
  );
  const leaderDays = toDailyLeaderDays(snapshot.guesses, countedGuesses, rankedUsersById, teaDateByDayId);
  const unguessedDayIds = toUnguessedDayIds(countedGuesses);

  const awards: Array<TierAward> = [];
  for (const user of snapshot.users.toSorted((user1, user2) => compareIds(user1.id, user2.id))) {
    const isEnrolled = enrolledUserIds.has(user.id);
    const isPlayer = isEnrolled || isManager(user.role);
    const ownDayId = ownDayIdByUserId.get(user.id);
    const progress = isPlayer
      ? toGuessProgress(countedGuessesByUserId.get(user.id) ?? [], teaDateByDayId)
      : toEmptyProgress();
    progress.participant = isEnrolled ? 1 : 0;
    progress["daily-leader"] = leaderDays.get(user.id) ?? 0;
    progress["unguessed-tea"] = ownDayId !== undefined && unguessedDayIds.has(ownDayId) ? 1 : 0;
    progress.story = storyLevelByUserId.get(user.id) ?? 0;
    const guessableDays = ownDayId === undefined ? lastDayNumber : lastDayNumber - 1;
    for (const badgeKey of badgeKeys) {
      if (BADGE_RULES[badgeKey].waitsForNames && !isNameReleased) {
        continue;
      }
      const tier = toTier(progress[badgeKey], toTierThresholds(badgeKey, guessableDays));
      if (tier === 0) {
        continue;
      }
      awards.push({ badgeKey, progress: progress[badgeKey], tier, userId: user.id });
    }
  }
  return awards;
}

/**
 * What to write so the stored badges hold the best of both: tier and progress only ever go up. When the calculation
 * reaches at least the stored tier its dates replace the stored ones (the replay is the truth); below it the stored
 * dates stay and only missing ones are filled. A date is never cleared; a stored row with nothing calculated for it
 * stays as it is.
 */
export function toBadgeWrites(stored: ReadonlyArray<StoredBadge>, awards: ReadonlyArray<BadgeAward>): BadgeWrites {
  const bestAwards = new Map<string, BadgeAward>();
  for (const award of awards) {
    const awardKey = toAwardKey(award);
    const best = bestAwards.get(awardKey);
    if (!best || award.tier > best.tier || (award.tier === best.tier && award.progress > best.progress)) {
      bestAwards.set(awardKey, award);
    }
  }
  const storedByKey = new Map(stored.map((badge) => [toAwardKey(badge), badge]));
  const writes: BadgeWrites = { creates: [], updates: [] };
  for (const [awardKey, award] of bestAwards) {
    const storedBadge = storedByKey.get(awardKey);
    if (!storedBadge) {
      writes.creates.push(award);
      continue;
    }
    const tier = Math.max(award.tier, storedBadge.tier);
    const progress = Math.max(award.progress, storedBadge.progress);
    // Below the stored tier the stored dates stay, so a lower tier is never dated after a higher one.
    const isCalculationAhead = award.tier >= storedBadge.tier;
    const tierReachedAt = TIER_INDEXES.map((index) => {
      const calculated = award.tierReachedAt[index] ?? null;
      const storedDate = storedBadge.tierReachedAt[index] ?? null;
      return isCalculationAhead ? (calculated ?? storedDate) : (storedDate ?? calculated);
    });
    const isDateChanged = TIER_INDEXES.some(
      (index) => tierReachedAt[index]?.getTime() !== storedBadge.tierReachedAt[index]?.getTime(),
    );
    if (tier === storedBadge.tier && progress === storedBadge.progress && !isDateChanged) {
      continue;
    }
    writes.updates.push({
      badgeKey: award.badgeKey,
      isTierRaised: tier > storedBadge.tier,
      progress,
      tier,
      tierReachedAt,
      userId: award.userId,
    });
  }
  return writes;
}

const TIER_INDEXES = [0, 1, 2] as const;

function toAwardKey(badge: { badgeKey: string; userId: string }): string {
  return JSON.stringify([badge.userId, badge.badgeKey]);
}
