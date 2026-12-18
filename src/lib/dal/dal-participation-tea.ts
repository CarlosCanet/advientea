import { Allergen, EditionStatus, Prisma, TeaType } from "@/generated/prisma/client";
import { getDaySchedule } from "@/lib/advientea-rules";
import { getNow } from "@/lib/advientea-time";
import { ConflictError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

import { getEditionInfo } from "./dal-edition";
import { PARTICIPATION_GONE } from "./dal-participation";
import { replaceStoryImagesInTransaction, StoryImageSlot } from "./dal-story-image";
import { rescoreDayGuessesInTransaction } from "./dal-tea-guess";
import { storyTeaWithImagesInclude } from "./includes";

// The participation row carries the guest token, so only these fields are loaded: the payload reaches the tea form.
const participationForTeaEditingSelect = {
  day: true,
  edition: { select: { name: true, status: true, year: true } },
  guestName: true,
  id: true,
  tea: { include: { ingredients: true, story: { include: storyTeaWithImagesInclude } } },
  userId: true,
  year: true,
} satisfies Prisma.ParticipationSelect;
export type ParticipationForTeaEditing = Prisma.ParticipationGetPayload<{
  select: typeof participationForTeaEditingSelect;
}>;

/**
 * The participation whose tea the user is preparing: the one in the active edition, otherwise the one in the
 * latest edition in preparation. An archived edition is over, so it never counts.
 */
export async function getOpenParticipationByUserId(userId: string): Promise<null | ParticipationForTeaEditing> {
  const participations = await prisma.participation.findMany({
    orderBy: { year: "desc" },
    select: participationForTeaEditingSelect,
    where: { edition: { status: { in: [EditionStatus.ACTIVE, EditionStatus.PREPARING] } }, userId },
  });
  return (
    participations.find((participation) => participation.edition.status === EditionStatus.ACTIVE) ??
    participations[0] ??
    null
  );
}

// enrolGuest generates 32 random bytes in base64url (43 characters): anything outside that alphabet, or far
// longer, cannot be a token and is not worth a query.
const GUEST_TOKEN_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * The guest participation a secret link opens, while its edition is open. Anything else, an account's
 * participation or an archived edition included, is no match.
 */
export async function getGuestParticipationByToken(token: string): Promise<null | ParticipationForTeaEditing> {
  if (!GUEST_TOKEN_PATTERN.test(token)) {
    return null;
  }
  return prisma.participation.findFirst({
    select: participationForTeaEditingSelect,
    where: {
      edition: { status: { in: [EditionStatus.ACTIVE, EditionStatus.PREPARING] } },
      guestName: { not: null },
      guestToken: token,
      userId: null,
    },
  });
}

/**
 * Whether the participation's day is played: part 1 is out, at 07:00 Madrid on the day, and guessing has opened.
 * Guesses before then do not count. A participation without a day has played nothing.
 */
export async function isParticipationDayPlayed(participationId: string, now: Date = getNow()): Promise<boolean> {
  const participation = await prisma.participation.findUnique({
    select: { day: { select: { dayNumber: true } }, year: true },
    where: { id: participationId },
  });
  if (!participation?.day) {
    return false;
  }
  return getDaySchedule(participation.day.dayNumber, await getEditionInfo(participation.year), now).isPart1Released;
}

export type ParticipationTeaInput = {
  content: {
    addMilk: boolean;
    allergens: Array<Allergen>;
    canReinfuse: boolean;
    description?: string;
    hasTheine: boolean;
    infusionTime: number;
    ingredientIds: Array<string>;
    moreIndications?: string;
    name: string;
    /** «Sin alérgenos»: stored as declared, and it empties `allergens`. */
    noAllergens: boolean;
    reinfuseNumber?: number;
    storeName?: string;
    teaType: TeaType;
    temperature: number;
    url?: string;
  };
  images: Array<StoryImageSlot>;
  story: { onlyMusic: boolean; storyPart1?: string; storyPart2?: string; storyPart3?: string; youtubeURL?: string };
};

export type SavedParticipationTea = {
  /** True when this call created the tea. */
  created: boolean;
  /** Cloudinary assets of the image rows this call deleted, for the caller to delete once this has committed. */
  removedPublicIds: Array<string>;
  teaId: string;
};

// A blank field is stored as null, so emptying it in the form clears it.
function toNullableText(value: null | string | undefined): null | string {
  return value === undefined || value === null || value.trim() === "" ? null : value;
}

function toTeaContentData(content: ParticipationTeaInput["content"]) {
  return {
    addMilk: content.addMilk,
    // Emptied here too, so that a stored «Sin alérgenos» never comes with an allergen.
    allergens: content.noAllergens ? [] : content.allergens,
    canReinfuse: content.canReinfuse,
    description: toNullableText(content.description),
    hasTheine: content.hasTheine,
    infusionTime: content.infusionTime,
    moreIndications: toNullableText(content.moreIndications),
    name: content.name,
    noAllergens: content.noAllergens,
    reinfuseNumber: content.reinfuseNumber ?? null,
    storeName: toNullableText(content.storeName),
    teaType: content.teaType,
    temperature: content.temperature,
    url: toNullableText(content.url),
  };
}

// A repeated id would insert the same link row twice.
function toIngredientLinks(ingredientIds: Array<string>): Array<{ id: string }> {
  return [...new Set(ingredientIds)].map((id) => ({ id }));
}

function toStoryData(story: ParticipationTeaInput["story"]) {
  return {
    onlyMusic: story.onlyMusic,
    storyPart1: toNullableText(story.storyPart1),
    storyPart2: toNullableText(story.storyPart2),
    storyPart3: toNullableText(story.storyPart3),
    youtubeURL: toNullableText(story.youtubeURL),
  };
}

/**
 * Creates or updates the tea of a participation, with its story and images, in one transaction. The tea type,
 * the ingredients and the allergens are written as given, each list replacing the stored one; the participation's
 * day is never touched. With `refuseArchivedEdition`, an archived edition refuses the save. With
 * `refusePlayedDay`, a tea whose day is played (part 1 is out, at 07:00) cannot be changed: from then on it can be
 * guessed, and guesses are scored against it. A missing tea can always be created, since without a tea nobody could
 * guess, so nothing has been scored. When the participation holds a day, the guesses counted on it are scored again against the saved tea,
 * so a manager's correction reaches the rankings.
 */
export async function saveParticipationTea(
  participationId: string,
  input: ParticipationTeaInput,
  options: { refuseArchivedEdition: boolean; refusePlayedDay: boolean },
  now: Date = getNow(),
): Promise<SavedParticipationTea> {
  try {
    return await prisma.$transaction(async (tx) => {
      // Locked before it is read: two saves of one participation run one after the other, so the second finds
      // the tea the first created instead of creating another, and unenrolParticipant waits for this one.
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "DayAssignment" WHERE "id" = ${participationId} FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new ConflictError(PARTICIPATION_GONE);
      }
      // Each relation is read with its own query: several in one include run at once on the transaction's
      // single connection, which pg deprecates.
      const participation = await tx.participation.findUniqueOrThrow({
        select: { dayId: true, year: true },
        where: { id: participationId },
      });
      const { year } = participation;
      const edition = await tx.edition.findUniqueOrThrow({
        select: { _count: { select: { participations: true } }, status: true, year: true },
        where: { year },
      });
      if (options.refuseArchivedEdition && edition.status === EditionStatus.ARCHIVED) {
        throw new ConflictError(`La edición ${year} está archivada y sus tés ya no se pueden cambiar.`);
      }
      const existingTea = await tx.tea.findUnique({ select: { id: true }, where: { participationId } });
      if (options.refusePlayedDay && existingTea && participation.dayId) {
        const day = await tx.day.findUniqueOrThrow({ select: { dayNumber: true }, where: { id: participation.dayId } });
        const editionInfo = { lastDayNumber: edition._count.participations, status: edition.status, year };
        if (getDaySchedule(day.dayNumber, editionInfo, now).isPart1Released) {
          throw new ConflictError(
            "Ya se puede adivinar tu té y ya no se puede cambiar. Recarga la página para ver qué partes del relato puedes escribir aún. Si hay un error, avisa al GerenTé.",
          );
        }
      }

      const content = toTeaContentData(input.content);
      const ingredientLinks = toIngredientLinks(input.content.ingredientIds);
      const tea = existingTea
        ? await tx.tea.update({
            data: { ...content, ingredients: { set: ingredientLinks } },
            select: { id: true },
            where: { id: existingTea.id },
          })
        : await tx.tea.create({
            data: { ...content, ingredients: { connect: ingredientLinks }, participationId },
            select: { id: true },
          });
      // After the write: the guesses are scored against the type and ingredients just saved.
      if (participation.dayId) {
        await rescoreDayGuessesInTransaction(tx, participation.dayId);
      }

      const storyData = toStoryData(input.story);
      let story = existingTea ? await tx.storyTea.findUnique({ select: { id: true }, where: { teaId: tea.id } }) : null;
      if (story) {
        await tx.storyTea.update({ data: storyData, where: { id: story.id } });
      } else {
        const hasStory =
          storyData.onlyMusic ||
          storyData.storyPart1 !== null ||
          storyData.storyPart2 !== null ||
          storyData.storyPart3 !== null ||
          storyData.youtubeURL !== null ||
          // An existing slot cannot belong to a story that does not exist yet, so only a new one counts.
          input.images.some((slot) => slot.kind === "new");
        if (hasStory) {
          story = await tx.storyTea.create({ data: { ...storyData, teaId: tea.id }, select: { id: true } });
        }
      }

      // A story created just now has no rows yet, so existing slots find nothing to keep and are ignored.
      const removedPublicIds = story ? await replaceStoryImagesInTransaction(tx, story.id, input.images) : [];
      return { created: existingTea === null, removedPublicIds, teaId: tea.id };
    });
  } catch (error) {
    // The lock should leave no room for this; the foreign keys answer for a participation deleted mid-flight anyway.
    if (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2003" || error.code === "P2025")) {
      throw new ConflictError(PARTICIPATION_GONE);
    }
    throw error;
  }
}

export type StoryPartsInput = { storyPart2?: null | string; storyPart3?: null | string };

const STORY_PART_KEYS = [
  { key: "storyPart2", number: 2, releasedFlag: "isPart2Released" },
  { key: "storyPart3", number: 3, releasedFlag: "isPart3Released" },
] as const;

/**
 * Writes the late story parts given (a key left out is untouched) of the participation's existing tea, refusing a
 * part already published. Touches nothing else: not the tea, not part 1, the video, onlyMusic or the images, and
 * scores nothing again.
 */
export async function saveParticipationStoryParts(
  participationId: string,
  parts: StoryPartsInput,
  now: Date = getNow(),
): Promise<void> {
  try {
    await prisma.$transaction(async (tx) => {
      // Locked as in saveParticipationTea, so that this waits for a full save or an unenrolment of the same row.
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "DayAssignment" WHERE "id" = ${participationId} FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new ConflictError(PARTICIPATION_GONE);
      }
      const participation = await tx.participation.findUniqueOrThrow({
        select: { dayId: true, year: true },
        where: { id: participationId },
      });
      const { year } = participation;
      const edition = await tx.edition.findUniqueOrThrow({
        select: { _count: { select: { participations: true } }, status: true, year: true },
        where: { year },
      });
      if (edition.status === EditionStatus.ARCHIVED) {
        throw new ConflictError(`La edición ${year} está archivada y sus tés ya no se pueden cambiar.`);
      }
      const tea = await tx.tea.findUnique({ select: { id: true }, where: { participationId } });
      if (!tea) {
        throw new ConflictError("Primero tienes que subir tu té.");
      }

      const givenParts = STORY_PART_KEYS.filter((part) => part.key in parts);
      if (participation.dayId) {
        const day = await tx.day.findUniqueOrThrow({ select: { dayNumber: true }, where: { id: participation.dayId } });
        const editionInfo = { lastDayNumber: edition._count.participations, status: edition.status, year };
        const schedule = getDaySchedule(day.dayNumber, editionInfo, now);
        const published = givenParts.find((part) => schedule[part.releasedFlag]);
        if (published) {
          throw new ConflictError(
            `La parte ${published.number} del relato ya se ha publicado y ya no se puede cambiar.`,
          );
        }
      }
      if (givenParts.length === 0) {
        return;
      }

      const data: StoryPartsInput = {};
      for (const part of givenParts) {
        data[part.key] = toNullableText(parts[part.key]);
      }
      const story = await tx.storyTea.findUnique({ select: { id: true }, where: { teaId: tea.id } });
      if (story) {
        await tx.storyTea.update({ data, where: { id: story.id } });
      } else if (Object.values(data).some((value) => value !== null)) {
        await tx.storyTea.create({ data: { ...data, teaId: tea.id } });
      }
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2003" || error.code === "P2025")) {
      throw new ConflictError(PARTICIPATION_GONE);
    }
    throw error;
  }
}
