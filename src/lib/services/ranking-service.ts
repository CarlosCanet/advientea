import { Role } from "@/generated/prisma/enums";
import { DEFAULT_IMAGE_PROFILE, RankingEntry } from "@/lib/types";

import { getAdvienteaDayState, getDaySchedule } from "../advientea-rules";
import { getNow } from "../advientea-time";
import { getAllParticipations, getDayForGuessing, getEditionInfo, getGuessesByDayId, getGuessesByYear } from "../dal";
import { calculatePersonNameScore } from "../tea-guess-scoring";
import { toParticipantName } from "../utils";

// Ties are broken by name, then by id, so the order never depends on the order the database returned.
function compareByUsername(entry1: { userId: string; username: string }, entry2: { userId: string; username: string }) {
  const byName = entry1.username.localeCompare(entry2.username, "es", { sensitivity: "base" });
  if (byName !== 0) {
    return byName;
  }
  if (entry1.userId === entry2.userId) {
    return 0;
  }
  return entry1.userId < entry2.userId ? -1 : 1;
}

/**
 * The points a ranking may show for a guess. Until the names are revealed they leave out the person score:
 * the tea score is public by then, so the full points would tell whether the author was guessed.
 */
function toShownPoints(
  guess: { guessedPersonName: null | string; points: number },
  authorName: null | string,
  isPersonNameReleased: boolean,
): number {
  if (isPersonNameReleased || !guess.guessedPersonName || !authorName) {
    return guess.points;
  }
  return guess.points - calculatePersonNameScore(authorName, guess.guessedPersonName);
}

export async function getDailyRanking(dayId: string): Promise<Array<RankingEntry> | null> {
  const day = await getDayForGuessing(dayId);
  if (!day) return null;
  const advienteaDayState = getAdvienteaDayState(day.dayNumber, await getEditionInfo(day.year), Role.USER, false);
  const isPersonNameReleased = advienteaDayState.isPersonNameReleased;
  const authorName = day.participation ? toParticipantName(day.participation) : null;
  const allGuesses = await getGuessesByDayId(dayId);
  const uniqueGuesses = new Map<string, (typeof allGuesses)[0]>();
  for (const guess of allGuesses) {
    if (!uniqueGuesses.has(guess.userId)) {
      uniqueGuesses.set(guess.userId, guess);
    }
  }
  const scored: Array<RankingEntry> = [];
  const hidden: Array<RankingEntry> = [];
  const latestGuesses = Array.from(uniqueGuesses.values())
    .map((guess) => ({ ...guess, points: toShownPoints(guess, authorName, isPersonNameReleased) }))
    .toSorted((pos1, pos2) => {
      if (pos2.points !== pos1.points) {
        return pos2.points - pos1.points;
      }
      return pos1.createdAt.getTime() - pos2.createdAt.getTime();
    });
  for (const guess of latestGuesses) {
    const entry = {
      avatar: guess.user.image ?? DEFAULT_IMAGE_PROFILE,
      userId: guess.userId,
      username: guess.user.username,
    };
    if (!isPersonNameReleased && guess.guessedPersonName && !guess.guessedTeaName && !guess.guessedTeaType) {
      hidden.push({ ...entry, points: -1, rank: null });
    } else {
      scored.push({ ...entry, points: guess.points, rank: scored.length + 1 });
    }
  }
  return [...scored, ...hidden.toSorted(compareByUsername)];
}

export async function getOverallRanking(year: number): Promise<Array<RankingEntry>> {
  const editionInfo = await getEditionInfo(year);
  const isPersonNameReleased = getDaySchedule(editionInfo.lastDayNumber, editionInfo, getNow()).isPersonNameReleased;
  const allGuesses = await getGuessesByYear(year);
  const authorNameByDayId = new Map<string, null | string>();
  if (!isPersonNameReleased) {
    for (const participation of await getAllParticipations(year)) {
      if (participation.day) {
        authorNameByDayId.set(participation.day.id, toParticipantName(participation));
      }
    }
  }
  const uniqueGuesses = new Map<string, (typeof allGuesses)[0]>();
  for (const guess of allGuesses) {
    const compositeKey = `${guess.userId}_${guess.dayId}`;
    if (!uniqueGuesses.has(compositeKey)) {
      uniqueGuesses.set(compositeKey, guess);
    }
  }
  const uniqueUserGuesses = new Map<string, (typeof allGuesses)[0]>();
  uniqueGuesses.forEach((guess) => {
    const currentPoints = uniqueUserGuesses.get(guess.userId)?.points ?? 0;
    const points = toShownPoints(guess, authorNameByDayId.get(guess.dayId) ?? null, isPersonNameReleased);
    uniqueUserGuesses.set(guess.userId, { ...guess, points: currentPoints + points });
  });

  const sortedEntries = Array.from(uniqueUserGuesses.values())
    .map((guess) => ({
      avatar: guess.user.image ?? DEFAULT_IMAGE_PROFILE,
      points: guess.points,
      userId: guess.userId,
      username: guess.user.username,
    }))
    .toSorted((pos1, pos2) => pos2.points - pos1.points || compareByUsername(pos1, pos2));
  // Competition ranking: a tie shares the rank and the next rank skips the tied places (1, 2, 2, 4).
  const rankingList: Array<RankingEntry> = [];
  for (const [index, entry] of sortedEntries.entries()) {
    const previous = rankingList[index - 1];
    const rank = previous && previous.points === entry.points ? previous.rank : index + 1;
    rankingList.push({ ...entry, rank });
  }
  return rankingList;
}
