import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EditionStatus, TeaType } from "@/generated/prisma/enums";
import {
  getDayById,
  getEditionInfo,
  getGuessesByDayId,
  getGuessesByYear,
  TeaGuessWithGuessedIngredientsAndUser,
} from "@/lib/dal";
import { getDailyRanking, getOverallRanking } from "@/lib/services/ranking-service";

vi.mock("@/lib/dal", () => ({
  getDayById: vi.fn(),
  getEditionInfo: vi.fn(),
  getGuessesByDayId: vi.fn(),
  getGuessesByYear: vi.fn(),
}));

type Day = Awaited<ReturnType<typeof getDayById>>;

const DAY_ID = "day-5";
// Day 5 of an edition of 20 days: on 6 December the names are still hidden (they come out on day 20 at 20:00).
const BEFORE_THE_NAMES = new Date("2026-12-06T12:00:00+01:00");

let sequence = 0;

/** A guess as the DAL returns it. `minutesAgo` sets createdAt; a bigger number is an earlier guess. */
function guess({
  dayId = DAY_ID,
  minutesAgo = 0,
  personName = "Alguien",
  points,
  teaName = "Un té",
  teaType = TeaType.BLACK,
  userId,
  username,
}: {
  dayId?: string;
  minutesAgo?: number;
  personName?: null | string;
  points: number;
  teaName?: null | string;
  teaType?: null | TeaType;
  userId: string;
  username: string;
}): TeaGuessWithGuessedIngredientsAndUser {
  sequence += 1;
  const createdAt = new Date(BEFORE_THE_NAMES.getTime() - minutesAgo * 60_000);
  return {
    createdAt,
    dayId,
    guessedIngredients: [],
    guessedPersonName: personName,
    guessedTeaName: teaName,
    guessedTeaType: teaType,
    id: `guess-${sequence}`,
    points,
    updatedAt: createdAt,
    user: { image: null, username },
    userId,
  };
}

/** Only the person guessed: while the names are hidden, its points are hidden too. */
function personOnlyGuess(userId: string, username: string, points = 200, minutesAgo = 0) {
  return guess({ minutesAgo, personName: "Alguien", points, teaName: null, teaType: null, userId, username });
}

/** The DAL hands guesses newest first. */
function newestFirst(guesses: TeaGuessWithGuessedIngredientsAndUser[]) {
  return guesses.toSorted((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

function mockDay(status: EditionStatus) {
  vi.mocked(getDayById).mockResolvedValue({ dayNumber: 5, id: DAY_ID, year: 2026 } as unknown as Day);
  vi.mocked(getEditionInfo).mockResolvedValue({ lastDayNumber: 20, status, year: 2026 });
}

function summary(ranking: Awaited<ReturnType<typeof getDailyRanking>>) {
  return ranking!.map(({ points, rank, userId }) => ({ points, rank, userId }));
}

describe("ranking-service", () => {
  beforeEach(() => {
    vi.stubEnv("ADVIENTEA_FAKE_NOW", "");
    vi.useFakeTimers();
    vi.setSystemTime(BEFORE_THE_NAMES);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.resetAllMocks();
  });

  describe("getDailyRanking", () => {
    it("returns null when the day does not exist", async () => {
      vi.mocked(getDayById).mockResolvedValue(null);

      expect(await getDailyRanking("missing")).toBeNull();
    });

    it("ranks scored entries 1..n by points, the earlier guess first on a tie", async () => {
      mockDay(EditionStatus.ARCHIVED);
      vi.mocked(getGuessesByDayId).mockResolvedValue(
        newestFirst([
          guess({ minutesAgo: 30, points: 500, userId: "u-a", username: "Ana" }),
          guess({ minutesAgo: 10, points: 800, userId: "u-b", username: "Beto" }),
          guess({ minutesAgo: 50, points: 800, userId: "u-c", username: "Carla" }),
        ]),
      );

      const ranking = await getDailyRanking(DAY_ID);

      expect(summary(ranking)).toEqual([
        { points: 800, rank: 1, userId: "u-c" },
        { points: 800, rank: 2, userId: "u-b" },
        { points: 500, rank: 3, userId: "u-a" },
      ]);
    });

    it("counts only the newest guess of each user", async () => {
      mockDay(EditionStatus.ARCHIVED);
      vi.mocked(getGuessesByDayId).mockResolvedValue(
        newestFirst([
          guess({ minutesAgo: 40, points: 900, userId: "u-a", username: "Ana" }),
          guess({ minutesAgo: 5, points: 100, userId: "u-a", username: "Ana" }),
          guess({ minutesAgo: 20, points: 300, userId: "u-b", username: "Beto" }),
        ]),
      );

      const ranking = await getDailyRanking(DAY_ID);

      expect(summary(ranking)).toEqual([
        { points: 300, rank: 1, userId: "u-b" },
        { points: 100, rank: 2, userId: "u-a" },
      ]);
    });

    it("puts the hidden entries after every scored one, with no rank and hidden points", async () => {
      mockDay(EditionStatus.ACTIVE);
      vi.mocked(getGuessesByDayId).mockResolvedValue(
        newestFirst([
          personOnlyGuess("u-hidden", "Aaron", 600, 60),
          guess({ minutesAgo: 30, points: 0, userId: "u-zero", username: "Zoe" }),
          guess({ minutesAgo: 20, points: 400, userId: "u-four", username: "Yago" }),
        ]),
      );

      const ranking = await getDailyRanking(DAY_ID);

      expect(summary(ranking)).toEqual([
        { points: 400, rank: 1, userId: "u-four" },
        { points: 0, rank: 2, userId: "u-zero" },
        { points: -1, rank: null, userId: "u-hidden" },
      ]);
    });

    it("scores a guess that names the person and the tea while the names are hidden", async () => {
      mockDay(EditionStatus.ACTIVE);
      vi.mocked(getGuessesByDayId).mockResolvedValue(
        newestFirst([
          guess({
            minutesAgo: 10,
            personName: "Alguien",
            points: 350,
            teaName: "Un té",
            userId: "u-a",
            username: "Ana",
          }),
          guess({
            minutesAgo: 20,
            personName: "Alguien",
            points: 250,
            teaName: null,
            teaType: TeaType.GREEN,
            userId: "u-b",
            username: "Beto",
          }),
        ]),
      );

      const ranking = await getDailyRanking(DAY_ID);

      expect(summary(ranking)).toEqual([
        { points: 350, rank: 1, userId: "u-a" },
        { points: 250, rank: 2, userId: "u-b" },
      ]);
    });

    it("orders the hidden entries by username in Spanish, ignoring case and accents, then by userId", async () => {
      mockDay(EditionStatus.ACTIVE);
      vi.mocked(getGuessesByDayId).mockResolvedValue(
        newestFirst([
          personOnlyGuess("u-zoe", "Zoe", 200, 1),
          personOnlyGuess("u-nita", "Ñita", 900, 2),
          personOnlyGuess("u-nora", "Nora", 100, 3),
          personOnlyGuess("u-beto-2", "beto", 300, 4),
          personOnlyGuess("u-beto-1", "Beto", 50, 5),
          personOnlyGuess("u-alvaro", "Álvaro", 700, 6),
          personOnlyGuess("u-ana", "ana", 800, 7),
          guess({ minutesAgo: 8, points: 10, userId: "u-scored", username: "Marta" }),
        ]),
      );

      const ranking = await getDailyRanking(DAY_ID);

      expect(ranking!.map(({ userId }) => userId)).toEqual([
        "u-scored",
        "u-alvaro",
        "u-ana",
        "u-beto-1",
        "u-beto-2",
        "u-nora",
        "u-nita",
        "u-zoe",
      ]);
      expect(ranking![0]).toMatchObject({ points: 10, rank: 1 });
      for (const entry of ranking!.slice(1)) {
        expect(entry).toMatchObject({ points: -1, rank: null });
      }
    });

    it("carries the username of each entry", async () => {
      mockDay(EditionStatus.ACTIVE);
      vi.mocked(getGuessesByDayId).mockResolvedValue(
        newestFirst([
          personOnlyGuess("u-hidden", "Ñita", 200, 10),
          guess({ minutesAgo: 20, points: 400, userId: "u-a", username: "Ana" }),
        ]),
      );

      const ranking = await getDailyRanking(DAY_ID);

      expect(ranking!.map(({ userId, username }) => ({ userId, username }))).toEqual([
        { userId: "u-a", username: "Ana" },
        { userId: "u-hidden", username: "Ñita" },
      ]);
    });
  });

  describe("getOverallRanking", () => {
    it("gives a standard competition rank: tied points share a rank and the next one skips", async () => {
      vi.mocked(getGuessesByYear).mockResolvedValue(
        newestFirst([
          guess({ dayId: "d1", minutesAgo: 10, points: 900, userId: "u-top", username: "Zoe" }),
          guess({ dayId: "d1", minutesAgo: 20, points: 300, userId: "u-tie-b", username: "Carla" }),
          guess({ dayId: "d2", minutesAgo: 30, points: 200, userId: "u-tie-b", username: "Carla" }),
          guess({ dayId: "d1", minutesAgo: 40, points: 500, userId: "u-tie-a", username: "Beto" }),
          guess({ dayId: "d1", minutesAgo: 50, points: 100, userId: "u-last", username: "Ana" }),
        ]),
      );

      const ranking = await getOverallRanking(2026);

      expect(summary(ranking)).toEqual([
        { points: 900, rank: 1, userId: "u-top" },
        { points: 500, rank: 2, userId: "u-tie-a" },
        { points: 500, rank: 2, userId: "u-tie-b" },
        { points: 100, rank: 4, userId: "u-last" },
      ]);
    });

    it("orders tied users by username in Spanish, ignoring case and accents, then by userId", async () => {
      vi.mocked(getGuessesByYear).mockResolvedValue(
        newestFirst([
          guess({ dayId: "d1", minutesAgo: 1, points: 400, userId: "u-zoe", username: "Zoe" }),
          guess({ dayId: "d1", minutesAgo: 2, points: 400, userId: "u-nita", username: "Ñita" }),
          guess({ dayId: "d1", minutesAgo: 3, points: 400, userId: "u-nora", username: "Nora" }),
          guess({ dayId: "d1", minutesAgo: 4, points: 400, userId: "u-beto-2", username: "beto" }),
          guess({ dayId: "d1", minutesAgo: 5, points: 400, userId: "u-beto-1", username: "Beto" }),
          guess({ dayId: "d1", minutesAgo: 6, points: 400, userId: "u-alvaro", username: "Álvaro" }),
          guess({ dayId: "d1", minutesAgo: 7, points: 400, userId: "u-ana", username: "ana" }),
          guess({ dayId: "d1", minutesAgo: 8, points: 700, userId: "u-first", username: "Zacarías" }),
        ]),
      );

      const ranking = await getOverallRanking(2026);

      expect(ranking!.map(({ userId }) => userId)).toEqual([
        "u-first",
        "u-alvaro",
        "u-ana",
        "u-beto-1",
        "u-beto-2",
        "u-nora",
        "u-nita",
        "u-zoe",
      ]);
      expect(ranking![0].rank).toBe(1);
      for (const entry of ranking!.slice(1)) {
        expect(entry).toMatchObject({ points: 400, rank: 2 });
      }
    });

    it("counts the newest guess of each user per day and adds the days up", async () => {
      vi.mocked(getGuessesByYear).mockResolvedValue(
        newestFirst([
          guess({ dayId: "d1", minutesAgo: 60, points: 1000, userId: "u-a", username: "Ana" }),
          guess({ dayId: "d1", minutesAgo: 10, points: 100, userId: "u-a", username: "Ana" }),
          guess({ dayId: "d2", minutesAgo: 5, points: 250, userId: "u-a", username: "Ana" }),
          guess({ dayId: "d1", minutesAgo: 20, points: 300, userId: "u-b", username: "Beto" }),
        ]),
      );

      const ranking = await getOverallRanking(2026);

      expect(summary(ranking)).toEqual([
        { points: 350, rank: 1, userId: "u-a" },
        { points: 300, rank: 2, userId: "u-b" },
      ]);
    });
  });
});
