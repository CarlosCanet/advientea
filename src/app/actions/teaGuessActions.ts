"use server";
import { revalidatePath } from "next/cache";

import { createTeaGuess, getLastGuess, requireSession } from "@/lib/dal";
import { ForbiddenError, UnauthenticatedError } from "@/lib/errors";
import {
  calculateGuessScoreForDay,
  canUserGuessPerson,
  canUserGuessTea,
  toNextGuess,
  toNextGuessScore,
  validateTeaGuess,
} from "@/lib/services/tea-guess-service";
import { TeaGuessActionResponse } from "@/lib/types";

import { toTeaGuessInputs } from "./commonActions";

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
    const next = toNextGuess(previous, validatedFields.data);
    if (!next.hasChange) {
      console.warn("[submitTeaGuess] rejected: nothing changed");
      return { inputs, message: "No has cambiado nada.", success: false };
    }
    if (next.changes.personName && !(await canUserGuessPerson(dayId, { role, userId }))) {
      return { inputs, message: "No puedes adivinar la persona de este día", success: false };
    }
    if (next.hasTeaChange && !(await canUserGuessTea(dayId, { role, userId }))) {
      return { inputs, message: "No puedes adivinar el té de este día", success: false };
    }

    const rescored = await calculateGuessScoreForDay(dayId, next.guess);
    if (!rescored) {
      return { inputs, message: "Ese día no existe", success: false };
    }
    await createTeaGuess(userId, dayId, next.guess, toNextGuessScore(previous, next, rescored));
    revalidatePath("/teaDay");

    return { message: "Respuesta guardada", success: true };
  } catch (error: unknown) {
    const isGuardError = error instanceof UnauthenticatedError || error instanceof ForbiddenError;
    if (isGuardError) {
      console.warn(`[submitTeaGuess] rejected: ${error.name} — dayId=${dayId} — ${error.message}`);
    } else {
      console.error("[submitTeaGuess] unexpected error", error);
    }
    return {
      inputs: toTeaGuessInputs(formData),
      message: isGuardError ? error.message : "No se pudo guardar tu respuesta. Inténtalo de nuevo.",
      success: false,
    };
  }
}
