import { Prisma } from "@/generated/prisma/client";
import { ConflictError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

import { GuessAnswers, GuessScore } from "../tea-guess-scoring";

export type TeaGuessWithGuessedIngredients = Prisma.TeaGuessGetPayload<{ include: { guessedIngredients: true } }>;

export async function getLastGuess(userId: string, dayId: string): Promise<null | TeaGuessWithGuessedIngredients> {
  const result = await prisma.teaGuess.findFirst({
    include: { guessedIngredients: true },
    orderBy: { createdAt: "desc" },
    where: { dayId, userId },
  });
  return result;
}

export type TeaGuessWithGuessedIngredientsAndUser = Prisma.TeaGuessGetPayload<{
  include: { guessedIngredients: true; user: { select: { image: true; role: true; username: true } } };
}>;

export async function getGuessesByDayId(dayId: string): Promise<Array<TeaGuessWithGuessedIngredientsAndUser>> {
  const result = await prisma.teaGuess.findMany({
    include: { guessedIngredients: true, user: { select: { image: true, role: true, username: true } } },
    orderBy: { createdAt: "desc" },
    where: { dayId },
  });
  return result;
}

export type TeaGuessWithDayAndGuessedIngredientsAndUser = Prisma.TeaGuessGetPayload<{
  include: {
    day: { select: { dayNumber: true } };
    guessedIngredients: true;
    user: { select: { image: true; role: true; username: true } };
  };
}>;

export async function getGuessesByYear(year: number): Promise<Array<TeaGuessWithDayAndGuessedIngredientsAndUser>> {
  const result = await prisma.teaGuess.findMany({
    include: {
      day: { select: { dayNumber: true } },
      guessedIngredients: true,
      user: { select: { image: true, role: true, username: true } },
    },
    orderBy: { createdAt: "desc" },
    where: { day: { year } },
  });
  return result;
}

export async function getAllGuesses(userId: string, dayId: string): Promise<Array<TeaGuessWithGuessedIngredients>> {
  const result = await prisma.teaGuess.findMany({
    include: { guessedIngredients: true },
    orderBy: { createdAt: "desc" },
    where: { dayId, userId },
  });
  return result;
}

export async function createTeaGuess(
  userId: string,
  dayId: string,
  guess: GuessAnswers,
  score: GuessScore,
): Promise<TeaGuessWithGuessedIngredients> {
  const newGuess: Prisma.TeaGuessCreateInput = {
    day: { connect: { id: dayId } },
    guessedTeaName: guess.teaName,
    guessedTeaType: guess.teaType,
    ingredientsAnsweredAt: guess.ingredientsAnsweredAt ?? null,
    ingredientsPoints: score.ingredients,
    personPoints: score.person,
    points: score.total,
    teaNameAnsweredAt: guess.teaNameAnsweredAt ?? null,
    teaNamePoints: score.teaName,
    teaTypeAnsweredAt: guess.teaTypeAnsweredAt ?? null,
    teaTypePoints: score.teaType,
    timePoints: score.time,
    user: { connect: { id: userId } },
  };

  if (guess.ingredientIds && guess.ingredientIds.length > 0) {
    newGuess.guessedIngredients = { connect: guess.ingredientIds.map((ingredientId) => ({ id: ingredientId })) };
  }

  // A connect, not the bare foreign key: a participation removed since the checks then fails as P2025, like an
  // ingredient, instead of as a foreign key violation.
  if (guess.participationId) {
    newGuess.guessedParticipation = { connect: { id: guess.participationId } };
  }

  try {
    return await prisma.teaGuess.create({ data: newGuess, include: { guessedIngredients: true } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      throw new ConflictError("Algún dato de tu respuesta ya no existe. Recarga la página.");
    }
    throw error;
  }
}
