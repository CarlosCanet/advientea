import z from "zod";

import { toTeaGuessInputs } from "@/app/actions/commonActions";
import { Role, TeaType } from "@/generated/prisma/enums";

import { getAdvienteaDayState } from "../advientea-rules";
import { getNow } from "../advientea-time";
import { getDayForGuessing, getEditionInfo } from "../dal";
import { calculateDailyScore, calculatePersonNameScore } from "../tea-guess-scoring";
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
  if (!dayState.isReleased) {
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
  if (!dayState.isReleased) {
    return false;
  }
  return !dayState.isPersonNameReleased;
}

export async function calculatePointsFromGuess(dayId: string, guessData: TeaGuessFormData): Promise<null | number> {
  const dayGuessedRecord = await getDayForGuessing(dayId);
  const participation = dayGuessedRecord?.participation;
  if (!participation?.tea) return null;

  const teaData: TeaGuessFormData = {
    ingredients: participation.tea.ingredients.map((ing) => ing.name),
    personName: toParticipantName(participation) ?? "",
    teaName: participation.tea.name,
    teaType: participation.tea.teaType,
  };
  const timestamp = getNow();

  return calculateDailyScore(teaData, guessData, timestamp);
}

export interface PreviousGuess {
  guessedIngredients: Array<{ id: string }>;
  guessedPersonName: null | string;
  guessedTeaName: null | string;
  guessedTeaType: null | TeaType;
  points: number;
}

/**
 * A guess merged with the user's previous one for the day. When the tea part is carried, the new points are the
 * previous ones with only the person's share rescored, so the earlier tea and time points stay as they were scored.
 */
export type MergedGuess =
  | { guess: TeaGuessFormData; isTeaCarried: false }
  | { guess: TeaGuessFormData; isTeaCarried: true; previousPersonName: null | string; previousPoints: number };

function toGivenString(value: null | string | undefined): string | undefined {
  return value ? value : undefined;
}

function toGivenList(values: Array<string> | undefined): Array<string> | undefined {
  return values && values.length > 0 ? values : undefined;
}

/**
 * Only the latest guess per user and day counts, so a later guess keeps what the earlier one had: a guess with
 * some tea part keeps the earlier person when it gives none, and a guess of the person alone keeps the earlier tea part.
 */
export function toMergedGuess(previous: null | PreviousGuess | undefined, submitted: TeaGuessFormData): MergedGuess {
  const personName = toGivenString(submitted.personName);
  const teaName = toGivenString(submitted.teaName);
  const teaType = submitted.teaType ? submitted.teaType : undefined;
  const ingredients = toGivenList(submitted.ingredients);
  const hasTeaPart = Boolean(teaName || teaType || ingredients);

  if (!previous || hasTeaPart) {
    return {
      guess: { ingredients, personName: personName ?? toGivenString(previous?.guessedPersonName), teaName, teaType },
      isTeaCarried: false,
    };
  }
  return {
    guess: {
      ingredients: toGivenList(previous.guessedIngredients.map((ingredient) => ingredient.id)),
      personName,
      teaName: toGivenString(previous.guessedTeaName),
      teaType: previous.guessedTeaType ?? undefined,
    },
    isTeaCarried: true,
    previousPersonName: previous.guessedPersonName,
    previousPoints: previous.points,
  };
}

/** The points of a guess that carries the earlier tea part: `null` when the day has no tea to score against. */
export async function calculateCarriedGuessPoints(
  dayId: string,
  merged: Extract<MergedGuess, { isTeaCarried: true }>,
): Promise<null | number> {
  const dayRecord = await getDayForGuessing(dayId);
  const participation = dayRecord?.participation;
  if (!participation?.tea) {
    return null;
  }
  const authorName = toParticipantName(participation) ?? "";
  const toPersonScore = (name: null | string | undefined): number =>
    authorName && name ? calculatePersonNameScore(authorName, name) : 0;
  return merged.previousPoints - toPersonScore(merged.previousPersonName) + toPersonScore(merged.guess.personName);
}
