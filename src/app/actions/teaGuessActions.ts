"use server";
import { revalidatePath } from "next/cache";

import { getNow } from "@/lib/advientea-time";
import {
  createTeaGuess,
  getDayForGuessing,
  getExistingIngredientIds,
  getLastGuess,
  getParticipationById,
  requireSession,
} from "@/lib/dal";
import { ConflictError, ForbiddenError, UnauthenticatedError } from "@/lib/errors";
import { reportError } from "@/lib/report-error";
import {
  canUserGuessPerson,
  canUserGuessTea,
  NextGuess,
  toDayAnswer,
  toNextGuess,
  validateTeaGuess,
} from "@/lib/services/tea-guess-service";
import { calculateGuessScore } from "@/lib/tea-guess-scoring";
import { TeaGuessActionResponse, TeaGuessFormData } from "@/lib/types";

import { toTeaGuessInputs } from "./commonActions";

/** Why the guess names something it may not, or `null` when everything it names can be stored. */
async function toGuessReferenceError(
  dayId: string,
  userId: string,
  submitted: TeaGuessFormData,
  next: NextGuess,
): Promise<null | string> {
  if (submitted.ingredientIds) {
    const existingIds = await getExistingIngredientIds(submitted.ingredientIds);
    if (existingIds.length !== submitted.ingredientIds.length) {
      return "Algún ingrediente no está en el catálogo.";
    }
  }
  // A carried participation was checked when it was given.
  if (next.changes.participationId && next.guess.participationId) {
    const [day, participation] = await Promise.all([
      getDayForGuessing(dayId),
      getParticipationById(next.guess.participationId),
    ]);
    if (!day || !participation || participation.year !== day.year) {
      return "Esa persona no participa en esta edición.";
    }
    if (participation.userId === userId) {
      return "No puedes elegirte a ti.";
    }
  }
  return null;
}

export async function submitTeaGuess(
  dayId: string,
  prevState: null | TeaGuessActionResponse,
  formData: FormData,
): Promise<TeaGuessActionResponse> {
  try {
    const { role, userId } = await requireSession();
    const inputs = toTeaGuessInputs(formData);
    const validatedFields = await validateTeaGuess(formData);
    if (!validatedFields.success) {
      return {
        errors: validatedFields.error,
        inputs,
        message: "Hay errores en el formulario",
        success: false,
      };
    }
    const previous = await getLastGuess(userId, dayId);
    const next = toNextGuess(previous, validatedFields.data, getNow());
    if (!next.hasChange) {
      console.warn("[submitTeaGuess] rejected: nothing changed");
      return { inputs, message: "No has cambiado nada.", success: false };
    }
    if (next.changes.participationId && !(await canUserGuessPerson(dayId, { role, userId }))) {
      return { inputs, message: "No puedes adivinar la persona de este día", success: false };
    }
    if (next.hasTeaChange && !(await canUserGuessTea(dayId, { role, userId }))) {
      return { inputs, message: "No puedes adivinar el té de este día", success: false };
    }
    const referenceError = await toGuessReferenceError(dayId, userId, validatedFields.data, next);
    if (referenceError) {
      return { inputs, message: referenceError, success: false };
    }

    const dayAnswer = await toDayAnswer(dayId);
    if (!dayAnswer) {
      return { inputs, message: "Ese día no existe", success: false };
    }
    await createTeaGuess(userId, dayId, next.guess, calculateGuessScore(dayAnswer, next.guess));
    revalidatePath(`/teaDay/${dayId}`);

    return { message: "Respuesta guardada", success: true };
  } catch (error: unknown) {
    const isShownError =
      error instanceof UnauthenticatedError || error instanceof ForbiddenError || error instanceof ConflictError;
    if (isShownError) {
      console.warn(`[submitTeaGuess] rejected: ${error.name} — dayId=${dayId} — ${error.message}`);
    } else {
      reportError("[submitTeaGuess] unexpected error", error);
    }
    return {
      inputs: toTeaGuessInputs(formData),
      message: isShownError ? error.message : "No se pudo guardar tu respuesta. Inténtalo de nuevo.",
      success: false,
    };
  }
}
