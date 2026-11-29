import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EditionStatus, Role, TeaType } from "@/generated/prisma/enums";
import {
  DayWithParticipationTeaStoryImages,
  getDayById,
  getEditionInfo,
  getGuessesByDayId,
  getGuessesByYear,
  getParticipantUserIds,
  TeaGuessWithGuessedIngredientsAndUser,
} from "@/lib/dal";
import { getDailyRanking, getOverallRanking } from "@/lib/services/ranking-service";

vi.mock("@/lib/dal", () => ({
  getDayById: vi.fn(),
  getEditionInfo: vi.fn(),
  getGuessesByDayId: vi.fn(),
  getGuessesByYear: vi.fn(),
  getParticipantUserIds: vi.fn(),
}));

const DAY_ID = "day-5";
const YEAR = 2026;
const AUTHOR = "Marisol";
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
  role = Role.USER,
  teaName = "Un té",
  teaType = TeaType.BLACK,
  userId,
  username,
}: {
  dayId?: string;
  minutesAgo?: number;
  personName?: null | string;
  points: number;
  role?: Role;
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
    user: { image: null, role, username },
    userId,
  };
}

/** Only the person guessed: while the names are hidden, its points are hidden too. */
function personOnlyGuess({
  minutesAgo = 0,
  personName = "Alguien",
  points = 200,
  role = Role.USER,
  userId,
  username,
}: {
  minutesAgo?: number;
  personName?: string;
  points?: number;
  role?: Role;
  userId: string;
  username: string;
}) {
  return guess({ minutesAgo, personName, points, role, teaName: null, teaType: null, userId, username });
}

/** The DAL hands guesses newest first. */
function newestFirst(guesses: TeaGuessWithGuessedIngredientsAndUser[]) {
  return guesses.toSorted((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

type Membership = { alsoEnrolled?: string[]; notEnrolled?: string[] };

/**
 * Who has a participation in the edition. By default every guesser but the managers does, so that a test about
 * managers also shows they appear whether or not they take part; `alsoEnrolled` and `notEnrolled` adjust it.
 */
function mockParticipants(
  guesses: TeaGuessWithGuessedIngredientsAndUser[],
  { alsoEnrolled = [], notEnrolled = [] }: Membership = {},
) {
  const enrolled = new Set(guesses.filter(({ user }) => user.role === Role.USER).map(({ userId }) => userId));
  for (const userId of alsoEnrolled) {
    enrolled.add(userId);
  }
  for (const userId of notEnrolled) {
    enrolled.delete(userId);
  }
  vi.mocked(getParticipantUserIds).mockResolvedValue([...enrolled]);
}

function mockDayGuesses(guesses: TeaGuessWithGuessedIngredientsAndUser[], membership?: Membership) {
  const sorted = newestFirst(guesses);
  vi.mocked(getGuessesByDayId).mockResolvedValue(sorted);
  mockParticipants(sorted, membership);
}

function mockYearGuesses(guesses: TeaGuessWithGuessedIngredientsAndUser[], membership?: Membership) {
  const sorted = newestFirst(guesses);
  vi.mocked(getGuessesByYear).mockResolvedValue(sorted);
  mockParticipants(sorted, membership);
}

function mockEdition(status: EditionStatus) {
  vi.mocked(getEditionInfo).mockResolvedValue({ lastDayNumber: 20, status, year: YEAR });
}

function mockDay(status: EditionStatus) {
  const day: DayWithParticipationTeaStoryImages = {
    createdAt: new Date("2026-11-01T12:00:00+01:00"),
    dayNumber: 5,
    id: DAY_ID,
    participation: { tea: null },
    updatedAt: new Date("2026-11-01T12:00:00+01:00"),
    year: YEAR,
  };
  vi.mocked(getDayById).mockResolvedValue(day);
  mockEdition(status);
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
      mockEdition(EditionStatus.ACTIVE);
      mockDayGuesses([]);

      expect(await getDailyRanking("missing")).toBeNull();
    });

    it("asks for the participants of the day's edition", async () => {
      mockDay(EditionStatus.ARCHIVED);
      mockDayGuesses([guess({ points: 500, userId: "u-a", username: "Ana" })]);

      await getDailyRanking(DAY_ID);

      expect(getGuessesByDayId).toHaveBeenCalledWith(DAY_ID);
      expect(getParticipantUserIds).toHaveBeenCalledWith(YEAR);
    });

    it("ranks participants 1..n by points, the earlier guess first on a tie", async () => {
      mockDay(EditionStatus.ARCHIVED);
      mockDayGuesses([
        guess({ minutesAgo: 30, points: 500, userId: "u-a", username: "Ana" }),
        guess({ minutesAgo: 10, points: 800, userId: "u-b", username: "Beto" }),
        guess({ minutesAgo: 50, points: 800, userId: "u-c", username: "Carla" }),
      ]);

      const ranking = await getDailyRanking(DAY_ID);

      expect(summary(ranking)).toEqual([
        { points: 800, rank: 1, userId: "u-c" },
        { points: 800, rank: 2, userId: "u-b" },
        { points: 500, rank: 3, userId: "u-a" },
      ]);
    });

    it("counts only the newest guess of each user", async () => {
      mockDay(EditionStatus.ARCHIVED);
      mockDayGuesses([
        guess({ minutesAgo: 40, points: 900, userId: "u-a", username: "Ana" }),
        guess({ minutesAgo: 5, points: 100, userId: "u-a", username: "Ana" }),
        guess({ minutesAgo: 20, points: 300, userId: "u-b", username: "Beto" }),
      ]);

      const ranking = await getDailyRanking(DAY_ID);

      expect(summary(ranking)).toEqual([
        { points: 300, rank: 1, userId: "u-b" },
        { points: 100, rank: 2, userId: "u-a" },
      ]);
    });

    it("shows the stored points of a guess that names the person and the tea while the names are hidden", async () => {
      mockDay(EditionStatus.ACTIVE);
      mockDayGuesses([
        guess({ minutesAgo: 10, personName: AUTHOR, points: 350, userId: "u-a", username: "Ana" }),
        guess({
          minutesAgo: 20,
          personName: AUTHOR,
          points: 250,
          teaName: null,
          teaType: TeaType.GREEN,
          userId: "u-b",
          username: "Beto",
        }),
        guess({ minutesAgo: 30, personName: "Marisa", points: 900, userId: "u-c", username: "Carla" }),
      ]);

      const ranking = await getDailyRanking(DAY_ID);

      expect(summary(ranking)).toEqual([
        { points: 900, rank: 1, userId: "u-c" },
        { points: 350, rank: 2, userId: "u-a" },
        { points: 250, rank: 3, userId: "u-b" },
      ]);
    });

    it("puts the person-only guesses after every ranked one while the names are hidden, with no rank and hidden points", async () => {
      mockDay(EditionStatus.ACTIVE);
      mockDayGuesses([
        personOnlyGuess({ minutesAgo: 60, personName: AUTHOR, points: 600, userId: "u-hidden", username: "Aaron" }),
        guess({ minutesAgo: 30, points: 0, userId: "u-zero", username: "Zoe" }),
        guess({ minutesAgo: 20, points: 400, userId: "u-four", username: "Yago" }),
      ]);

      const ranking = await getDailyRanking(DAY_ID);

      expect(summary(ranking)).toEqual([
        { points: 400, rank: 1, userId: "u-four" },
        { points: 0, rank: 2, userId: "u-zero" },
        { points: -1, rank: null, userId: "u-hidden" },
      ]);
    });

    it("orders the person-only guesses by username in Spanish, ignoring case and accents, then by userId", async () => {
      mockDay(EditionStatus.ACTIVE);
      mockDayGuesses([
        personOnlyGuess({ minutesAgo: 1, points: 200, userId: "u-zoe", username: "Zoe" }),
        personOnlyGuess({ minutesAgo: 2, points: 900, userId: "u-nita", username: "Ñita" }),
        personOnlyGuess({ minutesAgo: 3, points: 100, userId: "u-nora", username: "Nora" }),
        personOnlyGuess({ minutesAgo: 4, points: 300, userId: "u-beto-2", username: "beto" }),
        personOnlyGuess({ minutesAgo: 5, points: 50, userId: "u-beto-1", username: "Beto" }),
        personOnlyGuess({ minutesAgo: 6, points: 700, userId: "u-alvaro", username: "Álvaro" }),
        personOnlyGuess({ minutesAgo: 7, points: 800, userId: "u-ana", username: "ana" }),
        guess({ minutesAgo: 8, points: 10, userId: "u-scored", username: "Marta" }),
      ]);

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

    it("ranks a person-only guess by its stored points once the names are revealed", async () => {
      vi.setSystemTime(AFTER_THE_NAMES);
      mockDay(EditionStatus.ACTIVE);
      mockDayGuesses([
        guess({ minutesAgo: 30, personName: AUTHOR, points: 900, userId: "u-a", username: "Ana" }),
        guess({ minutesAgo: 20, points: 300, userId: "u-b", username: "Beto" }),
        personOnlyGuess({ minutesAgo: 10, personName: AUTHOR, points: 400, userId: "u-c", username: "Carla" }),
      ]);

      const ranking = await getDailyRanking(DAY_ID);

      expect(summary(ranking)).toEqual([
        { points: 900, rank: 1, userId: "u-a" },
        { points: 400, rank: 2, userId: "u-c" },
        { points: 300, rank: 3, userId: "u-b" },
      ]);
    });

    it("ranks a person-only guess by its stored points in an archived edition", async () => {
      mockDay(EditionStatus.ARCHIVED);
      mockDayGuesses([
        guess({ minutesAgo: 20, points: 100, userId: "u-b", username: "Beto" }),
        personOnlyGuess({ minutesAgo: 10, personName: AUTHOR, points: 200, userId: "u-c", username: "Carla" }),
      ]);

      const ranking = await getDailyRanking(DAY_ID);

      expect(summary(ranking)).toEqual([
        { points: 200, rank: 1, userId: "u-c" },
        { points: 100, rank: 2, userId: "u-b" },
      ]);
    });

    it("puts the managers after every participant, with no rank, whether or not they take part", async () => {
      mockDay(EditionStatus.ARCHIVED);
      mockDayGuesses(
        [
          guess({ minutesAgo: 10, points: 1000, role: Role.ADMIN, userId: "u-admin", username: "Admin" }),
          guess({ minutesAgo: 20, points: 900, role: Role.EXECUTEAVE, userId: "u-manager", username: "Gerente" }),
          guess({ minutesAgo: 30, points: 300, userId: "u-a", username: "Ana" }),
          guess({ minutesAgo: 40, points: 100, userId: "u-b", username: "Beto" }),
        ],
        { alsoEnrolled: ["u-manager"] },
      );

      const ranking = await getDailyRanking(DAY_ID);

      expect(summary(ranking)).toEqual([
        { points: 300, rank: 1, userId: "u-a" },
        { points: 100, rank: 2, userId: "u-b" },
        { points: 1000, rank: null, userId: "u-admin" },
        { points: 900, rank: null, userId: "u-manager" },
      ]);
    });

    it("orders the managers by points, then by username in Spanish, then by userId, not by the time of the guess", async () => {
      mockDay(EditionStatus.ARCHIVED);
      mockDayGuesses([
        guess({ minutesAgo: 1, points: 400, role: Role.ADMIN, userId: "u-zeta", username: "Zeta" }),
        guess({ minutesAgo: 2, points: 400, role: Role.EXECUTEAVE, userId: "u-alba-2", username: "alba" }),
        guess({ minutesAgo: 3, points: 400, role: Role.ADMIN, userId: "u-alba-1", username: "Álba" }),
        guess({ minutesAgo: 4, points: 100, role: Role.EXECUTEAVE, userId: "u-low", username: "Aaron" }),
        guess({ minutesAgo: 5, points: 700, role: Role.EXECUTEAVE, userId: "u-high", username: "Zacarías" }),
      ]);

      const ranking = await getDailyRanking(DAY_ID);

      expect(summary(ranking)).toEqual([
        { points: 700, rank: null, userId: "u-high" },
        { points: 400, rank: null, userId: "u-alba-1" },
        { points: 400, rank: null, userId: "u-alba-2" },
        { points: 400, rank: null, userId: "u-zeta" },
        { points: 100, rank: null, userId: "u-low" },
      ]);
    });

    it("hides a manager's person-only guess while the names are hidden and keeps it in the managers' group", async () => {
      mockDay(EditionStatus.ACTIVE);
      mockDayGuesses([
        personOnlyGuess({ minutesAgo: 1, role: Role.ADMIN, userId: "u-admin-z", username: "Zoila" }),
        personOnlyGuess({ minutesAgo: 2, role: Role.EXECUTEAVE, userId: "u-manager-b", username: "Bea" }),
        guess({ minutesAgo: 3, points: 0, role: Role.EXECUTEAVE, userId: "u-manager-zero", username: "Yolanda" }),
        guess({ minutesAgo: 4, points: 500, role: Role.ADMIN, userId: "u-admin", username: "Xavi" }),
        personOnlyGuess({ minutesAgo: 5, userId: "u-hidden", username: "Aaron" }),
        guess({ minutesAgo: 6, points: 50, userId: "u-a", username: "Ana" }),
      ]);

      const ranking = await getDailyRanking(DAY_ID);

      expect(summary(ranking)).toEqual([
        { points: 50, rank: 1, userId: "u-a" },
        { points: -1, rank: null, userId: "u-hidden" },
        { points: 500, rank: null, userId: "u-admin" },
        { points: 0, rank: null, userId: "u-manager-zero" },
        { points: -1, rank: null, userId: "u-manager-b" },
        { points: -1, rank: null, userId: "u-admin-z" },
      ]);
    });

    it("leaves out a user who neither takes part in the edition nor manages it", async () => {
      mockDay(EditionStatus.ACTIVE);
      mockDayGuesses(
        [
          guess({ minutesAgo: 10, points: 1000, userId: "u-outsider", username: "Fuera" }),
          personOnlyGuess({ minutesAgo: 15, userId: "u-outsider-hidden", username: "Ajeno" }),
          guess({ minutesAgo: 20, points: 300, userId: "u-a", username: "Ana" }),
        ],
        { notEnrolled: ["u-outsider", "u-outsider-hidden"] },
      );

      const ranking = await getDailyRanking(DAY_ID);

      expect(summary(ranking)).toEqual([{ points: 300, rank: 1, userId: "u-a" }]);
    });

    it("carries the username of each entry", async () => {
      mockDay(EditionStatus.ACTIVE);
      mockDayGuesses([
        guess({ minutesAgo: 5, points: 100, role: Role.ADMIN, userId: "u-admin", username: "CarlosC" }),
        personOnlyGuess({ minutesAgo: 10, userId: "u-hidden", username: "Ñita" }),
        guess({ minutesAgo: 20, points: 400, userId: "u-a", username: "Ana" }),
      ]);

      const ranking = await getDailyRanking(DAY_ID);

      expect(ranking!.map(({ userId, username }) => ({ userId, username }))).toEqual([
        { userId: "u-a", username: "Ana" },
        { userId: "u-hidden", username: "Ñita" },
        { userId: "u-admin", username: "CarlosC" },
      ]);
    });
  });

  describe("getOverallRanking", () => {
    beforeEach(() => {
      // Read only if the implementation still asks; the overall ranking no longer depends on the reveal.
      mockEdition(EditionStatus.ACTIVE);
    });

    it("asks for the guesses and the participants of that edition", async () => {
      mockYearGuesses([guess({ dayId: "d1", points: 100, userId: "u-a", username: "Ana" })]);

      await getOverallRanking(YEAR);

      expect(getGuessesByYear).toHaveBeenCalledWith(YEAR);
      expect(getParticipantUserIds).toHaveBeenCalledWith(YEAR);
    });

    it("gives a standard competition rank: tied points share a rank and the next one skips", async () => {
      mockYearGuesses([
        guess({ dayId: "d1", minutesAgo: 10, points: 900, userId: "u-top", username: "Zoe" }),
        guess({ dayId: "d1", minutesAgo: 20, points: 300, userId: "u-tie-b", username: "Carla" }),
        guess({ dayId: "d2", minutesAgo: 30, points: 200, userId: "u-tie-b", username: "Carla" }),
        guess({ dayId: "d1", minutesAgo: 40, points: 500, userId: "u-tie-a", username: "Beto" }),
        guess({ dayId: "d1", minutesAgo: 50, points: 100, userId: "u-last", username: "Ana" }),
      ]);

      const ranking = await getOverallRanking(YEAR);

      expect(summary(ranking)).toEqual([
        { points: 900, rank: 1, userId: "u-top" },
        { points: 500, rank: 2, userId: "u-tie-a" },
        { points: 500, rank: 2, userId: "u-tie-b" },
        { points: 100, rank: 4, userId: "u-last" },
      ]);
    });

    it("orders tied users by username in Spanish, ignoring case and accents, then by userId", async () => {
      mockYearGuesses([
        guess({ dayId: "d1", minutesAgo: 1, points: 400, userId: "u-zoe", username: "Zoe" }),
        guess({ dayId: "d1", minutesAgo: 2, points: 400, userId: "u-nita", username: "Ñita" }),
        guess({ dayId: "d1", minutesAgo: 3, points: 400, userId: "u-nora", username: "Nora" }),
        guess({ dayId: "d1", minutesAgo: 4, points: 400, userId: "u-beto-2", username: "beto" }),
        guess({ dayId: "d1", minutesAgo: 5, points: 400, userId: "u-beto-1", username: "Beto" }),
        guess({ dayId: "d1", minutesAgo: 6, points: 400, userId: "u-alvaro", username: "Álvaro" }),
        guess({ dayId: "d1", minutesAgo: 7, points: 400, userId: "u-ana", username: "ana" }),
        guess({ dayId: "d1", minutesAgo: 8, points: 700, userId: "u-first", username: "Zacarías" }),
      ]);

      const ranking = await getOverallRanking(YEAR);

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
      mockYearGuesses([
        guess({ dayId: "d1", minutesAgo: 60, points: 1000, userId: "u-a", username: "Ana" }),
        guess({ dayId: "d1", minutesAgo: 10, points: 100, userId: "u-a", username: "Ana" }),
        guess({ dayId: "d2", minutesAgo: 5, points: 250, userId: "u-a", username: "Ana" }),
        guess({ dayId: "d1", minutesAgo: 20, points: 300, userId: "u-b", username: "Beto" }),
      ]);

      const ranking = await getOverallRanking(YEAR);

      expect(summary(ranking)).toEqual([
        { points: 350, rank: 1, userId: "u-a" },
        { points: 300, rank: 2, userId: "u-b" },
      ]);
    });

    it("adds up the stored points while the names are hidden, person scores and person-only guesses included", async () => {
      mockYearGuesses([
        guess({ dayId: "d1", minutesAgo: 10, personName: AUTHOR, points: 1000, userId: "u-a", username: "Ana" }),
        guess({
          dayId: "d2",
          minutesAgo: 9,
          personName: "Invitada",
          points: 350,
          teaName: null,
          teaType: null,
          userId: "u-a",
          username: "Ana",
        }),
        guess({ dayId: "d1", minutesAgo: 8, points: 1200, userId: "u-b", username: "Beto" }),
      ]);

      const ranking = await getOverallRanking(YEAR);

      expect(summary(ranking)).toEqual([
        { points: 1350, rank: 1, userId: "u-a" },
        { points: 1200, rank: 2, userId: "u-b" },
      ]);
    });

    it("puts the managers after every participant with no rank, leaving the participants' ranks untouched", async () => {
      mockYearGuesses(
        [
          guess({ dayId: "d1", minutesAgo: 1, points: 2000, role: Role.ADMIN, userId: "u-admin", username: "Admin" }),
          guess({
            dayId: "d1",
            minutesAgo: 2,
            points: 900,
            role: Role.EXECUTEAVE,
            userId: "u-manager",
            username: "Gerente",
          }),
          guess({ dayId: "d1", minutesAgo: 3, points: 500, userId: "u-a", username: "Ana" }),
          guess({ dayId: "d1", minutesAgo: 4, points: 500, userId: "u-b", username: "Beto" }),
          guess({ dayId: "d1", minutesAgo: 5, points: 100, userId: "u-c", username: "Carla" }),
        ],
        { alsoEnrolled: ["u-manager"] },
      );

      const ranking = await getOverallRanking(YEAR);

      expect(summary(ranking)).toEqual([
        { points: 500, rank: 1, userId: "u-a" },
        { points: 500, rank: 1, userId: "u-b" },
        { points: 100, rank: 3, userId: "u-c" },
        { points: 2000, rank: null, userId: "u-admin" },
        { points: 900, rank: null, userId: "u-manager" },
      ]);
    });

    it("orders the managers by their total points, then by username in Spanish, then by userId", async () => {
      mockYearGuesses([
        guess({ dayId: "d1", minutesAgo: 1, points: 300, role: Role.ADMIN, userId: "u-zeta", username: "Zeta" }),
        guess({ dayId: "d2", minutesAgo: 2, points: 100, role: Role.ADMIN, userId: "u-zeta", username: "Zeta" }),
        guess({
          dayId: "d1",
          minutesAgo: 3,
          points: 400,
          role: Role.EXECUTEAVE,
          userId: "u-alba-2",
          username: "alba",
        }),
        guess({ dayId: "d1", minutesAgo: 4, points: 400, role: Role.ADMIN, userId: "u-alba-1", username: "Álba" }),
        guess({
          dayId: "d1",
          minutesAgo: 5,
          points: 900,
          role: Role.EXECUTEAVE,
          userId: "u-high",
          username: "Zacarías",
        }),
      ]);

      const ranking = await getOverallRanking(YEAR);

      expect(summary(ranking)).toEqual([
        { points: 900, rank: null, userId: "u-high" },
        { points: 400, rank: null, userId: "u-alba-1" },
        { points: 400, rank: null, userId: "u-alba-2" },
        { points: 400, rank: null, userId: "u-zeta" },
      ]);
    });

    it("leaves out a user who neither takes part in the edition nor manages it, and ranks without them", async () => {
      mockYearGuesses(
        [
          guess({ dayId: "d1", minutesAgo: 1, points: 1000, userId: "u-outsider", username: "Fuera" }),
          guess({ dayId: "d1", minutesAgo: 2, points: 500, userId: "u-a", username: "Ana" }),
          guess({ dayId: "d1", minutesAgo: 3, points: 300, userId: "u-b", username: "Beto" }),
        ],
        { notEnrolled: ["u-outsider"] },
      );

      const ranking = await getOverallRanking(YEAR);

      expect(summary(ranking)).toEqual([
        { points: 500, rank: 1, userId: "u-a" },
        { points: 300, rank: 2, userId: "u-b" },
      ]);
    });
  });
});
