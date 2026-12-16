"use server";
import { revalidatePath } from "next/cache";

import { requireSession } from "@/lib/dal";
import { ConflictError, ForbiddenError, UnauthenticatedError } from "@/lib/errors";
import { reportError } from "@/lib/report-error";
import { markBadgeSeenSchema } from "@/lib/schemas/badge";
import { markBadgeSeen } from "@/lib/services/badge-service";
import { ActionResponse } from "@/lib/types";

// Guard and conflict errors carry a message meant for the user; anything else gets the fallback.
function failure(action: string, error: unknown, fallback: string): ActionResponse {
  const isExpected =
    error instanceof UnauthenticatedError || error instanceof ForbiddenError || error instanceof ConflictError;
  if (isExpected) {
    console.warn(`[${action}] rejected: ${error.name} — ${error.message}`);
    return { message: error.message, success: false };
  }
  reportError(`[${action}] unexpected error`, error);
  return { message: fallback, success: false };
}

/** Marks the signed-in user's badge as seen at its current tier. The user always comes from the session. */
export async function markBadgeSeenAction(year: number, badgeKey: string): Promise<ActionResponse> {
  try {
    const { role, userId } = await requireSession();
    const validatedFields = markBadgeSeenSchema.safeParse({ badgeKey, year });
    if (!validatedFields.success) {
      const message = "El logro no es válido.";
      console.warn(`[markBadgeSeenAction] rejected: invalid input — ${message}`);
      return { message, success: false };
    }
    await markBadgeSeen({ role, userId }, validatedFields.data.year, validatedFields.data.badgeKey);
    // Otherwise going back in the browser can bring the cached page with the badge still marked as new.
    revalidatePath("/achievements");
    return { message: "", success: true };
  } catch (error: unknown) {
    return failure("markBadgeSeenAction", error, "No se pudo marcar el logro como visto. Inténtalo de nuevo.");
  }
}
