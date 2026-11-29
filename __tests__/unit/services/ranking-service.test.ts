import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EditionStatus, TeaType } from "@/generated/prisma/enums";
import {
  DayForGuessing,
  getAllParticipations,
  getDayForGuessing,
  getEditionInfo,
  getGuessesByDayId,
  getGuessesByYear,
  ParticipationWithDayAndTeaAndUser,
  TeaGuessWithGuessedIngredientsAndUser,
} from "@/lib/dal";
import { getDailyRanking, getOverallRanking } from "@/lib/services/ranking-service";
import { calculatePersonNameScore } from "@/lib/tea-guess-scoring";

vi.mock("@/lib/dal", () => ({
  getAllParticipations: vi.fn(),
  getDayForGuessing: vi.fn(),
  getEditionInfo: vi.fn(),
  getGuessesByDayId: vi.fn(),
  getGuessesByYear: vi.fn(),
}));

const DAY_ID = "day-5";
const AUTHOR = "Marisol";
const GUEST_AUTHOR = "Invitada";
// Day 5 of an edition of 20 days: on 6 December the names are still hidden (they come out on day 20 at 20:00).
const BEFORE_THE_NAMES = new Date("2026-12-06T12:00:00+01:00");
const AFTER_THE_NAMES = new Date("2026-12-20T20:30:00+01:00");

let sequence = 0;

/** A guess as the DAL returns it. `minutesAgo` sets createdAt; a bigger number is an earlier guess. */
function guess({
  dayId = DAY_ID,
  minutesAgo = 0,
  personName = null,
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
function personOnlyGuess(userId: string, username: string, points = 200, minutesAgo = 0, personName = "Alguien") {
  return guess({ minutesAgo, personName, points, teaName: null, teaType: null, userId, username });
}

/** The DAL hands guesses newest first. */
function newestFirst(guesses: TeaGuessWithGuessedIngredientsAndUser[]) {
  return guesses.toSorted((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

type Author = { guestName: null | string; username: null | string };

const USER_AUTHOR: Author = { guestName: null, username: AUTHOR };

function mockEdition(status: EditionStatus) {
  vi.mocked(getEditionInfo).mockResolvedValue({ lastDayNumber: 20, status, year: 2026 });
}

function mockDay(status: EditionStatus, author: Author = USER_AUTHOR) {
  const day: DayForGuessing = {
    dayNumber: 5,
    participation: {
      guestName: author.guestName,
      tea: { ingredients: [], name: "Un té", teaType: TeaType.BLACK },
      user: author.username === null ? null : { id: "u-author", username: author.username },
    },
    year: 2026,
  };
  vi.mocked(getDayForGuessing).mockResolvedValue(day);
  mockEdition(status);
}

/** Day d1 is held by the user AUTHOR, day d2 by the guest GUEST_AUTHOR; a third participation has no day yet. */
function mockParticipations() {
  vi.mocked(getAllParticipations).mockResolvedValue([
    { day: { dayNumber: 1, id: "d1", year: 2026 }, guestName: null, id: "p1", user: { id: "u-x", username: AUTHOR } },
    { day: { dayNumber: 2, id: "d2", year: 2026 }, guestName: GUEST_AUTHOR, id: "p2", user: null },
    { day: null, guestName: null, id: "p3", user: { id: "u-y", username: "SinDía" } },
  ] as unknown as ParticipationWithDayAndTeaAndUser[]);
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
      vi.mocked(getDayForGuessing).mockResolvedValue(null);
      mockEdition(EditionStatus.ACTIVE);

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

    it("keeps a person-only guess hidden while the names are hidden, even when it names the author", async () => {
      mockDay(EditionStatus.ACTIVE);
      vi.mocked(getGuessesByDayId).mockResolvedValue(
        newestFirst([
          personOnlyGuess("u-hidden", "Aaron", 400, 10, AUTHOR),
          guess({ minutesAgo: 20, points: 100, userId: "u-a", username: "Ana" }),
        ]),
      );

      const ranking = await getDailyRanking(DAY_ID);

      expect(summary(ranking)).toEqual([
        { points: 100, rank: 1, userId: "u-a" },
        { points: -1, rank: null, userId: "u-hidden" },
      ]);
    });

    it("shows a guess that names the person and the tea without its person score while the names are hidden", async () => {
      mockDay(EditionStatus.ACTIVE);
      vi.mocked(getGuessesByDayId).mockResolvedValue(
        newestFirst([
          guess({ minutesAgo: 10, personName: AUTHOR, points: 350, teaName: "Un té", userId: "u-a", username: "Ana" }),
          guess({
            minutesAgo: 20,
            personName: AUTHOR,
            points: 250,
            teaName: null,
            teaType: TeaType.GREEN,
            userId: "u-b",
            username: "Beto",
          }),
        ]),
      );

      const ranking = await getDailyRanking(DAY_ID);

      // The exact author name scores 200.
      expect(summary(ranking)).toEqual([
        { points: 150, rank: 1, userId: "u-a" },
        { points: 50, rank: 2, userId: "u-b" },
      ]);
    });

    it("orders and ranks by the points without the person score while the names are hidden", async () => {
      mockDay(EditionStatus.ACTIVE);
      const partial = calculatePersonNameScore(AUTHOR, "Marisa");
      expect(partial).toBeGreaterThan(0);
      vi.mocked(getGuessesByDayId).mockResolvedValue(
        newestFirst([
          guess({ minutesAgo: 30, personName: AUTHOR, points: 900, userId: "u-a", username: "Ana" }),
          guess({ minutesAgo: 20, points: 800, userId: "u-b", username: "Beto" }),
          guess({ minutesAgo: 10, personName: "Marisa", points: 760, userId: "u-c", username: "Carla" }),
        ]),
      );

      const ranking = await getDailyRanking(DAY_ID);

      expect(summary(ranking)).toEqual([
        { points: 800, rank: 1, userId: "u-b" },
        { points: 700, rank: 2, userId: "u-a" },
        { points: 760 - partial, rank: 3, userId: "u-c" },
      ]);
    });

    it("breaks a tie of the reduced points by the earlier guess", async () => {
      mockDay(EditionStatus.ACTIVE);
      vi.mocked(getGuessesByDayId).mockResolvedValue(
        newestFirst([
          guess({ minutesAgo: 10, personName: AUTHOR, points: 1000, userId: "u-a", username: "Ana" }),
          guess({ minutesAgo: 30, points: 800, userId: "u-b", username: "Beto" }),
        ]),
      );

      const ranking = await getDailyRanking(DAY_ID);

      expect(summary(ranking)).toEqual([
        { points: 800, rank: 1, userId: "u-b" },
        { points: 800, rank: 2, userId: "u-a" },
      ]);
    });

    it("takes the person score against a guest author", async () => {
      mockDay(EditionStatus.ACTIVE, { guestName: GUEST_AUTHOR, username: null });
      vi.mocked(getGuessesByDayId).mockResolvedValue(
        newestFirst([guess({ minutesAgo: 10, personName: GUEST_AUTHOR, points: 600, userId: "u-a", username: "Ana" })]),
      );

      const ranking = await getDailyRanking(DAY_ID);

      expect(summary(ranking)).toEqual([{ points: 400, rank: 1, userId: "u-a" }]);
    });

    it("takes nothing off when the day has no author name", async () => {
      mockDay(EditionStatus.ACTIVE, { guestName: null, username: null });
      vi.mocked(getGuessesByDayId).mockResolvedValue(
        newestFirst([guess({ minutesAgo: 10, personName: AUTHOR, points: 600, userId: "u-a", username: "Ana" })]),
      );

      const ranking = await getDailyRanking(DAY_ID);

      expect(summary(ranking)).toEqual([{ points: 600, rank: 1, userId: "u-a" }]);
    });

    it("shows the stored points of every guess once the names are revealed", async () => {
      vi.setSystemTime(AFTER_THE_NAMES);
      mockDay(EditionStatus.ACTIVE);
      vi.mocked(getGuessesByDayId).mockResolvedValue(
        newestFirst([
          guess({ minutesAgo: 30, personName: AUTHOR, points: 900, userId: "u-a", username: "Ana" }),
          guess({ minutesAgo: 20, points: 800, userId: "u-b", username: "Beto" }),
          personOnlyGuess("u-c", "Carla", 400, 10, AUTHOR),
        ]),
      );

      const ranking = await getDailyRanking(DAY_ID);

      expect(summary(ranking)).toEqual([
        { points: 900, rank: 1, userId: "u-a" },
        { points: 800, rank: 2, userId: "u-b" },
        { points: 400, rank: 3, userId: "u-c" },
      ]);
    });

    it("shows the stored points in an archived edition", async () => {
      mockDay(EditionStatus.ARCHIVED);
      vi.mocked(getGuessesByDayId).mockResolvedValue(
        newestFirst([
          guess({ minutesAgo: 30, personName: AUTHOR, points: 900, userId: "u-a", username: "Ana" }),
          guess({ minutesAgo: 20, points: 800, userId: "u-b", username: "Beto" }),
        ]),
      );

      const ranking = await getDailyRanking(DAY_ID);

      expect(summary(ranking)).toEqual([
        { points: 900, rank: 1, userId: "u-a" },
        { points: 800, rank: 2, userId: "u-b" },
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
    beforeEach(() => {
      mockEdition(EditionStatus.ARCHIVED);
      mockParticipations();
    });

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

    describe("person scores", () => {
      // Ana names both authors right: 1000 - 200 on d1 and 500 - 200 on d2. Carla only the first: 900 - 200 + 400.
      const guesses = () =>
        newestFirst([
          guess({ dayId: "d1", minutesAgo: 10, personName: AUTHOR, points: 1000, userId: "u-a", username: "Ana" }),
          guess({ dayId: "d2", minutesAgo: 9, personName: GUEST_AUTHOR, points: 500, userId: "u-a", username: "Ana" }),
          guess({ dayId: "d1", minutesAgo: 8, points: 1200, userId: "u-b", username: "Beto" }),
          guess({ dayId: "d1", minutesAgo: 7, personName: AUTHOR, points: 900, userId: "u-c", username: "Carla" }),
          guess({ dayId: "d2", minutesAgo: 6, points: 400, userId: "u-c", username: "Carla" }),
          guess({ dayId: "d1", minutesAgo: 5, points: 300, userId: "u-d", username: "Dani" }),
        ]);

      it("adds up the points without the person score while the names are hidden, with competition ranks", async () => {
        mockEdition(EditionStatus.ACTIVE);
        vi.mocked(getGuessesByYear).mockResolvedValue(guesses());

        const ranking = await getOverallRanking(2026);

        expect(summary(ranking)).toEqual([
          { points: 1200, rank: 1, userId: "u-b" },
          { points: 1100, rank: 2, userId: "u-a" },
          { points: 1100, rank: 2, userId: "u-c" },
          { points: 300, rank: 4, userId: "u-d" },
        ]);
      });

      it("adds up the stored points once the names are revealed", async () => {
        vi.setSystemTime(AFTER_THE_NAMES);
        mockEdition(EditionStatus.ACTIVE);
        vi.mocked(getGuessesByYear).mockResolvedValue(guesses());

        const ranking = await getOverallRanking(2026);

        expect(summary(ranking)).toEqual([
          { points: 1500, rank: 1, userId: "u-a" },
          { points: 1300, rank: 2, userId: "u-c" },
          { points: 1200, rank: 3, userId: "u-b" },
          { points: 300, rank: 4, userId: "u-d" },
        ]);
      });

      it("adds up the stored points in an archived edition", async () => {
        vi.mocked(getGuessesByYear).mockResolvedValue(guesses());

        const ranking = await getOverallRanking(2026);

        expect(summary(ranking)).toEqual([
          { points: 1500, rank: 1, userId: "u-a" },
          { points: 1300, rank: 2, userId: "u-c" },
          { points: 1200, rank: 3, userId: "u-b" },
          { points: 300, rank: 4, userId: "u-d" },
        ]);
      });

      it("takes the person score off the newest guess of each day, a person-only one included", async () => {
        mockEdition(EditionStatus.ACTIVE);
        vi.mocked(getGuessesByYear).mockResolvedValue(
          newestFirst([
            guess({ dayId: "d1", minutesAgo: 60, points: 1000, userId: "u-a", username: "Ana" }),
            guess({ dayId: "d1", minutesAgo: 10, personName: AUTHOR, points: 700, userId: "u-a", username: "Ana" }),
            guess({
              dayId: "d2",
              minutesAgo: 5,
              personName: GUEST_AUTHOR,
              points: 350,
              teaName: null,
              teaType: null,
              userId: "u-a",
              username: "Ana",
            }),
          ]),
        );

        const ranking = await getOverallRanking(2026);

        expect(summary(ranking)).toEqual([{ points: 500 + 150, rank: 1, userId: "u-a" }]);
      });

      it("takes nothing off a guess of a day that no participation holds", async () => {
        mockEdition(EditionStatus.ACTIVE);
        vi.mocked(getGuessesByYear).mockResolvedValue(
          newestFirst([
            guess({ dayId: "d-empty", minutesAgo: 5, personName: AUTHOR, points: 600, userId: "u-a", username: "Ana" }),
          ]),
        );

        const ranking = await getOverallRanking(2026);

        expect(summary(ranking)).toEqual([{ points: 600, rank: 1, userId: "u-a" }]);
      });
    });
  });
});
