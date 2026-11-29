import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { submitTeaGuess } from "@/app/actions/teaGuessActions";
import { TeaIngredient } from "@/generated/prisma/client";
import { Role, TeaType } from "@/generated/prisma/enums";
import {
  createTeaGuess,
  DayForGuessing,
  getAllGuesses,
  getDayForGuessing,
  requireSession,
  TeaGuessWithGuessedIngredients,
} from "@/lib/dal";
import { canUserGuessPerson, canUserGuessTea } from "@/lib/services/tea-guess-service";
import { calculatePersonNameScore } from "@/lib/tea-guess-scoring";

/**
 * A later guess keeps what the earlier one already had. The merge and the scoring run for real against a mocked
 * day; only the permission checks are mocked, so each case decides which submitted parts are allowed.
 */

vi.mock("@/lib/dal", () => ({
  createTeaGuess: vi.fn(),
  getAllGuesses: vi.fn(),
  getDayForGuessing: vi.fn(),
  getEditionInfo: vi.fn(),
  hasParticipation: vi.fn(),
  requireSession: vi.fn(),
}));
vi.mock("@/lib/services/tea-guess-service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/tea-guess-service")>()),
  canUserGuessPerson: vi.fn(),
  canUserGuessTea: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const DAY_ID = "day-1";
const USER_ID = "user-id";

function ingredient(id: string, name: string): TeaIngredient {
  return { createdAt: new Date(), id, name, updatedAt: new Date() };
}
const apple = ingredient("apple-id", "Manzana");
const lemon = ingredient("lemon-id", "Limón");
const cinnamon = ingredient("cinnamon-id", "Canela");

// Day 1 of 2025 belongs to Deinos: «Ruta del desierto», a rooibos with apple and lemon.
function dayOwnedBy(user: null | { id: string; username: string }, guestName: null | string = null): DayForGuessing {
  return {
    dayNumber: 1,
    participation: {
      guestName,
      tea: { ingredients: [apple, lemon], name: "Ruta del desierto", teaType: TeaType.ROOIBOS },
      user,
    },
    year: 2025,
  };
}
const deinosDay = dayOwnedBy({ id: "owner-id", username: "Deinos" });

// Before 10:00 a guess earns the full 200 time points; after 20:00 it earns none. Points are then whole numbers.
const MORNING = new Date("2025-12-01T09:00:00+01:00");
// Guessed ingredients score nothing today: the scoring compares the tea's ingredient names with the guessed ids.
// The ids are still stored. Known bug, left to the ingredients work; these cases expect it until then.
const INGREDIENT_POINTS = 0;
const LATER_MORNING = new Date("2025-12-01T09:30:00+01:00");
const EVENING = new Date("2025-12-01T21:00:00+01:00");

type Typed = { ingredients?: string[]; personName?: string; teaName?: string; teaType?: string };

function toForm({ ingredients, personName, teaName, teaType }: Typed): FormData {
  const formData = new FormData();
  if (teaName !== undefined) formData.append("teaName", teaName);
  if (teaType !== undefined) formData.append("teaType", teaType);
  if (personName !== undefined) formData.append("personName", personName);
  ingredients?.forEach((id, index) => formData.append(`ingredient-${index}`, id));
  return formData;
}

let guessSequence = 0;
function storedGuess(fields: {
  ingredients?: TeaIngredient[];
  personName?: string;
  points: number;
  teaName?: string;
  teaType?: TeaType;
}): TeaGuessWithGuessedIngredients {
  guessSequence += 1;
  return {
    createdAt: new Date("2025-12-01T08:00:00+01:00"),
    dayId: DAY_ID,
    guessedIngredients: fields.ingredients ?? [],
    guessedPersonName: fields.personName ?? null,
    guessedTeaName: fields.teaName ?? null,
    guessedTeaType: fields.teaType ?? null,
    id: `guess-${guessSequence}`,
    points: fields.points,
    updatedAt: new Date("2025-12-01T08:00:00+01:00"),
    userId: USER_ID,
  };
}

function session() {
  return {
    isAuth: true as const,
    role: Role.USER,
    user: {
      createdAt: new Date(),
      email: "nita@example.com",
      emailVerified: true,
      id: USER_ID,
      name: "Ñita",
      role: Role.USER,
      updatedAt: new Date(),
      username: "Ñita",
    },
    userId: USER_ID,
  };
}

/** The one row the action asked to store, with "not given" spelled one way whatever the action used. */
function savedRow() {
  expect(createTeaGuess).toHaveBeenCalledTimes(1);
  const [userId, dayId, guess, points] = vi.mocked(createTeaGuess).mock.calls[0];
  return {
    dayId,
    guess: {
      ingredients: [...(guess.ingredients ?? [])].sort(),
      personName: guess.personName || null,
      teaName: guess.teaName || null,
      teaType: guess.teaType || null,
    },
    points,
    userId,
  };
}

async function submitAt(now: Date, typed: Typed) {
  vi.setSystemTime(now);
  return submitTeaGuess(DAY_ID, null, toForm(typed));
}

describe("submitTeaGuess merges a later guess with the earlier one", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("ADVIENTEA_FAKE_NOW", "");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.mocked(requireSession).mockResolvedValue(session());
    vi.mocked(canUserGuessPerson).mockResolvedValue(true);
    vi.mocked(canUserGuessTea).mockResolvedValue(true);
    vi.mocked(getDayForGuessing).mockResolvedValue(deinosDay);
    vi.mocked(getAllGuesses).mockResolvedValue([]);
    vi.mocked(createTeaGuess).mockImplementation(async () => storedGuess({ points: 0 }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("reads the earlier guesses of this user and this day", async () => {
    await submitAt(MORNING, { teaName: "Ruta del desierto" });

    expect(getAllGuesses).toHaveBeenCalledWith(USER_ID, DAY_ID);
  });

  describe("a first guess is stored as today", () => {
    it("keeps a tea guess as it came, with no person and the points it scores now", async () => {
      const result = await submitAt(MORNING, {
        ingredients: [apple.id, lemon.id],
        teaName: "Ruta del desierto",
        teaType: TeaType.ROOIBOS,
      });

      expect(result.success).toBe(true);
      // 200 name + 200 type + ingredients + 200 time.
      expect(savedRow()).toEqual({
        dayId: DAY_ID,
        guess: {
          ingredients: [apple.id, lemon.id].sort(),
          personName: null,
          teaName: "Ruta del desierto",
          teaType: TeaType.ROOIBOS,
        },
        points: 600 + INGREDIENT_POINTS,
        userId: USER_ID,
      });
    });

    it("keeps a person-only guess as it came", async () => {
      const result = await submitAt(EVENING, { personName: "Deinos" });

      expect(result.success).toBe(true);
      // 200 person + 0 time after 20:00.
      expect(savedRow()).toMatchObject({
        guess: { ingredients: [], personName: "Deinos", teaName: null, teaType: null },
        points: 200,
      });
    });
  });

  describe("a later person-only guess keeps the earlier tea", () => {
    it("adds the person's points to the tea and time points scored in the morning", async () => {
      vi.mocked(getAllGuesses).mockResolvedValue([
        storedGuess({
          ingredients: [apple, lemon],
          points: 800,
          teaName: "Ruta del desierto",
          teaType: TeaType.ROOIBOS,
        }),
      ]);
      // After 20:00 the tea is no longer guessable; the carried tea is not checked again.
      vi.mocked(canUserGuessTea).mockResolvedValue(false);

      const result = await submitAt(EVENING, { personName: "Deinos" });

      expect(result.success).toBe(true);
      expect(savedRow()).toEqual({
        dayId: DAY_ID,
        guess: {
          ingredients: [apple.id, lemon.id].sort(),
          personName: "Deinos",
          teaName: "Ruta del desierto",
          teaType: TeaType.ROOIBOS,
        },
        points: 1000,
        userId: USER_ID,
      });
    });

    it("swaps the earlier person's points for the new person's", async () => {
      vi.mocked(getAllGuesses).mockResolvedValue([
        storedGuess({
          ingredients: [apple, lemon],
          personName: "Deinos",
          points: 1000,
          teaName: "Ruta del desierto",
          teaType: TeaType.ROOIBOS,
        }),
      ]);
      vi.mocked(canUserGuessTea).mockResolvedValue(false);

      await submitAt(EVENING, { personName: "Deino" });

      // 1000 − 200 for «Deinos» + 166 for «Deino» (one letter off six).
      expect(savedRow()).toMatchObject({
        guess: {
          ingredients: [apple.id, lemon.id].sort(),
          personName: "Deino",
          teaName: "Ruta del desierto",
          teaType: TeaType.ROOIBOS,
        },
        points: 966,
      });
    });

    it("carries an earlier person-only guess the same way, swapping only the person's points", async () => {
      vi.mocked(getAllGuesses).mockResolvedValue([storedGuess({ personName: "Deino", points: 166 })]);

      await submitAt(EVENING, { personName: "Deinos" });

      expect(savedRow()).toMatchObject({
        guess: { ingredients: [], personName: "Deinos", teaName: null, teaType: null },
        points: 200,
      });
    });

    it("merges only with the latest earlier guess", async () => {
      vi.mocked(getAllGuesses).mockResolvedValue([
        storedGuess({ ingredients: [apple], points: 500, teaName: "Ruta del desierto", teaType: TeaType.ROOIBOS }),
        storedGuess({ ingredients: [cinnamon], personName: "Deinos", points: 300, teaName: "Chai" }),
      ]);

      await submitAt(EVENING, { personName: "Deinos" });

      // The newest guess (first in the list) had no person: 500 + 200.
      expect(savedRow()).toMatchObject({
        guess: { ingredients: [apple.id], personName: "Deinos", teaName: "Ruta del desierto", teaType: "ROOIBOS" },
        points: 700,
      });
    });

    it("scores the person against a guest author's name", async () => {
      vi.mocked(getDayForGuessing).mockResolvedValue(dayOwnedBy(null, "Anónimo"));
      vi.mocked(getAllGuesses).mockResolvedValue([
        storedGuess({ personName: "Anónimo", points: 1000, teaName: "Ruta del desierto", teaType: TeaType.ROOIBOS }),
      ]);

      await submitAt(EVENING, { personName: "Sony" });

      expect(savedRow()).toMatchObject({
        guess: { personName: "Sony", teaName: "Ruta del desierto", teaType: TeaType.ROOIBOS },
        points: 1000 - 200 + calculatePersonNameScore("Anónimo", "Sony"),
      });
    });

    it("gives no person points when the author's account is gone, keeping the earlier points", async () => {
      vi.mocked(getDayForGuessing).mockResolvedValue(dayOwnedBy(null, null));
      vi.mocked(getAllGuesses).mockResolvedValue([
        storedGuess({ personName: "Deinos", points: 800, teaName: "Ruta del desierto", teaType: TeaType.ROOIBOS }),
      ]);

      await submitAt(EVENING, { personName: "Sony" });

      expect(savedRow()).toMatchObject({ guess: { personName: "Sony" }, points: 800 });
    });

    it.each([
      { day: null, name: "the day does not exist" },
      { day: { dayNumber: 1, participation: null, year: 2025 }, name: "nobody holds the day" },
      {
        day: { ...deinosDay, participation: { ...deinosDay.participation!, tea: null } },
        name: "the day has no tea",
      },
    ])("answers «Ese día no existe» when $name, keeping what was typed", async ({ day }) => {
      vi.mocked(getDayForGuessing).mockResolvedValue(day);
      vi.mocked(getAllGuesses).mockResolvedValue([
        storedGuess({ points: 800, teaName: "Ruta del desierto", teaType: TeaType.ROOIBOS }),
      ]);

      const result = await submitAt(EVENING, { personName: "Deinos" });

      expect(result.success).toBe(false);
      expect(result.message).toBe("Ese día no existe");
      expect(result.inputs).toMatchObject({ personName: "Deinos" });
      expect(createTeaGuess).not.toHaveBeenCalled();
    });
  });

  describe("a later guess with some tea replaces the whole tea part", () => {
    it("takes exactly the new tea, keeps the earlier person and scores it all now", async () => {
      vi.mocked(getAllGuesses).mockResolvedValue([
        storedGuess({
          ingredients: [cinnamon],
          personName: "Deinos",
          points: 400,
          teaName: "Chai",
          teaType: TeaType.BLACK,
        }),
      ]);
      // A carried person is not checked again.
      vi.mocked(canUserGuessPerson).mockResolvedValue(false);

      const result = await submitAt(LATER_MORNING, {
        ingredients: [apple.id],
        teaName: "Ruta del desierto",
        teaType: TeaType.ROOIBOS,
      });

      expect(result.success).toBe(true);
      // 200 name + 200 type + ingredients (one of two) + 200 time + 200 person.
      expect(savedRow()).toEqual({
        dayId: DAY_ID,
        guess: {
          ingredients: [apple.id],
          personName: "Deinos",
          teaName: "Ruta del desierto",
          teaType: TeaType.ROOIBOS,
        },
        points: 800 + INGREDIENT_POINTS,
        userId: USER_ID,
      });
    });

    it("takes no tea field from the earlier guess when the new one gives only some", async () => {
      vi.mocked(getAllGuesses).mockResolvedValue([
        storedGuess({
          ingredients: [apple, lemon],
          personName: "Deinos",
          points: 1000,
          teaName: "Chai",
          teaType: TeaType.ROOIBOS,
        }),
      ]);

      await submitAt(LATER_MORNING, { teaName: "Ruta del desierto" });

      // 200 name + 200 time + 200 person; type and ingredients are left out, not carried.
      expect(savedRow()).toMatchObject({
        guess: { ingredients: [], personName: "Deinos", teaName: "Ruta del desierto", teaType: null },
        points: 600,
      });
    });

    it("uses the new person when one is given", async () => {
      vi.mocked(getAllGuesses).mockResolvedValue([
        storedGuess({ personName: "Sony", points: 300, teaName: "Chai", teaType: TeaType.BLACK }),
      ]);

      await submitAt(LATER_MORNING, { personName: "Deinos", teaName: "Ruta del desierto", teaType: TeaType.ROOIBOS });

      // 200 name + 200 type + 200 time + 200 person.
      expect(savedRow()).toMatchObject({
        guess: { personName: "Deinos", teaName: "Ruta del desierto", teaType: TeaType.ROOIBOS },
        points: 800,
      });
    });

    it("stays without a person when the earlier guess had none", async () => {
      vi.mocked(getAllGuesses).mockResolvedValue([storedGuess({ points: 200, teaName: "Chai" })]);

      await submitAt(LATER_MORNING, { teaName: "Ruta del desierto" });

      expect(savedRow()).toMatchObject({
        guess: { ingredients: [], personName: null, teaName: "Ruta del desierto", teaType: null },
        points: 400,
      });
    });
  });

  describe("the submitted parts are still checked", () => {
    it("refuses a person the user may not guess, even with an earlier tea to carry", async () => {
      vi.mocked(getAllGuesses).mockResolvedValue([
        storedGuess({ points: 800, teaName: "Ruta del desierto", teaType: TeaType.ROOIBOS }),
      ]);
      vi.mocked(canUserGuessPerson).mockResolvedValue(false);

      const result = await submitAt(EVENING, { personName: "Deinos" });

      expect(result.success).toBe(false);
      expect(result.message).toBe("No puedes adivinar la persona de este día");
      expect(result.inputs).toMatchObject({ personName: "Deinos" });
      expect(createTeaGuess).not.toHaveBeenCalled();
    });

    it("refuses a tea the user may not guess, even with an earlier person to carry", async () => {
      vi.mocked(getAllGuesses).mockResolvedValue([storedGuess({ personName: "Deinos", points: 200 })]);
      vi.mocked(canUserGuessTea).mockResolvedValue(false);

      const result = await submitAt(EVENING, { teaName: "Ruta del desierto" });

      expect(result.success).toBe(false);
      expect(result.message).toBe("No puedes adivinar el té de este día");
      expect(result.inputs).toMatchObject({ teaName: "Ruta del desierto" });
      expect(createTeaGuess).not.toHaveBeenCalled();
    });
  });
});
