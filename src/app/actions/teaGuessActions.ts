"use server";
import { revalidatePath } from "next/cache";

import { createTeaGuess, getAllGuesses, requireSession } from "@/lib/dal";
import { ForbiddenError, UnauthenticatedError } from "@/lib/errors";
import {
  calculateCarriedGuessPoints,
  calculatePointsFromGuess,
  canUserGuessPerson,
  canUserGuessTea,
  toMergedGuess,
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
    const userGuessTea =
      validatedFields.data.ingredients || validatedFields.data.teaName || validatedFields.data.teaType;
    const userGuessPerson = validatedFields.data.personName;
    const canGuessPerson = await canUserGuessPerson(dayId, { role, userId });
    const canGuessTea = await canUserGuessTea(dayId, { role, userId });

    if (userGuessPerson && !canGuessPerson) {
      return { inputs, message: "No puedes adivinar la persona de este día", success: false };
    }
    if (userGuessTea && !canGuessTea) {
      return { inputs, message: "No puedes adivinar el té de este día", success: false };
    }

    const [previous] = await getAllGuesses(userId, dayId);
    const merged = toMergedGuess(previous, validatedFields.data);
    const points = merged.isTeaCarried
      ? await calculateCarriedGuessPoints(dayId, merged)
      : await calculatePointsFromGuess(dayId, merged.guess);
    if (points === null) {
      return { inputs, message: "Ese día no existe", success: false };
    }
    await createTeaGuess(userId, dayId, merged.guess, points);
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
