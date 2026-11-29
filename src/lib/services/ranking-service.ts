import { Role } from "@/generated/prisma/enums";
import { DEFAULT_IMAGE_PROFILE, RankingEntry } from "@/lib/types";

import { getDaySchedule } from "../advientea-rules";
import { getNow } from "../advientea-time";
import { getDayById, getEditionInfo, getGuessesByDayId, getGuessesByYear, getParticipantUserIds } from "../dal";

type RankedUser = { user: { image: null | string; role: Role; username: string }; userId: string };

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
async function toGuessGroups<Guess extends RankedUser>(
  guesses: Array<Guess>,
  year: number,
): Promise<{ managers: Array<Guess>; participants: Array<Guess> }> {
  const participantUserIds = new Set(await getParticipantUserIds(year));
  const managers: Array<Guess> = [];
  const participants: Array<Guess> = [];
  for (const guess of guesses) {
    if (guess.user.role === Role.ADMIN || guess.user.role === Role.EXECUTEAVE) {
      managers.push(guess);
    } else if (participantUserIds.has(guess.userId)) {
      participants.push(guess);
    }
  }
  return { managers, participants };
}

/** Until the names are revealed the ranking is provisional: the points for guessing the author are left out. */
function toShownPoints(guess: { personPoints: null | number; points: number }, isPersonNameReleased: boolean): number {
  return isPersonNameReleased ? guess.points : guess.points - (guess.personPoints ?? 0);
}

function toEntry(guess: RankedUser, points: number) {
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
  const { isPersonNameReleased, isTeaReleased } = getDaySchedule(
    day.dayNumber,
    await getEditionInfo(day.year),
    getNow(),
  );
  if (!isTeaReleased) {
    return [];
  }
  const allGuesses = await getGuessesByDayId(dayId);
  const uniqueGuesses = new Map<string, (typeof allGuesses)[0]>();
  for (const guess of allGuesses) {
    if (!uniqueGuesses.has(guess.userId)) {
      uniqueGuesses.set(guess.userId, guess);
    }
  }
  const { managers, participants } = await toGuessGroups(Array.from(uniqueGuesses.values()), day.year);
  const toShownGuess = (guess: (typeof allGuesses)[0]) => ({
    guess,
    points: toShownPoints(guess, isPersonNameReleased),
  });

  const ranked: Array<RankingEntry> = participants
    .map(toShownGuess)
    .toSorted((pos1, pos2) => {
      if (pos2.points !== pos1.points) {
        return pos2.points - pos1.points;
      }
      return pos1.guess.createdAt.getTime() - pos2.guess.createdAt.getTime();
    })
    .map(({ guess, points }, index) => ({ ...toEntry(guess, points), rank: index + 1 }));
  const managerEntries: Array<RankingEntry> = managers
    .map(toShownGuess)
    .map(({ guess, points }) => ({ ...toEntry(guess, points), rank: null }))
    .toSorted(compareByPointsThenUsername);
  return [...ranked, ...managerEntries];
}

export async function getOverallRanking(year: number): Promise<Array<RankingEntry>> {
  const editionInfo = await getEditionInfo(year);
  const now = getNow();
  const isPersonNameReleased = getDaySchedule(editionInfo.lastDayNumber, editionInfo, now).isPersonNameReleased;
  const allGuesses = await getGuessesByYear(year);
  const uniqueGuesses = new Map<string, (typeof allGuesses)[0]>();
  for (const guess of allGuesses) {
    const compositeKey = `${guess.userId}_${guess.dayId}`;
    if (!uniqueGuesses.has(compositeKey)) {
      uniqueGuesses.set(compositeKey, guess);
    }
  }
  // A day's guesses count once its tea is revealed, so the edition ranking never hints at the answer earlier.
  const userTotals = new Map<string, RankedUser & { points: number }>();
  uniqueGuesses.forEach((guess) => {
    if (!getDaySchedule(guess.day.dayNumber, editionInfo, now).isTeaReleased) {
      return;
    }
    const currentPoints = userTotals.get(guess.userId)?.points ?? 0;
    const points = currentPoints + toShownPoints(guess, isPersonNameReleased);
    userTotals.set(guess.userId, { points, user: guess.user, userId: guess.userId });
  });
  const { managers, participants } = await toGuessGroups(Array.from(userTotals.values()), year);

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
