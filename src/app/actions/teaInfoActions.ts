"use server";
import * as Sentry from "@sentry/nextjs";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";

import {
  getGuestParticipationByToken,
  getOpenParticipationByUserId,
  getTeaById,
  ParticipationForTeaEditing,
  requireSession,
  StoryPartsInput,
} from "@/lib/dal";
import { ConflictError, ForbiddenError, UnauthenticatedError } from "@/lib/errors";
import { GUEST_COOKIE } from "@/lib/guest-cookie";
import { reportError } from "@/lib/report-error";
import { teaFormSchema } from "@/lib/schemas/tea";
import {
  saveStoryPartsForParticipation,
  saveTeaForParticipation,
  TeaSubmission,
} from "@/lib/services/participation-tea-service";
import { ActionResponse, TeaFormData, TeaFormInputs, TeaInfoActionResponse } from "@/lib/types";

import { getFormBoolean, getFormFilesByPrefix, getFormNumber, getFormString } from "./commonActions";

// A multi-valued field (checkboxes, a multi-select): files and blank values are dropped.
function getFormStrings(formData: FormData, key: string): Array<string> {
  return formData.getAll(key).filter((value): value is string => typeof value === "string" && value.trim() !== "");
}

// Shared by the forms that save a tea through its participation: no person name and no day here.
function toTeaFormInputs(formData: FormData): TeaFormInputs {
  return {
    addMilk: getFormBoolean(formData, "addMilk"),
    allergens: getFormStrings(formData, "allergens"),
    canReinfuse: getFormBoolean(formData, "canReinfuse"),
    description: getFormString(formData, "description") || undefined,
    hasTheine: getFormBoolean(formData, "hasTheine"),
    infusionTime: getFormNumber(formData, "infusionTime"),
    ingredientIds: getFormStrings(formData, "ingredientIds"),
    moreIndications: getFormString(formData, "moreIndications") || undefined,
    noAllergens: getFormBoolean(formData, "noAllergens"),
    onlyMusic: getFormBoolean(formData, "onlyMusic"),
    reinfuseNumber: getFormNumber(formData, "reinfuseNumber") || undefined,
    storeName: getFormString(formData, "storeName") || undefined,
    storyPart1: getFormString(formData, "storyPart1"),
    storyPart2: getFormString(formData, "storyPart2"),
    storyPart3: getFormString(formData, "storyPart3"),
    teaName: getFormString(formData, "teaName"),
    teaType: getFormString(formData, "teaType"),
    temperature: getFormNumber(formData, "temperature"),
    urlStore: getFormString(formData, "urlStore") || undefined,
    youtubeURL: getFormString(formData, "youtubeURL") || undefined,
  };
}

function toTeaFormData(formData: FormData, inputs: TeaFormInputs): TeaFormData {
  return {
    ...inputs,
    images: getFormFilesByPrefix(formData, "image"),
    imagesOrder: formData.getAll("images_order") as Array<string>,
    keptImages: formData.getAll("kept_images") as Array<string>,
    keptImagesOrder: formData.getAll("kept_images_order") as Array<string>,
  };
}

// Read before any guard, so that every refusal can carry it; a failure here surfaces again inside the action's try.
function toSafeTeaFormInputs(formData: FormData): TeaFormInputs | undefined {
  try {
    return toTeaFormInputs(formData);
  } catch {
    return undefined;
  }
}

// The form is reset after the action: the inputs let it show what was typed instead of the saved tea.
function toTeaRefusal(message: string, inputs: TeaFormInputs | undefined): TeaInfoActionResponse {
  const response: TeaInfoActionResponse = { message, success: false };
  return inputs ? { ...response, inputs } : response;
}

function toTeaSubmission(data: z.infer<typeof teaFormSchema>): TeaSubmission {
  const keptImages = data.keptImages ?? [];
  return {
    content: {
      addMilk: data.addMilk,
      allergens: data.noAllergens ? [] : data.allergens,
      canReinfuse: data.canReinfuse,
      description: data.description,
      hasTheine: data.hasTheine,
      infusionTime: data.infusionTime,
      ingredientIds: data.ingredientIds,
      moreIndications: data.moreIndications,
      name: data.teaName,
      noAllergens: data.noAllergens,
      reinfuseNumber: data.reinfuseNumber,
      storeName: data.storeName,
      teaType: data.teaType,
      temperature: data.temperature,
      url: data.urlStore,
    },
    keptImages: keptImages.map((id, i) => ({ id, order: data.keptImagesOrder?.[i] ?? i })),
    // A file sent without its position goes after the kept images.
    newImages: (data.images ?? []).map((file, i) => ({ file, order: data.imagesOrder?.[i] ?? keptImages.length + i })),
    story: {
      onlyMusic: data.onlyMusic,
      storyPart1: data.storyPart1,
      storyPart2: data.storyPart2,
      storyPart3: data.storyPart3,
      youtubeURL: data.youtubeURL,
    },
  };
}

type ParsedTeaForm = { response: TeaInfoActionResponse } | { submission: TeaSubmission };

// Without inputs (they could not be read), they are read again here and the error reaches the action's catch.
function parseTeaForm(formData: FormData, inputs: TeaFormInputs = toTeaFormInputs(formData)): ParsedTeaForm {
  const validatedFields = teaFormSchema.safeParse(toTeaFormData(formData, inputs));
  if (!validatedFields.success) {
    return {
      response: {
        errors: z.treeifyError(validatedFields.error),
        inputs,
        message: "Hay errores en el formulario",
        success: false,
      },
    };
  }
  return { submission: toTeaSubmission(validatedFields.data) };
}

// Guard and conflict errors carry a message meant for the user; anything else gets the fallback.
function toTeaFailure(
  action: string,
  error: unknown,
  fallback: string,
  inputs: TeaFormInputs | undefined,
): TeaInfoActionResponse {
  const isExpected =
    error instanceof UnauthenticatedError || error instanceof ForbiddenError || error instanceof ConflictError;
  if (isExpected) {
    console.warn(`[${action}] rejected: ${error.name} — ${error.message}`);
  } else {
    reportError(`[${action}] unexpected error`, error);
  }
  return toTeaRefusal(isExpected ? error.message : fallback, inputs);
}

/** Saves the tea of the signed-in user's open participation, whatever the form says about which tea it is. */
export async function saveMyTeaAction(
  prevState: null | TeaInfoActionResponse,
  formData: FormData,
): Promise<TeaInfoActionResponse> {
  const inputs = toSafeTeaFormInputs(formData);
  try {
    const { role, userId } = await requireSession();
    const parsed = parseTeaForm(formData, inputs);
    if ("response" in parsed) {
      return parsed.response;
    }

    const participation = await getOpenParticipationByUserId(userId);
    if (!participation) {
      return toTeaRefusal("No estás inscrito en ninguna edición abierta.", inputs);
    }
    const { created } = await saveTeaForParticipation(
      { id: userId, kind: "user", role },
      participation.id,
      parsed.submission,
    );
    revalidatePath("/my-tea");
    return { message: created ? "Té guardado." : "Té actualizado.", success: true };
  } catch (error: unknown) {
    return toTeaFailure("saveMyTeaAction", error, "No se pudo guardar el té. Inténtalo de nuevo.", inputs);
  }
}

/** The managers' editor: saves the tea named by `tea_id`, if the signed-in user may edit it. */
export async function editTeaInfoAction(
  prevState: null | TeaInfoActionResponse,
  formData: FormData,
): Promise<TeaInfoActionResponse> {
  const inputs = toSafeTeaFormInputs(formData);
  try {
    const { role, userId } = await requireSession();
    const parsed = parseTeaForm(formData, inputs);
    if ("response" in parsed) {
      return parsed.response;
    }

    const teaId = getFormString(formData, "tea_id");
    const tea = teaId ? await getTeaById(teaId) : null;
    if (!tea) {
      return toTeaRefusal("Ese té ya no existe.", inputs);
    }
    const { created } = await saveTeaForParticipation(
      { id: userId, kind: "user", role },
      tea.participation.id,
      parsed.submission,
    );
    revalidatePath("/my-tea");
    revalidatePath(`/editions/${tea.participation.year}`);
    return { message: created ? "Té guardado." : "Té actualizado.", success: true };
  } catch (error: unknown) {
    return toTeaFailure("editTeaInfoAction", error, "No se pudo actualizar el té. Inténtalo de nuevo.", inputs);
  }
}

/**
 * Saves a guest's tea. Public on purpose: the guest has no account, and the secret token of their link, read
 * only from its cookie, is what names their participation. Nothing in the form can point at another one.
 */
export async function saveGuestTeaAction(
  prevState: null | TeaInfoActionResponse,
  formData: FormData,
): Promise<TeaInfoActionResponse> {
  const inputs = toSafeTeaFormInputs(formData);
  try {
    const token = (await cookies()).get(GUEST_COOKIE)?.value;
    const participation = token ? await getGuestParticipationByToken(token) : null;
    if (!participation) {
      return toTeaRefusal("Este enlace no es válido o ha caducado. Pide uno nuevo al GerenTé.", inputs);
    }
    Sentry.setUser({ id: `guest:${participation.id}` });
    const parsed = parseTeaForm(formData, inputs);
    if ("response" in parsed) {
      return parsed.response;
    }

    const { created } = await saveTeaForParticipation(
      { kind: "guest", participationId: participation.id },
      participation.id,
      parsed.submission,
    );
    revalidatePath("/invitado");
    return { message: created ? "Té guardado." : "Té actualizado.", success: true };
  } catch (error: unknown) {
    return toTeaFailure("saveGuestTeaAction", error, "No se pudo guardar el té. Inténtalo de nuevo.", inputs);
  }
}

// Only the parts the form sends: a part already published is not in it, and must stay untouched.
function toStoryPartsInput(formData: FormData): StoryPartsInput {
  const parts: StoryPartsInput = {};
  for (const key of ["storyPart2", "storyPart3"] as const) {
    const value = formData.get(key);
    if (typeof value === "string") {
      parts[key] = value;
    }
  }
  return parts;
}

function revalidateStoryPages(pagePath: string, participation: { day: null | { id: string } }) {
  revalidatePath(pagePath);
  if (participation.day) {
    revalidatePath(`/teaDay/${participation.day.id}`);
  }
}

function toStoryPartsFailure(action: string, error: unknown): ActionResponse {
  const isExpected =
    error instanceof UnauthenticatedError || error instanceof ForbiddenError || error instanceof ConflictError;
  if (isExpected) {
    console.warn(`[${action}] rejected: ${error.name} — ${error.message}`);
    return { message: error.message, success: false };
  }
  reportError(`[${action}] unexpected error`, error);
  return { message: "No se pudo guardar el relato. Inténtalo de nuevo.", success: false };
}

/** Saves the late story parts of the signed-in user's open participation, once their tea can no longer change. */
export async function saveMyStoryPartsAction(
  prevState: ActionResponse | null,
  formData: FormData,
): Promise<ActionResponse> {
  let participation: null | ParticipationForTeaEditing = null;
  try {
    const { role, userId } = await requireSession();
    participation = await getOpenParticipationByUserId(userId);
    if (!participation) {
      return { message: "No estás inscrito en ninguna edición abierta.", success: false };
    }
    await saveStoryPartsForParticipation(
      { id: userId, kind: "user", role },
      participation.id,
      toStoryPartsInput(formData),
    );
    revalidateStoryPages("/my-tea", participation);
    return { message: "Relato guardado.", success: true };
  } catch (error: unknown) {
    // A part published since the page loaded: the page comes back with only the parts still open.
    if (error instanceof ConflictError && participation) {
      revalidateStoryPages("/my-tea", participation);
    }
    return toStoryPartsFailure("saveMyStoryPartsAction", error);
  }
}

/** Saves a guest's late story parts. Public on purpose, like saveGuestTeaAction: the cookie's token names the guest. */
export async function saveGuestStoryPartsAction(
  prevState: ActionResponse | null,
  formData: FormData,
): Promise<ActionResponse> {
  let participation: null | ParticipationForTeaEditing = null;
  try {
    const token = (await cookies()).get(GUEST_COOKIE)?.value;
    participation = token ? await getGuestParticipationByToken(token) : null;
    if (!participation) {
      return { message: "Este enlace no es válido o ha caducado. Pide uno nuevo al GerenTé.", success: false };
    }
    Sentry.setUser({ id: `guest:${participation.id}` });
    await saveStoryPartsForParticipation(
      { kind: "guest", participationId: participation.id },
      participation.id,
      toStoryPartsInput(formData),
    );
    revalidateStoryPages("/invitado", participation);
    return { message: "Relato guardado.", success: true };
  } catch (error: unknown) {
    if (error instanceof ConflictError && participation) {
      revalidateStoryPages("/invitado", participation);
    }
    return toStoryPartsFailure("saveGuestStoryPartsAction", error);
  }
}
