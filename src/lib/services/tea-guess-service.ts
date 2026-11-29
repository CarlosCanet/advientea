import z from "zod";

import { toTeaGuessInputs } from "@/app/actions/commonActions";
import { Role, TeaType } from "@/generated/prisma/enums";

import { getAdvienteaDayState } from "../advientea-rules";
import { getNow } from "../advientea-time";
import { getDayForGuessing, getEditionInfo } from "../dal";
import { calculateGuessScore, GuessScore } from "../tea-guess-scoring";
import { TeaGuessFormData } from "../types";
import { toParticipantName } from "../utils";
import { isEditionInsider, Viewer } from "./edition-access-service";

const TeaGuessFormSchema = z
  .object({
    ingredients: z.array(z.string()).optional(),
    personName: z
      .string()
      .trim()
      .transform((val) => (val === "" ? undefined : val))
      .optional(),
    teaName: z
      .string()
      .trim()
      .transform((val) => (val === "" ? undefined : val))
      .optional(),
    teaType: z.preprocess((val) => (val === "" ? undefined : val), z.enum(TeaType).optional()),
  })
  .refine(
    (data) => {
      const hasTeaName = !!data.teaName;
      const hasPerson = !!data.personName;
      const hasTeaType = !!data.teaType;
      const hasIngredients = data.ingredients && data.ingredients.length > 0;
      return hasTeaName || hasPerson || hasTeaType || hasIngredients;
    },
    {
      error: "Debes intentar adivinar al menos una opción",
      path: ["root"],
    },
  );

export function validateTeaGuess(formData: FormData) {
  const rawData = toTeaGuessInputs(formData);
  const result = TeaGuessFormSchema.safeParse(rawData);
  return result.success ? result : { ...result, error: z.treeifyError(result.error), inputs: rawData };
}

export async function canUserGuessTea(dayId: string, viewer: Viewer): Promise<boolean> {
  const dayRecord = await getDayForGuessing(dayId);
  if (!dayRecord?.participation?.tea) {
    return false;
  }
  if (dayRecord.participation.user?.id === viewer.userId) {
    return false;
  }
  if (!(await isEditionInsider(viewer, dayRecord.year))) {
    return false;
  }
  const dayState = getAdvienteaDayState(dayRecord.dayNumber, await getEditionInfo(dayRecord.year), Role.USER);
  if (!dayState.isPart1Released) {
    return false;
  }
  return !dayState.isTeaReleased;
}

export async function canUserGuessPerson(dayId: string, viewer: Viewer): Promise<boolean> {
  const dayRecord = await getDayForGuessing(dayId);
  if (!dayRecord?.participation?.tea) {
    return false;
  }
  if (dayRecord.participation.user?.id === viewer.userId) {
    return false;
  }
  if (!(await isEditionInsider(viewer, dayRecord.year))) {
    return false;
  }
  const dayState = getAdvienteaDayState(dayRecord.dayNumber, await getEditionInfo(dayRecord.year), Role.USER);
  if (!dayState.isPart1Released) {
    return false;
  }
  return !dayState.isPersonNameReleased;
}

/** The day's tea and author as a guess would state them, or `null` when the day has no tea to score against. */
async function toDayAnswer(dayId: string): Promise<null | TeaGuessFormData> {
  const dayGuessedRecord = await getDayForGuessing(dayId);
  const participation = dayGuessedRecord?.participation;
  if (!participation?.tea) {
    return null;
  }
  return {
    ingredients: participation.tea.ingredients.map((ing) => ing.name),
    personName: toParticipantName(participation) ?? "",
    teaName: participation.tea.name,
    teaType: participation.tea.teaType,
  };
}

/** Every section of the guess scored now, or `null` when the day has no tea to score against. */
export async function calculateGuessScoreForDay(
  dayId: string,
  guessData: TeaGuessFormData,
): Promise<GuessScore | null> {
  const dayAnswer = await toDayAnswer(dayId);
  return dayAnswer ? calculateGuessScore(dayAnswer, guessData, getNow()) : null;
}

export async function calculatePointsFromGuess(dayId: string, guessData: TeaGuessFormData): Promise<null | number> {
  const score = await calculateGuessScoreForDay(dayId, guessData);
  return score ? score.total : null;
}

export interface PreviousGuess {
  guessedIngredients: Array<{ id: string }>;
  guessedPersonName: null | string;
  guessedTeaName: null | string;
  guessedTeaType: null | TeaType;
  ingredientsPoints: null | number;
  personPoints: null | number;
  teaNamePoints: null | number;
  teaTypePoints: null | number;
  timePoints: null | number;
}

export interface GuessChanges {
  ingredients: boolean;
  personName: boolean;
  teaName: boolean;
  teaType: boolean;
}

export interface NextGuess {
  changes: GuessChanges;
  guess: TeaGuessFormData;
  hasChange: boolean;
  hasTeaChange: boolean;
}

function toGivenString(value: null | string | undefined): string | undefined {
  return value ? value : undefined;
}

function toGivenList(values: Array<string> | undefined): Array<string> | undefined {
  return values && values.length > 0 ? values : undefined;
}

function isSameSet(values1: Array<string>, values2: Array<string>): boolean {
  const set1 = new Set(values1);
  const set2 = new Set(values2);
  return set1.size === set2.size && [...set1].every((value) => set2.has(value));
}

/**
 * Only the latest guess per user and day counts, so a new attempt starts from the previous one: a field left
 * empty keeps the previous value, and only a field given with a different value changes.
 */
export function toNextGuess(previous: null | PreviousGuess | undefined, submitted: TeaGuessFormData): NextGuess {
  const previousIngredients = toGivenList(previous?.guessedIngredients.map((ingredient) => ingredient.id));
  const previousPersonName = toGivenString(previous?.guessedPersonName);
  const previousTeaName = toGivenString(previous?.guessedTeaName);
  const previousTeaType = previous?.guessedTeaType ?? undefined;

  const ingredients = toGivenList(submitted.ingredients);
  const personName = toGivenString(submitted.personName);
  const teaName = toGivenString(submitted.teaName);
  const teaType = submitted.teaType ? submitted.teaType : undefined;

  const changes: GuessChanges = {
    ingredients: !!ingredients && !(previousIngredients && isSameSet(ingredients, previousIngredients)),
    personName: !!personName && personName !== previousPersonName,
    teaName: !!teaName && teaName !== previousTeaName,
    teaType: !!teaType && teaType !== previousTeaType,
  };
  const hasTeaChange = changes.teaName || changes.teaType || changes.ingredients;
  return {
    changes,
    guess: {
      ingredients: changes.ingredients ? ingredients : previousIngredients,
      personName: changes.personName ? personName : previousPersonName,
      teaName: changes.teaName ? teaName : previousTeaName,
      teaType: changes.teaType ? teaType : previousTeaType,
    },
    hasChange: hasTeaChange || changes.personName,
    hasTeaChange,
  };
}

/**
 * The score stored with the next attempt: a section that did not change keeps the points it was given, and the
 * time points stay while the tea part does not change. `rescored` is the whole next guess scored now; a previous
 * row from before the sections were stored has nothing to keep, so it is used as is.
 */
export function toNextGuessScore(
  previous: null | PreviousGuess | undefined,
  next: NextGuess,
  rescored: GuessScore,
): GuessScore {
  if (
    !previous ||
    previous.teaNamePoints === null ||
    previous.teaTypePoints === null ||
    previous.ingredientsPoints === null ||
    previous.timePoints === null ||
    previous.personPoints === null
  ) {
    return rescored;
  }
  const teaName = next.changes.teaName ? rescored.teaName : previous.teaNamePoints;
  const teaType = next.changes.teaType ? rescored.teaType : previous.teaTypePoints;
  const ingredients = next.changes.ingredients ? rescored.ingredients : previous.ingredientsPoints;
  const person = next.changes.personName ? rescored.person : previous.personPoints;
  const time = next.hasTeaChange ? rescored.time : previous.timePoints;
  return { ingredients, person, teaName, teaType, time, total: teaName + teaType + ingredients + person + time };
}
