import { Role } from "@/generated/prisma/enums";
import { DEFAULT_IMAGE_PROFILE, RankingEntry } from "@/lib/types";

import { getAdvienteaDayState } from "../advientea-rules";
import {
  getDayById,
  getEditionInfo,
  getGuessesByDayId,
  getGuessesByYear,
  getParticipantUserIds,
  TeaGuessWithGuessedIngredientsAndUser,
} from "../dal";

type RankedGuess = TeaGuessWithGuessedIngredientsAndUser;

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

function compareByPointsThenUsername(
  entry1: { points: number; userId: string; username: string },
  entry2: { points: number; userId: string; username: string },
) {
  return entry2.points - entry1.points || compareByUsername(entry1, entry2);
}

/**
 * Splits the counted guesses by who made them: managers always appear, unranked and after everyone else; anyone
 * else only while they hold a participation in the edition, so someone unenrolled after guessing drops out.
 */
async function toGuessGroups(
  guesses: Array<RankedGuess>,
  year: number,
): Promise<{ managers: Array<RankedGuess>; participants: Array<RankedGuess> }> {
  const participantUserIds = new Set(await getParticipantUserIds(year));
  const managers: Array<RankedGuess> = [];
  const participants: Array<RankedGuess> = [];
  for (const guess of guesses) {
    if (guess.user.role === Role.ADMIN || guess.user.role === Role.EXECUTEAVE) {
      managers.push(guess);
    } else if (participantUserIds.has(guess.userId)) {
      participants.push(guess);
    }
  }
  return { managers, participants };
}

function toEntry(guess: RankedGuess, points: number) {
  return {
    avatar: guess.user.image ?? DEFAULT_IMAGE_PROFILE,
    points,
    userId: guess.userId,
    username: guess.user.username,
  };
}

export async function getDailyRanking(dayId: string): Promise<Array<RankingEntry> | null> {
  const day = await getDayById(dayId);
  if (!day) return null;
  const advienteaDayState = getAdvienteaDayState(day.dayNumber, await getEditionInfo(day.year), Role.USER, false);
  const isPersonNameReleased = advienteaDayState.isPersonNameReleased;
  const allGuesses = await getGuessesByDayId(dayId);
  const uniqueGuesses = new Map<string, (typeof allGuesses)[0]>();
  for (const guess of allGuesses) {
    if (!uniqueGuesses.has(guess.userId)) {
      uniqueGuesses.set(guess.userId, guess);
    }
  }
  const { managers, participants } = await toGuessGroups(Array.from(uniqueGuesses.values()), day.year);
  const isHidden = (guess: RankedGuess) =>
    !isPersonNameReleased && !!guess.guessedPersonName && !guess.guessedTeaName && !guess.guessedTeaType;
  const toShownEntry = (guess: RankedGuess) => toEntry(guess, isHidden(guess) ? -1 : guess.points);

  const scored: Array<RankingEntry> = [];
  const hidden: Array<RankingEntry> = [];
  const sortedParticipants = participants.toSorted((pos1, pos2) => {
    if (pos2.points !== pos1.points) {
      return pos2.points - pos1.points;
    }
    return pos1.createdAt.getTime() - pos2.createdAt.getTime();
  });
  for (const guess of sortedParticipants) {
    if (isHidden(guess)) {
      hidden.push({ ...toShownEntry(guess), rank: null });
    } else {
      scored.push({ ...toShownEntry(guess), rank: scored.length + 1 });
    }
  }
  // A hidden manager entry is -1, so sorting by points already puts it after the scored ones, by username.
  const managerEntries: Array<RankingEntry> = managers
    .map((guess) => ({ ...toShownEntry(guess), rank: null }))
    .toSorted(compareByPointsThenUsername);
  return [...scored, ...hidden.toSorted(compareByUsername), ...managerEntries];
}

export async function getOverallRanking(year: number): Promise<Array<RankingEntry>> {
  const allGuesses = await getGuessesByYear(year);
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
    uniqueUserGuesses.set(guess.userId, { ...guess, points: currentPoints + guess.points });
  });
  const { managers, participants } = await toGuessGroups(Array.from(uniqueUserGuesses.values()), year);

  const sortedEntries = participants.map((guess) => toEntry(guess, guess.points)).toSorted(compareByPointsThenUsername);
  // Competition ranking: a tie shares the rank and the next rank skips the tied places (1, 2, 2, 4).
  const rankingList: Array<RankingEntry> = [];
  for (const [index, entry] of sortedEntries.entries()) {
    const previous = rankingList[index - 1];
    const rank = previous && previous.points === entry.points ? previous.rank : index + 1;
    rankingList.push({ ...entry, rank });
  }
  const managerEntries: Array<RankingEntry> = managers
    .map((guess) => ({ ...toEntry(guess, guess.points), rank: null }))
    .toSorted(compareByPointsThenUsername);
  return [...rankingList, ...managerEntries];
}
