import { revalidatePath } from "next/cache";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { submitTeaGuess } from "@/app/actions/teaGuessActions";
import { TeaIngredient } from "@/generated/prisma/client";
import { Role, TeaType } from "@/generated/prisma/enums";
import {
  createTeaGuess,
  DayForGuessing,
  getDayForGuessing,
  getLastGuess,
  requireSession,
  TeaGuessWithGuessedIngredients,
} from "@/lib/dal";
import { UnauthenticatedError } from "@/lib/errors";
import { canUserGuessPerson, canUserGuessTea } from "@/lib/services/tea-guess-service";

/**
 * The action's plumbing: session, validation, which parts are checked, the answers and what reaches the DAL. The
 * scoring runs for real against a mocked day; the stored sections are covered by the integration suite.
 */

vi.mock("@/lib/dal", () => ({
  createTeaGuess: vi.fn(),
  getAllGuesses: vi.fn(),
  getDayForGuessing: vi.fn(),
  getEditionInfo: vi.fn(),
  getLastGuess: vi.fn(),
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
const GENERIC_ERROR = "No se pudo guardar tu respuesta. Inténtalo de nuevo.";

function ingredient(id: string, name: string): TeaIngredient {
  return { createdAt: new Date(), id, name, updatedAt: new Date() };
}
const apple = ingredient("apple-id", "Manzana");
const lemon = ingredient("lemon-id", "Limón");

// Day 1 of 2025 belongs to Deinos: «Ruta del desierto», a rooibos with apple and lemon.
const deinosDay: DayForGuessing = {
  dayNumber: 1,
  participation: {
    guestName: null,
    tea: { ingredients: [apple, lemon], name: "Ruta del desierto", teaType: TeaType.ROOIBOS },
    user: { id: "owner-id", username: "Deinos" },
  },
  year: 2025,
};

// Before 11:00 a guess earns the full 200 time points. Guessed ingredients score nothing today: the scoring
// compares the tea's ingredient names with the guessed ids. Known bug, left to the ingredients work.
const MORNING = new Date("2025-12-01T09:00:00+01:00");
const INGREDIENT_POINTS = 0;

type Typed = { ingredients?: string[]; personName?: string; teaName?: string; teaType?: string };

function toForm({ ingredients, personName, teaName, teaType }: Typed): FormData {
  const formData = new FormData();
  if (teaName !== undefined) formData.append("teaName", teaName);
  if (teaType !== undefined) formData.append("teaType", teaType);
  if (personName !== undefined) formData.append("personName", personName);
  ingredients?.forEach((id, index) => formData.append(`ingredient-${index}`, id));
  return formData;
}

const fullGuess = {
  ingredients: [apple.id, lemon.id],
  personName: "Deinos",
  teaName: "Ruta del desierto",
  teaType: TeaType.ROOIBOS,
};

/** The user's latest stored guess, with odd section points so a kept section is recognisable. */
function previousGuess(
  fields: Partial<{ ingredients: TeaIngredient[]; personName: string; teaName: string; teaType: TeaType }> = {},
): TeaGuessWithGuessedIngredients {
  return {
    createdAt: new Date("2025-12-01T08:00:00+01:00"),
    dayId: DAY_ID,
    guessedIngredients: fields.ingredients ?? [],
    guessedPersonName: fields.personName ?? null,
    guessedTeaName: fields.teaName ?? null,
    guessedTeaType: fields.teaType ?? null,
    id: "guess-previous",
    ingredientsPoints: 7,
    personPoints: 11,
    points: 7 + 11 + 13 + 17 + 19,
    teaNamePoints: 13,
    teaTypePoints: 17,
    timePoints: 19,
    updatedAt: new Date("2025-12-01T08:00:00+01:00"),
    userId: USER_ID,
  };
}

function sessionOf(role: Role) {
  return {
    isAuth: true as const,
    role,
    user: {
      createdAt: new Date(),
      email: "nita@example.com",
      emailVerified: true,
      id: USER_ID,
      name: "Ñita",
      role,
      updatedAt: new Date(),
      username: "Ñita",
    },
    userId: USER_ID,
  };
}

async function submit(typed: Typed) {
  return submitTeaGuess(DAY_ID, null, toForm(typed));
}

describe("submitTeaGuess", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("ADVIENTEA_FAKE_NOW", "");
    vi.useFakeTimers({ now: MORNING, toFake: ["Date"] });
    vi.mocked(requireSession).mockResolvedValue(sessionOf(Role.USER));
    vi.mocked(canUserGuessPerson).mockResolvedValue(true);
    vi.mocked(canUserGuessTea).mockResolvedValue(true);
    vi.mocked(getDayForGuessing).mockResolvedValue(deinosDay);
    vi.mocked(getLastGuess).mockResolvedValue(null);
    vi.mocked(createTeaGuess).mockImplementation(async () => previousGuess());
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe("a first guess", () => {
    it("is stored with its fields, its sections scored now and their total", async () => {
      const result = await submit(fullGuess);

      expect(result.success, result.message).toBe(true);
      expect(createTeaGuess).toHaveBeenCalledTimes(1);
      const [userId, dayId, guess, score] = vi.mocked(createTeaGuess).mock.calls[0];
      expect({ dayId, userId }).toEqual({ dayId: DAY_ID, userId: USER_ID });
      expect({ ...guess, ingredients: [...(guess.ingredients ?? [])].sort() }).toMatchObject({
        ...fullGuess,
        ingredients: [apple.id, lemon.id].sort(),
      });
      expect(score).toEqual({
        ingredients: INGREDIENT_POINTS,
        person: 200,
        teaName: 200,
        teaType: 200,
        time: 200,
        total: 800 + INGREDIENT_POINTS,
      });
      expect(revalidatePath).toHaveBeenCalledWith("/teaDay");
    });

    it("reads the user's latest guess of that day", async () => {
      await submit(fullGuess);

      expect(getLastGuess).toHaveBeenCalledWith(USER_ID, DAY_ID);
    });

    it.each([Role.USER, Role.EXECUTEAVE, Role.ADMIN])("gives both checks the day and a %s viewer", async (role) => {
      vi.mocked(requireSession).mockResolvedValue(sessionOf(role));

      await submit(fullGuess);

      const viewer = expect.objectContaining({ role, userId: USER_ID });
      expect(canUserGuessPerson).toHaveBeenCalledWith(DAY_ID, viewer);
      expect(canUserGuessTea).toHaveBeenCalledWith(DAY_ID, viewer);
    });
  });

  describe("only the fields that change are checked", () => {
    it("lets a new tea through when the person may no longer be guessed but is resent unchanged", async () => {
      vi.mocked(getLastGuess).mockResolvedValue(previousGuess({ personName: "Deinos", teaName: "Chai" }));
      vi.mocked(canUserGuessPerson).mockResolvedValue(false);

      const result = await submit({ personName: "Deinos", teaName: "Ruta del desierto" });

      expect(result.success, result.message).toBe(true);
      expect(createTeaGuess).toHaveBeenCalledTimes(1);
    });

    it("lets a new person through when the tea may no longer be guessed but is resent unchanged", async () => {
      vi.mocked(getLastGuess).mockResolvedValue(
        previousGuess({
          ingredients: [lemon, apple],
          personName: "Sony",
          teaName: "Ruta del desierto",
          teaType: TeaType.ROOIBOS,
        }),
      );
      vi.mocked(canUserGuessTea).mockResolvedValue(false);

      const result = await submit(fullGuess);

      expect(result.success, result.message).toBe(true);
      expect(createTeaGuess).toHaveBeenCalledTimes(1);
    });

    it("lets a new person through when the tea fields are left empty", async () => {
      vi.mocked(getLastGuess).mockResolvedValue(previousGuess({ personName: "Sony", teaName: "Ruta del desierto" }));
      vi.mocked(canUserGuessTea).mockResolvedValue(false);

      const result = await submit({ personName: "Deinos" });

      expect(result.success, result.message).toBe(true);
      expect(createTeaGuess).toHaveBeenCalledTimes(1);
    });

    it("refuses a changed person with today's message, keeping what was typed", async () => {
      vi.mocked(getLastGuess).mockResolvedValue(previousGuess({ personName: "Sony", teaName: "Ruta del desierto" }));
      vi.mocked(canUserGuessPerson).mockResolvedValue(false);

      const result = await submit({ personName: "Deinos", teaName: "Ruta del desierto" });

      expect(result.success).toBe(false);
      expect(result.message).toBe("No puedes adivinar la persona de este día");
      expect(result.inputs).toMatchObject({ personName: "Deinos", teaName: "Ruta del desierto" });
      expect(createTeaGuess).not.toHaveBeenCalled();
    });

    it.each([
      { name: "the name", typed: { personName: "Deinos", teaName: "Chai" } },
      { name: "the type", typed: { personName: "Deinos", teaType: TeaType.BLACK } },
      { name: "the ingredients", typed: { ingredients: [apple.id], personName: "Deinos" } },
    ])("refuses a changed tea ($name) with today's message, keeping what was typed", async ({ typed }) => {
      vi.mocked(getLastGuess).mockResolvedValue(
        previousGuess({
          ingredients: [apple, lemon],
          personName: "Deinos",
          teaName: "Ruta del desierto",
          teaType: TeaType.ROOIBOS,
        }),
      );
      vi.mocked(canUserGuessTea).mockResolvedValue(false);

      const result = await submit(typed);

      expect(result.success).toBe(false);
      expect(result.message).toBe("No puedes adivinar el té de este día");
      expect(result.inputs).toMatchObject({ personName: "Deinos" });
      expect(createTeaGuess).not.toHaveBeenCalled();
    });

    it("refuses an outsider's first guess with the person's message", async () => {
      vi.mocked(canUserGuessPerson).mockResolvedValue(false);
      vi.mocked(canUserGuessTea).mockResolvedValue(false);

      const result = await submit(fullGuess);

      expect(result.success).toBe(false);
      expect(result.message).toBe("No puedes adivinar la persona de este día");
      expect(createTeaGuess).not.toHaveBeenCalled();
    });

    it("refuses an outsider's tea-only first guess with the tea's message", async () => {
      vi.mocked(canUserGuessPerson).mockResolvedValue(false);
      vi.mocked(canUserGuessTea).mockResolvedValue(false);

      const result = await submit({ teaName: "Ruta del desierto" });

      expect(result.success).toBe(false);
      expect(result.message).toBe("No puedes adivinar el té de este día");
      expect(createTeaGuess).not.toHaveBeenCalled();
    });
  });

  describe("an attempt that changes nothing", () => {
    const previous = previousGuess({
      ingredients: [lemon, apple],
      personName: "Deinos",
      teaName: "Ruta del desierto",
      teaType: TeaType.ROOIBOS,
    });

    it.each([
      { name: "every field resent as it was, ingredients in another order", typed: fullGuess },
      { name: "only the person resent", typed: { personName: "Deinos" } },
      { name: "only the ingredients resent", typed: { ingredients: [apple.id, lemon.id] } },
      { name: "the name and the type resent", typed: { teaName: "Ruta del desierto", teaType: TeaType.ROOIBOS } },
    ])("is refused and stores nothing: $name", async ({ typed }) => {
      vi.mocked(getLastGuess).mockResolvedValue(previous);
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      const result = await submit(typed);

      expect(result.success).toBe(false);
      expect(result.message).toBe("No has cambiado nada.");
      expect(result.inputs).toBeDefined();
      expect(result.inputs).toMatchObject(
        Object.fromEntries(Object.entries(typed).filter(([key]) => key !== "ingredients")),
      );
      expect(warn).toHaveBeenCalledWith("[submitTeaGuess] rejected: nothing changed");
      expect(createTeaGuess).not.toHaveBeenCalled();
    });

    it("is refused even when nothing it resends may be guessed any more", async () => {
      vi.mocked(getLastGuess).mockResolvedValue(previous);
      vi.mocked(canUserGuessPerson).mockResolvedValue(false);
      vi.mocked(canUserGuessTea).mockResolvedValue(false);
      vi.spyOn(console, "warn").mockImplementation(() => {});

      const result = await submit(fullGuess);

      expect(result.success).toBe(false);
      expect(result.message).toBe("No has cambiado nada.");
      expect(result.inputs).toMatchObject({ personName: "Deinos", teaName: "Ruta del desierto", teaType: "ROOIBOS" });
      expect(createTeaGuess).not.toHaveBeenCalled();
    });

    it("is stored when one ingredient differs", async () => {
      vi.mocked(getLastGuess).mockResolvedValue(previous);

      const result = await submit({ ...fullGuess, ingredients: [apple.id] });

      expect(result.success, result.message).toBe(true);
      expect(createTeaGuess).toHaveBeenCalledTimes(1);
    });
  });

  describe("a failed answer keeps what was typed", () => {
    it("without a session, read before the session is asked for", async () => {
      vi.mocked(requireSession).mockRejectedValue(new UnauthenticatedError());

      const result = await submit(fullGuess);

      expect(result.success).toBe(false);
      expect(result.message).toBe("Debes iniciar sesión");
      expect(result.inputs).toMatchObject({
        ingredients: [apple.id, lemon.id],
        personName: "Deinos",
        teaName: "Ruta del desierto",
        teaType: "ROOIBOS",
      });
      expect(createTeaGuess).not.toHaveBeenCalled();
    });

    it("on a validation error", async () => {
      const result = await submit({ personName: "", teaName: "   " });

      expect(result.success).toBe(false);
      expect(result.errors).toBeDefined();
      expect(result.inputs).toMatchObject({ personName: "", teaName: "   " });
      expect(createTeaGuess).not.toHaveBeenCalled();
    });

    it.each([
      { day: null, name: "the day does not exist" },
      { day: { dayNumber: 1, participation: null, year: 2025 }, name: "nobody holds the day" },
      {
        day: { ...deinosDay, participation: { ...deinosDay.participation!, tea: null } },
        name: "the day has no tea",
      },
    ])("answers «Ese día no existe» when $name", async ({ day }) => {
      vi.mocked(getDayForGuessing).mockResolvedValue(day);
      vi.mocked(getLastGuess).mockResolvedValue(previousGuess({ teaName: "Ruta del desierto" }));

      const result = await submit({ personName: "Deinos" });

      expect(result.success).toBe(false);
      expect(result.message).toBe("Ese día no existe");
      expect(result.inputs).toMatchObject({ personName: "Deinos" });
      expect(createTeaGuess).not.toHaveBeenCalled();
    });

    it.each([
      {
        name: "reading the latest guess",
        step: () => vi.mocked(getLastGuess).mockRejectedValue(new Error("db down")),
      },
      { name: "saving the guess", step: () => vi.mocked(createTeaGuess).mockRejectedValue(new Error("db down")) },
    ])("when $name fails unexpectedly", async ({ step }) => {
      step();
      vi.spyOn(console, "error").mockImplementation(() => {});

      const result = await submit(fullGuess);

      expect(result.success).toBe(false);
      expect(result.message).toBe(GENERIC_ERROR);
      expect(result.inputs).toMatchObject({ personName: "Deinos", teaName: "Ruta del desierto" });
    });
  });
});
