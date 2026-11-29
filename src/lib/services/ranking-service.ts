import { Role } from "@/generated/prisma/enums";
import { DEFAULT_IMAGE_PROFILE, RankingEntry } from "@/lib/types";

import { getAdvienteaDayState } from "../advientea-rules";
import { getDayById, getEditionInfo, getGuessesByDayId, getGuessesByYear } from "../dal";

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
  const scored: Array<RankingEntry> = [];
  const hidden: Array<RankingEntry> = [];
  const latestGuesses = Array.from(uniqueGuesses.values()).toSorted((pos1, pos2) => {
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
