import z from "zod";

import { toTeaGuessInputs } from "@/app/actions/commonActions";
import { Role, TeaType } from "@/generated/prisma/enums";

import { getAdvienteaDayState } from "../advientea-rules";
import { getDayForGuessing, getEditionInfo } from "../dal";
import { MAX_GUESSED_INGREDIENTS, MAX_TEA_NAME_LENGTH } from "../guess-limits";
import { GuessAnswers, TeaAnswer } from "../tea-guess-scoring";
import { TeaGuessFormData } from "../types";
import { isEditionInsider, Viewer } from "./edition-access-service";

const TeaGuessFormSchema = z
  .object({
    ingredientIds: z
      .preprocess(
        (val) => (Array.isArray(val) ? [...new Set(val)] : val),
        z.array(z.string()).max(MAX_GUESSED_INGREDIENTS, {
          error: `Puedes elegir como mucho ${MAX_GUESSED_INGREDIENTS} ingredientes.`,
        }),
      )
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined)),
    participationId: z
      .string()
      .trim()
      .transform((val) => (val === "" ? undefined : val))
      .optional(),
    teaName: z
      .string()
      .trim()
      .max(MAX_TEA_NAME_LENGTH, { error: "El nombre del té no puede pasar de 100 caracteres." })
      .transform((val) => (val === "" ? undefined : val))
      .optional(),
    teaType: z.preprocess((val) => (val === "" ? undefined : val), z.enum(TeaType).optional()),
  })
  .refine(
    (data) => {
      const hasTeaName = !!data.teaName;
      const hasPerson = !!data.participationId;
      const hasTeaType = !!data.teaType;
      const hasIngredients = data.ingredientIds && data.ingredientIds.length > 0;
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

/** The day's tea and author, or `null` when the day has no tea to score against. */
export async function toDayAnswer(dayId: string): Promise<null | TeaAnswer> {
  const dayGuessedRecord = await getDayForGuessing(dayId);
  const participation = dayGuessedRecord?.participation;
  if (!participation?.tea) {
    return null;
  }
  return {
    authorParticipationId: participation.id,
    ingredientIds: participation.tea.ingredients.map((ingredient) => ingredient.id),
    teaName: participation.tea.name,
    teaType: participation.tea.teaType,
  };
}

export interface PreviousGuess {
  guessedIngredients: Array<{ id: string }>;
  guessedParticipationId: null | string;
  guessedTeaName: null | string;
  guessedTeaType: null | TeaType;
  ingredientsAnsweredAt: Date | null;
  teaNameAnsweredAt: Date | null;
  teaTypeAnsweredAt: Date | null;
}

export interface GuessChanges {
  ingredientIds: boolean;
  participationId: boolean;
  teaName: boolean;
  teaType: boolean;
}

export interface NextGuess {
  changes: GuessChanges;
  guess: GuessAnswers;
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
 * When a tea section was answered: now if it changed, else when it was first given. A row from before the answer
 * times were stored has none, so the section counts as answered now.
 */
function toAnsweredAt(
  hasValue: boolean,
  hasChanged: boolean,
  previousAnsweredAt: Date | null | undefined,
  now: Date,
): Date | null {
  if (!hasValue) {
    return null;
  }
  return hasChanged ? now : (previousAnsweredAt ?? now);
}

/**
 * Only the latest guess per user and day counts, so a new attempt starts from the previous one: a field left
 * empty keeps the previous value, and only a field given with a different value changes.
 */
export function toNextGuess(
  previous: null | PreviousGuess | undefined,
  submitted: TeaGuessFormData,
  now: Date,
): NextGuess {
  const previousIngredientIds = toGivenList(previous?.guessedIngredients.map((ingredient) => ingredient.id));
  const previousParticipationId = toGivenString(previous?.guessedParticipationId);
  const previousTeaName = toGivenString(previous?.guessedTeaName);
  const previousTeaType = previous?.guessedTeaType ?? undefined;

  const ingredientIds = toGivenList(submitted.ingredientIds);
  const participationId = toGivenString(submitted.participationId);
  const teaName = toGivenString(submitted.teaName);
  const teaType = submitted.teaType ? submitted.teaType : undefined;

  const changes: GuessChanges = {
    ingredientIds: !!ingredientIds && !(previousIngredientIds && isSameSet(ingredientIds, previousIngredientIds)),
    participationId: !!participationId && participationId !== previousParticipationId,
    teaName: !!teaName && teaName !== previousTeaName,
    teaType: !!teaType && teaType !== previousTeaType,
  };
  const hasTeaChange = changes.teaName || changes.teaType || changes.ingredientIds;

  const nextIngredientIds = changes.ingredientIds ? ingredientIds : previousIngredientIds;
  const nextTeaName = changes.teaName ? teaName : previousTeaName;
  const nextTeaType = changes.teaType ? teaType : previousTeaType;
  return {
    changes,
    guess: {
      ingredientIds: nextIngredientIds,
      ingredientsAnsweredAt: toAnsweredAt(
        !!nextIngredientIds,
        changes.ingredientIds,
        previous?.ingredientsAnsweredAt,
        now,
      ),
      participationId: changes.participationId ? participationId : previousParticipationId,
      teaName: nextTeaName,
      teaNameAnsweredAt: toAnsweredAt(!!nextTeaName, changes.teaName, previous?.teaNameAnsweredAt, now),
      teaType: nextTeaType,
      teaTypeAnsweredAt: toAnsweredAt(!!nextTeaType, changes.teaType, previous?.teaTypeAnsweredAt, now),
    },
    hasChange: hasTeaChange || changes.participationId,
    hasTeaChange,
  };
}
