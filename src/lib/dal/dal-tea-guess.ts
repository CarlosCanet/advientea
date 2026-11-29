import { EditionStatus, Prisma } from "@/generated/prisma/client";
import { ConflictError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

import { calculateGuessScore, GuessAnswers, GuessScore, TeaAnswer } from "../tea-guess-scoring";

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

type TeaGuessForRescoring = Prisma.TeaGuessGetPayload<{
  select: {
    guessedIngredients: { select: { id: true } };
    guessedParticipationId: true;
    guessedTeaName: true;
    guessedTeaType: true;
    id: true;
    ingredientsAnsweredAt: true;
    teaNameAnsweredAt: true;
    teaNamePoints: true;
    teaTypeAnsweredAt: true;
    userId: true;
  };
}>;

function toStoredGuessAnswers(guess: TeaGuessForRescoring): GuessAnswers {
  return {
    ingredientIds: guess.guessedIngredients.map((ingredient) => ingredient.id),
    ingredientsAnsweredAt: guess.ingredientsAnsweredAt,
    participationId: guess.guessedParticipationId ?? undefined,
    teaName: guess.guessedTeaName ?? undefined,
    teaNameAnsweredAt: guess.teaNameAnsweredAt,
    teaType: guess.guessedTeaType ?? undefined,
    teaTypeAnsweredAt: guess.teaTypeAnsweredAt,
  };
}

/**
 * Scores the guess the rankings count, each user's latest of the day, again against the current tea and author,
 * with its own stored answers and answer times, and returns how many rows it rewrote. Older rows are history and
 * keep their points. Rows from 2025 carry no section points and are left as they were scored, and so is an
 * archived edition: its rankings are final.
 */
export async function rescoreDayGuessesInTransaction(tx: Prisma.TransactionClient, dayId: string): Promise<number> {
  const day = await tx.day.findUnique({
    select: {
      edition: { select: { status: true } },
      participation: {
        select: {
          id: true,
          tea: { select: { ingredients: { select: { id: true } }, name: true, teaType: true } },
        },
      },
    },
    where: { id: dayId },
  });
  if (!day || day.edition.status === EditionStatus.ARCHIVED || !day.participation?.tea) {
    return 0;
  }
  const { tea } = day.participation;
  const answer: TeaAnswer = {
    authorParticipationId: day.participation.id,
    ingredientIds: tea.ingredients.map((ingredient) => ingredient.id),
    teaName: tea.name,
    teaType: tea.teaType,
  };
  const guesses = await tx.teaGuess.findMany({
    select: {
      guessedIngredients: { select: { id: true } },
      guessedParticipationId: true,
      guessedTeaName: true,
      guessedTeaType: true,
      id: true,
      ingredientsAnsweredAt: true,
      teaNameAnsweredAt: true,
      teaNamePoints: true,
      teaTypeAnsweredAt: true,
      userId: true,
    },
    // The same order as the rankings, so the row rescored is the one they count.
    orderBy: { createdAt: "desc" },
    where: { dayId },
  });
  const latestGuesses = new Map<string, TeaGuessForRescoring>();
  for (const guess of guesses) {
    if (!latestGuesses.has(guess.userId)) {
      latestGuesses.set(guess.userId, guess);
    }
  }
  const countedGuesses = [...latestGuesses.values()].filter((guess) => guess.teaNamePoints !== null);
  for (const guess of countedGuesses) {
    const score = calculateGuessScore(answer, toStoredGuessAnswers(guess));
    await tx.teaGuess.update({
      data: {
        ingredientsPoints: score.ingredients,
        personPoints: score.person,
        points: score.total,
        teaNamePoints: score.teaName,
        teaTypePoints: score.teaType,
        timePoints: score.time,
      },
      where: { id: guess.id },
    });
  }
  return countedGuesses.length;
}
