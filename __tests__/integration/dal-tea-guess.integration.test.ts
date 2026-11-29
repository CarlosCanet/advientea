import { beforeEach, describe, expect, it } from "vitest";

import { Day, Participation, TeaIngredient, TeaType, User } from "@/generated/prisma/client";
import { IngredientCategory } from "@/generated/prisma/enums";
import { createTeaGuess, getAllGuesses, getLastGuess } from "@/lib/dal";
import { ConflictError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { GuessAnswers, GuessScore } from "@/lib/tea-guess-scoring";

const STALE = "Algún dato de tu respuesta ya no existe. Recarga la página.";

// The seed gives day 1 of 2025 to Deinos («Ruta del desierto», apple and lemon) and day 2 to the guest «Anónimo»
// («Pakistaní»); Ñita, Sony and miko hold days 3 to 5. Ñita guesses here.
describe("Dal tea guess", () => {
  let guesser: User;
  let day1: Day;
  let day2: Day;
  let deinos: Participation;
  let guest: Participation;
  let apple: TeaIngredient;
  let lemon: TeaIngredient;
  // Odd values per section, so each column is told apart from the others.
  const TEST_SCORE: GuessScore = { ingredients: 3, person: 5, teaName: 7, teaType: 11, time: 13, total: 39 };
  const NAME_AT = new Date("2025-12-01T08:00:00+01:00");
  const TYPE_AT = new Date("2025-12-01T09:00:00+01:00");
  const INGREDIENTS_AT = new Date("2025-12-01T10:00:00+01:00");

  beforeEach(async () => {
    guesser = await prisma.user.findFirstOrThrow({ where: { username: "Ñita" } });
    day1 = await prisma.day.findFirstOrThrow({ where: { dayNumber: 1, year: 2025 } });
    day2 = await prisma.day.findFirstOrThrow({ where: { dayNumber: 2, year: 2025 } });
    deinos = await prisma.participation.findFirstOrThrow({ where: { dayId: day1.id } });
    guest = await prisma.participation.findFirstOrThrow({ where: { dayId: day2.id } });
    apple = await prisma.teaIngredient.findUniqueOrThrow({ where: { name: "Manzana" } });
    lemon = await prisma.teaIngredient.findUniqueOrThrow({ where: { name: "Limón" } });
  });

  function fullGuess(): GuessAnswers {
    return {
      ingredientIds: [apple.id, lemon.id],
      ingredientsAnsweredAt: INGREDIENTS_AT,
      participationId: deinos.id,
      teaName: "Ruta del desierto",
      teaNameAnsweredAt: NAME_AT,
      teaType: TeaType.ROOIBOS,
      teaTypeAnsweredAt: TYPE_AT,
    };
  }

  async function rowsOf(dayId: string) {
    return prisma.teaGuess.findMany({
      include: { guessedIngredients: true },
      orderBy: { createdAt: "asc" },
      where: { dayId, userId: guesser.id },
    });
  }

  /** Gives each of the guesser's day 1 rows, told apart by its tea name, the createdAt it is mapped to. */
  async function pinCreatedAt(createdAtByTeaName: Record<string, string>) {
    for (const [teaName, createdAt] of Object.entries(createdAtByTeaName)) {
      await prisma.teaGuess.updateMany({
        data: { createdAt: new Date(createdAt) },
        where: { dayId: day1.id, guessedTeaName: teaName, userId: guesser.id },
      });
    }
  }

  async function onlyRowOf(dayId: string) {
    const rows = await rowsOf(dayId);
    expect(rows).toHaveLength(1);
    return rows[0];
  }

  describe("createTeaGuess", () => {
    it("writes every answer, its answer times, each section and the total", async () => {
      await createTeaGuess(guesser.id, day1.id, fullGuess(), TEST_SCORE);

      const row = await onlyRowOf(day1.id);
      expect(row).toMatchObject({
        dayId: day1.id,
        guessedParticipationId: deinos.id,
        guessedPersonName: null,
        guessedTeaName: "Ruta del desierto",
        guessedTeaType: TeaType.ROOIBOS,
        ingredientsAnsweredAt: INGREDIENTS_AT,
        ingredientsPoints: 3,
        personPoints: 5,
        points: 39,
        teaNameAnsweredAt: NAME_AT,
        teaNamePoints: 7,
        teaTypeAnsweredAt: TYPE_AT,
        teaTypePoints: 11,
        timePoints: 13,
        userId: guesser.id,
      });
      expect(row.guessedIngredients.map(({ id }) => id).toSorted()).toEqual([apple.id, lemon.id].toSorted());
    });

    it("writes a guest's participation as the author", async () => {
      await createTeaGuess(guesser.id, day2.id, { participationId: guest.id }, TEST_SCORE);

      expect(await onlyRowOf(day2.id)).toMatchObject({ guessedParticipationId: guest.id, guessedPersonName: null });
    });

    it.each([
      {
        expected: () => ({ guessedParticipationId: null, guessedTeaName: "Chai", guessedTeaType: null }),
        guess: (): GuessAnswers => ({ teaName: "Chai", teaNameAnsweredAt: NAME_AT }),
        ingredientIds: () => [],
        name: "the tea name",
      },
      {
        expected: () => ({ guessedParticipationId: null, guessedTeaName: null, guessedTeaType: TeaType.BLACK }),
        guess: (): GuessAnswers => ({ teaType: TeaType.BLACK, teaTypeAnsweredAt: TYPE_AT }),
        ingredientIds: () => [],
        name: "the tea type",
      },
      {
        expected: () => ({ guessedParticipationId: null, guessedTeaName: null, guessedTeaType: null }),
        guess: (): GuessAnswers => ({ ingredientIds: [apple.id], ingredientsAnsweredAt: INGREDIENTS_AT }),
        ingredientIds: () => [apple.id],
        name: "the ingredients",
      },
      {
        expected: () => ({ guessedParticipationId: deinos.id, guessedTeaName: null, guessedTeaType: null }),
        guess: (): GuessAnswers => ({ participationId: deinos.id }),
        ingredientIds: () => [],
        name: "the author",
      },
    ])("leaves every other answer empty when only $name is given", async ({ expected, guess, ingredientIds }) => {
      await createTeaGuess(guesser.id, day1.id, guess(), TEST_SCORE);

      const row = await onlyRowOf(day1.id);
      expect(row).toMatchObject({ ...expected(), guessedPersonName: null });
      expect(row.guessedIngredients.map(({ id }) => id)).toEqual(ingredientIds());
    });

    it("writes no answer time for a section without one", async () => {
      await createTeaGuess(
        guesser.id,
        day1.id,
        { participationId: deinos.id, teaName: "Chai", teaNameAnsweredAt: NAME_AT, teaTypeAnsweredAt: null },
        TEST_SCORE,
      );

      expect(await onlyRowOf(day1.id)).toMatchObject({
        ingredientsAnsweredAt: null,
        teaNameAnsweredAt: NAME_AT,
        teaTypeAnsweredAt: null,
      });
    });

    it("refuses with a conflict when an ingredient no longer exists, and stores nothing", async () => {
      const gone = await prisma.teaIngredient.create({
        data: { category: IngredientCategory.SWEET, name: "Ingrediente efímero" },
      });
      await prisma.teaIngredient.delete({ where: { id: gone.id } });

      const call = createTeaGuess(
        guesser.id,
        day1.id,
        { ...fullGuess(), ingredientIds: [apple.id, gone.id] },
        TEST_SCORE,
      );

      const error: unknown = await call.catch((reason: unknown) => reason);
      expect(error).toBeInstanceOf(ConflictError);
      expect((error as ConflictError).message).toBe(STALE);
      expect(await rowsOf(day1.id)).toHaveLength(0);
    });

    it("keeps the guess and empties its author when that participation is deleted", async () => {
      const cousin = await prisma.participation.create({ data: { guestName: "Prima Lejana", year: 2025 } });
      await createTeaGuess(guesser.id, day1.id, { ...fullGuess(), participationId: cousin.id }, TEST_SCORE);

      await prisma.participation.delete({ where: { id: cousin.id } });

      expect(await onlyRowOf(day1.id)).toMatchObject({
        guessedParticipationId: null,
        guessedTeaName: "Ruta del desierto",
        points: 39,
      });
    });
  });

  describe("getLastGuess", () => {
    it("returns the latest guess with what the next one starts from", async () => {
      await createTeaGuess(guesser.id, day1.id, { participationId: guest.id, teaName: "Chai" }, TEST_SCORE);
      await createTeaGuess(guesser.id, day1.id, fullGuess(), TEST_SCORE);
      await pinCreatedAt({ Chai: "2025-12-01T09:00:00+01:00", "Ruta del desierto": "2025-12-01T10:00:00+01:00" });

      const result = await getLastGuess(guesser.id, day1.id);

      expect(result).toMatchObject({
        guessedParticipationId: deinos.id,
        guessedTeaName: "Ruta del desierto",
        guessedTeaType: TeaType.ROOIBOS,
        ingredientsAnsweredAt: INGREDIENTS_AT,
        teaNameAnsweredAt: NAME_AT,
        teaTypeAnsweredAt: TYPE_AT,
      });
      expect(result?.guessedIngredients.map(({ id }) => id).toSorted()).toEqual([apple.id, lemon.id].toSorted());
    });

    it("returns a row from before the answer times with none of them and no author", async () => {
      await prisma.teaGuess.create({
        data: {
          dayId: day1.id,
          guessedPersonName: "Deinos",
          guessedTeaName: "Té de 2025",
          points: 640,
          userId: guesser.id,
        },
      });

      const result = await getLastGuess(guesser.id, day1.id);

      expect(result).toMatchObject({
        guessedIngredients: [],
        guessedParticipationId: null,
        guessedTeaName: "Té de 2025",
        guessedTeaType: null,
        ingredientsAnsweredAt: null,
        teaNameAnsweredAt: null,
        teaTypeAnsweredAt: null,
      });
    });

    it("returns nothing when the user has not guessed that day", async () => {
      await createTeaGuess(guesser.id, day2.id, fullGuess(), TEST_SCORE);

      expect(await getLastGuess(guesser.id, day1.id)).toBeNull();
    });
  });

  describe("getAllGuesses", () => {
    it("returns every guess of the user for that day, the latest first", async () => {
      await createTeaGuess(guesser.id, day1.id, fullGuess(), TEST_SCORE);
      await createTeaGuess(guesser.id, day1.id, { teaName: "Chai" }, TEST_SCORE);
      await createTeaGuess(guesser.id, day1.id, { teaName: "Pakistaní" }, TEST_SCORE);
      await pinCreatedAt({
        Chai: "2025-12-01T02:00:00+01:00",
        Pakistaní: "2025-12-01T03:00:00+01:00",
        "Ruta del desierto": "2025-12-01T01:00:00+01:00",
      });
      const rows = await rowsOf(day1.id);

      const guesses = await getAllGuesses(guesser.id, day1.id);

      expect(guesses.map(({ id }) => id)).toEqual(rows.map(({ id }) => id).toReversed());
    });
  });
});
