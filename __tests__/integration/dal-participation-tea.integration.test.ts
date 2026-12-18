import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Prisma, type TeaGuess } from "@/generated/prisma/client";
import { Allergen, EditionStatus, TeaType } from "@/generated/prisma/enums";
import {
  addStoryTea,
  addTea,
  enrolGuest,
  enrolUser,
  getGuestParticipationByToken,
  getOpenParticipationByUserId,
  isParticipationDayPlayed,
  type ParticipationTeaInput,
  replaceStoryImages,
  saveParticipationStoryParts,
  saveParticipationTea,
  type StoryPartsInput,
  unenrolParticipant,
  upsertEdition,
} from "@/lib/dal";
import { ConflictError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

// The seed gives 2025 an active edition with five participants, each on a day: day 1 manager "Deinos" (tea
// "Ruta del desierto", ROOIBOS, two ingredients, a story with three images), day 2 guest "Anónimo" (tea
// "Pakistaní", a story with one image), days 3, 4 and 5 to "Ñita", "Sony" and "mikoalilla", without a tea.
// The admin "CarlosC" is enrolled nowhere.
const beforeTheEdition = new Date("2025-11-15T12:00:00+01:00");
const duringTheEdition = new Date("2025-12-10T12:00:00+01:00");

const NO_LONGER_ENROLLED = "Esa inscripción ya no existe.";
const editionArchived = (year: number) => `La edición ${year} está archivada y sus tés ya no se pueden cambiar.`;
const NO_TEA_YET = "Primero tienes que subir tu té.";
const partPublished = (part: 2 | 3) => `La parte ${part} del relato ya se ha publicado y ya no se puede cambiar.`;
const DAY_PLAYED =
  "Ya se puede adivinar tu té y ya no se puede cambiar. Recarga la página para ver qué partes del relato puedes escribir aún. Si hay un error, avisa al GerenTé.";

// What a USER asks for, what a calendar manager asks for, and what an admin asks for.
const REFUSE_PLAYED = { refuseArchivedEdition: true, refusePlayedDay: true };
const ALLOW_PLAYED = { refuseArchivedEdition: true, refusePlayedDay: false };
const ALLOW_ALL = { refuseArchivedEdition: false, refusePlayedDay: false };

// Who wins a race is a matter of timing, so each one is run a few times, with someone new every time.
const ROUNDS = 5;

async function ingredientNamed(name: string) {
  return prisma.teaIngredient.findUniqueOrThrow({ where: { name } });
}

// The catalogue's ids come from the data migration and are looked up by name before each test. Neither mint nor ginger
// is in a seeded tea.
let mintId: string;
let gingerId: string;
let fullContent: ParticipationTeaInput["content"];
let bareContent: ParticipationTeaInput["content"];

beforeEach(async () => {
  mintId = (await ingredientNamed("Menta")).id;
  gingerId = (await ingredientNamed("Jengibre")).id;
  fullContent = {
    addMilk: true,
    allergens: [Allergen.MILK, Allergen.SOY],
    canReinfuse: true,
    description: "Rooibos, canela y vainilla",
    hasTheine: true,
    infusionTime: 4,
    ingredientIds: [mintId, gingerId],
    moreIndications: "Sin azúcar",
    name: "Té de la casa",
    noAllergens: false,
    reinfuseNumber: 2,
    storeName: "La tetera azul",
    teaType: TeaType.GREEN,
    temperature: 85,
    url: "https://www.example.com/te-de-la-casa",
  };
  bareContent = {
    addMilk: false,
    allergens: [],
    canReinfuse: false,
    hasTheine: false,
    infusionTime: 3,
    ingredientIds: [mintId],
    name: "Té sin más",
    noAllergens: true,
    teaType: TeaType.HERBAL,
    temperature: 90,
  };
});

/** A tea as `addTea` writes it straight to the database, without ingredients. */
const bareTea = {
  addMilk: false,
  canReinfuse: false,
  hasTheine: false,
  infusionTime: 3,
  name: "Té sin más",
  teaType: TeaType.HERBAL,
  temperature: 90,
};

/** The ids of a tea's ingredients, sorted. */
function idsOf(ingredients: Array<{ id: string }>) {
  return ingredients.map((ingredient) => ingredient.id).toSorted();
}

const noStory: ParticipationTeaInput["story"] = { onlyMusic: false };

const fullStory: ParticipationTeaInput["story"] = {
  onlyMusic: false,
  storyPart1: "Érase una vez",
  storyPart2: "un té",
  storyPart3: "que nadie adivinó",
  youtubeURL: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
};

function teaInput(overrides: Partial<ParticipationTeaInput> = {}): ParticipationTeaInput {
  return { content: fullContent, images: [], story: noStory, ...overrides };
}

async function userNamed(username: string) {
  return prisma.user.findFirstOrThrow({ where: { username } });
}

async function participationOn(dayNumber: number, year = 2025) {
  return prisma.participation.findFirstOrThrow({ where: { day: { dayNumber, year } } });
}

async function setEditionStatus(status: EditionStatus, year = 2025) {
  await prisma.edition.update({ data: { status }, where: { year } });
}

// A guess hangs from the day row, not from whoever holds it.
async function addGuess(dayNumber: number, year = 2025) {
  const guesser = await prisma.user.findFirstOrThrow();
  const row = await prisma.day.upsert({
    create: { dayNumber, year },
    update: {},
    where: { dayNumber_year: { dayNumber, year } },
  });
  return prisma.teaGuess.create({ data: { dayId: row.id, userId: guesser.id } });
}

// Straight to the rows: enrolling through the DAL refuses archived editions, and these tests need people there.
async function participationIn(year: number, status: EditionStatus, userId: string, dayNumber?: number) {
  await upsertEdition(year, status);
  const day = dayNumber === undefined ? null : await prisma.day.create({ data: { dayNumber, year } });
  return prisma.participation.create({ data: { dayId: day?.id ?? null, userId, year } });
}

async function teaWithStoryOf(participationId: string) {
  return prisma.tea.findUnique({
    include: {
      ingredients: { orderBy: { id: "asc" } },
      story: { include: { images: { orderBy: { order: "asc" } } } },
    },
    where: { participationId },
  });
}

/** Every row a save could reach, whole: what a refusal must leave as it was. */
async function everything() {
  const [days, guesses, images, participations, stories, teas] = await Promise.all([
    prisma.day.findMany({ orderBy: { id: "asc" } }),
    prisma.teaGuess.findMany({ orderBy: { id: "asc" } }),
    prisma.storyImage.findMany({ orderBy: { id: "asc" } }),
    prisma.participation.findMany({ orderBy: { id: "asc" } }),
    prisma.storyTea.findMany({ orderBy: { id: "asc" } }),
    prisma.tea.findMany({ include: { ingredients: { orderBy: { id: "asc" } } }, orderBy: { id: "asc" } }),
  ]);
  return { days, guesses, images, participations, stories, teas };
}

async function expectConflict(call: Promise<unknown>, message: string) {
  const error: unknown = await call.catch((reason: unknown) => reason);
  expect(error).toBeInstanceOf(ConflictError);
  expect((error as ConflictError).message).toBe(message);
}

/** Makes the next transaction fail the way Prisma does when a concurrent request changes the rows under it. */
function failNextTransaction(code: string) {
  const error = new Prisma.PrismaClientKnownRequestError("simulated race", { clientVersion: "test", code });
  return vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(error);
}

describe("dal participation tea", () => {
  // A simulated failure that the call never reaches would otherwise break the reset of the next test.
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("getOpenParticipationByUserId", () => {
    it("returns the participation of the user in the active edition, with its day and its edition", async () => {
      const ana = await userNamed("Ñita");
      const held = await participationOn(3);
      const edition = await prisma.edition.findUniqueOrThrow({ where: { year: 2025 } });

      const result = await getOpenParticipationByUserId(ana.id);

      expect(result).toMatchObject({
        day: { dayNumber: 3, id: held.dayId },
        edition: { name: edition.name, status: EditionStatus.ACTIVE, year: 2025 },
        id: held.id,
        tea: null,
        userId: ana.id,
        year: 2025,
      });
    });

    it("carries the tea with its story and the images in their order", async () => {
      const manager = await userNamed("Deinos");
      const held = await participationOn(1);
      const tea = (await teaWithStoryOf(held.id))!;
      const [first, second, third] = tea.story!.images;
      // Reordered so that the order of the rows on disk and their position differ.
      await replaceStoryImages(tea.story!.id, [
        { id: third.id, kind: "existing" },
        { id: first.id, kind: "existing" },
        { id: second.id, kind: "existing" },
      ]);

      const result = await getOpenParticipationByUserId(manager.id);

      expect(result?.tea).toMatchObject({
        id: tea.id,
        name: "Ruta del desierto",
        story: {
          id: tea.story!.id,
          storyPart1: "Todo pasó hace tiempo",
        },
      });
      expect(result?.tea?.story?.images.map((image) => [image.publicId, image.order])).toEqual([
        [third.publicId, 0],
        [first.publicId, 1],
        [second.publicId, 2],
      ]);
    });

    it("gives a null day to a participation that has none yet", async () => {
      const admin = await userNamed("CarlosC");
      const enrolled = await enrolUser(2025, admin.id);

      const result = await getOpenParticipationByUserId(admin.id);

      expect(result).toMatchObject({ day: null, id: enrolled.id, tea: null, year: 2025 });
    });

    it("prefers the active edition over one in preparation", async () => {
      const ana = await userNamed("Ñita");
      const active = await participationOn(3);
      await upsertEdition(2030, EditionStatus.PREPARING);
      await enrolUser(2030, ana.id);

      const result = await getOpenParticipationByUserId(ana.id);

      expect(result).toMatchObject({ edition: { status: EditionStatus.ACTIVE, year: 2025 }, id: active.id });
    });

    it("falls back to the edition in preparation with the highest year when there is none active for them", async () => {
      const admin = await userNamed("CarlosC");
      // Created in this order so that neither the first nor the last one created is the answer by accident.
      await upsertEdition(2030, EditionStatus.PREPARING);
      await upsertEdition(2032, EditionStatus.PREPARING);
      await upsertEdition(2031, EditionStatus.PREPARING);
      await enrolUser(2030, admin.id);
      const highest = await enrolUser(2032, admin.id);
      await enrolUser(2031, admin.id);

      const result = await getOpenParticipationByUserId(admin.id);

      expect(result).toMatchObject({
        edition: { status: EditionStatus.PREPARING, year: 2032 },
        id: highest.id,
        year: 2032,
      });
    });

    it("falls back to an edition in preparation when the edition they played is archived", async () => {
      const ana = await userNamed("Ñita");
      await upsertEdition(2030, EditionStatus.PREPARING);
      const next = await enrolUser(2030, ana.id);
      await setEditionStatus(EditionStatus.ARCHIVED);

      const result = await getOpenParticipationByUserId(ana.id);

      expect(result).toMatchObject({ edition: { status: EditionStatus.PREPARING, year: 2030 }, id: next.id });
    });

    it("never returns a participation in an archived edition, even one with a higher year", async () => {
      const admin = await userNamed("CarlosC");
      await participationIn(2033, EditionStatus.ARCHIVED, admin.id, 1);
      await upsertEdition(2030, EditionStatus.PREPARING);
      const preparing = await enrolUser(2030, admin.id);

      const result = await getOpenParticipationByUserId(admin.id);

      expect(result?.id).toBe(preparing.id);
    });

    it("returns null when the user is only in archived editions", async () => {
      const admin = await userNamed("CarlosC");
      await participationIn(2024, EditionStatus.ARCHIVED, admin.id, 1);

      expect(await getOpenParticipationByUserId(admin.id)).toBeNull();
    });

    it("returns null when the user is enrolled nowhere, and for an unknown user", async () => {
      const admin = await userNamed("CarlosC");

      expect(await getOpenParticipationByUserId(admin.id)).toBeNull();
      expect(await getOpenParticipationByUserId("no-such-user")).toBeNull();
    });

    it("never carries the guest token", async () => {
      const ana = await userNamed("Ñita");
      const held = await participationOn(3);
      // Whether a user's participation can get a token or not, this one has one the payload could leak.
      await prisma.participation.update({ data: { guestToken: "token-of-ana" }, where: { id: held.id } });

      const result = await getOpenParticipationByUserId(ana.id);

      expect(result).not.toBeNull();
      expect(result).not.toHaveProperty("guestToken");
      const payload = JSON.stringify(result);
      expect(payload).not.toContain("token-of-ana");
      expect(payload).not.toContain("guestToken");
    });
  });

  describe("getGuestParticipationByToken", () => {
    async function tokenOf(participationId: string) {
      const { guestToken } = await prisma.participation.findUniqueOrThrow({
        select: { guestToken: true },
        where: { id: participationId },
      });
      return guestToken!;
    }

    it("returns the guest of an active edition with their name, day, tea and edition", async () => {
      const guest = await participationOn(2);
      const tea = (await teaWithStoryOf(guest.id))!;
      const edition = await prisma.edition.findUniqueOrThrow({ where: { year: 2025 } });

      const result = await getGuestParticipationByToken(await tokenOf(guest.id));

      expect(result).toMatchObject({
        day: { dayNumber: 2, id: guest.dayId },
        edition: { name: edition.name, status: EditionStatus.ACTIVE, year: 2025 },
        guestName: "Anónimo",
        id: guest.id,
        tea: { id: tea.id, name: "Pakistaní", story: { id: tea.story!.id } },
        userId: null,
        year: 2025,
      });
      expect(result?.tea?.story?.images.map((image) => image.publicId)).toEqual(
        tea.story!.images.map((image) => image.publicId),
      );
    });

    it("returns a guest of an edition in preparation, without a day or a tea yet", async () => {
      await upsertEdition(2030, EditionStatus.PREPARING);
      const enrolled = await enrolGuest(2030, "Prima Lejana");

      const result = await getGuestParticipationByToken(enrolled.guestToken!);

      expect(result).toMatchObject({
        day: null,
        edition: { status: EditionStatus.PREPARING, year: 2030 },
        guestName: "Prima Lejana",
        id: enrolled.id,
        tea: null,
      });
    });

    it("never matches the participation of an account, even one that has a token", async () => {
      const ana = await participationOn(3);
      await prisma.participation.update({ data: { guestToken: "token-of-ana" }, where: { id: ana.id } });

      expect(await getGuestParticipationByToken("token-of-ana")).toBeNull();
    });

    it("returns null for a guest of an archived edition", async () => {
      const guest = await participationOn(2);
      await setEditionStatus(EditionStatus.ARCHIVED);

      expect(await getGuestParticipationByToken(await tokenOf(guest.id))).toBeNull();
    });

    it("returns null for an unknown token and for an empty one", async () => {
      expect(await getGuestParticipationByToken("no-such-token")).toBeNull();
      expect(await getGuestParticipationByToken("")).toBeNull();
    });

    it("never carries the guest token", async () => {
      const guest = await participationOn(2);
      const token = await tokenOf(guest.id);

      const result = await getGuestParticipationByToken(token);

      expect(result).not.toBeNull();
      expect(result).not.toHaveProperty("guestToken");
      const payload = JSON.stringify(result);
      expect(payload).not.toContain(token);
      expect(payload).not.toContain("guestToken");
    });
  });

  describe("isParticipationDayPlayed", () => {
    it("is false for a participation without a day, even in the middle of the edition", async () => {
      const enrolled = await enrolGuest(2025, "Prima Lejana");

      expect(await isParticipationDayPlayed(enrolled.id, duringTheEdition)).toBe(false);
    });

    it("is false for an unknown participation", async () => {
      expect(await isParticipationDayPlayed("no-such-participation", duringTheEdition)).toBe(false);
    });

    it("follows the schedule of an active edition: not played until part 1 is out at 07:00 of the day", async () => {
      const ana = await participationOn(3);

      expect(await isParticipationDayPlayed(ana.id, beforeTheEdition)).toBe(false);
      expect(await isParticipationDayPlayed(ana.id, new Date("2025-12-02T23:59:00+01:00"))).toBe(false);
      expect(await isParticipationDayPlayed(ana.id, new Date("2025-12-03T00:00:00+01:00"))).toBe(false);
      expect(await isParticipationDayPlayed(ana.id, new Date("2025-12-03T00:30:00+01:00"))).toBe(false);
      expect(await isParticipationDayPlayed(ana.id, new Date("2025-12-03T06:59:00+01:00"))).toBe(false);
      expect(await isParticipationDayPlayed(ana.id, new Date("2025-12-03T07:00:00+01:00"))).toBe(true);
      expect(await isParticipationDayPlayed(ana.id, new Date("2025-12-03T23:59:00+01:00"))).toBe(true);
      expect(await isParticipationDayPlayed(ana.id, new Date("2025-12-04T00:00:00+01:00"))).toBe(true);
      expect(await isParticipationDayPlayed(ana.id, duringTheEdition)).toBe(true);
    });

    it("reads the instant in Madrid time: 05:30Z is 06:30 there and not played, 06:00Z is 07:00 and played", async () => {
      const ana = await participationOn(3);

      expect(await isParticipationDayPlayed(ana.id, new Date("2025-12-02T23:30:00Z"))).toBe(false);
      expect(await isParticipationDayPlayed(ana.id, new Date("2025-12-03T05:30:00Z"))).toBe(false);
      expect(await isParticipationDayPlayed(ana.id, new Date("2025-12-03T06:00:00Z"))).toBe(true);
    });

    it("looks at the day of that participation, not at the others", async () => {
      const ana = await participationOn(3);
      const miko = await participationOn(5);
      const onTheFourth = new Date("2025-12-04T10:00:00+01:00");

      expect(await isParticipationDayPlayed(ana.id, onTheFourth)).toBe(true);
      expect(await isParticipationDayPlayed(miko.id, onTheFourth)).toBe(false);
    });

    it("does not open the days of an edition in preparation by date", async () => {
      await setEditionStatus(EditionStatus.PREPARING);
      const ana = await participationOn(3);

      expect(await isParticipationDayPlayed(ana.id, duringTheEdition)).toBe(false);
      expect(await isParticipationDayPlayed(ana.id, new Date("2025-12-03T07:00:00+01:00"))).toBe(false);
    });

    it("treats every day of an archived edition as played", async () => {
      await setEditionStatus(EditionStatus.ARCHIVED);
      const ana = await participationOn(3);

      expect(await isParticipationDayPlayed(ana.id, beforeTheEdition)).toBe(true);
    });

    it("does not count guesses: a day with a guess is not played before its part 1 is out", async () => {
      const ana = await participationOn(3);
      await addGuess(3);

      expect(await isParticipationDayPlayed(ana.id, beforeTheEdition)).toBe(false);
      expect(await isParticipationDayPlayed(ana.id, new Date("2025-12-02T12:00:00+01:00"))).toBe(false);
      expect(await isParticipationDayPlayed(ana.id, new Date("2025-12-03T00:30:00+01:00"))).toBe(false);
      expect(await isParticipationDayPlayed(ana.id, new Date("2025-12-03T06:59:00+01:00"))).toBe(false);
      expect(await isParticipationDayPlayed(ana.id, new Date("2025-12-03T07:00:00+01:00"))).toBe(true);
    });

    it("is false for a day with a guess in an edition in preparation", async () => {
      await setEditionStatus(EditionStatus.PREPARING);
      const ana = await participationOn(3);
      await addGuess(3);

      expect(await isParticipationDayPlayed(ana.id, duringTheEdition)).toBe(false);
    });

    it.each([
      { guessed: 2030, held: 2025 },
      { guessed: 2025, held: 2030 },
    ])("does not count a guess on day 3 of $guessed for the holder of day 3 of $held", async ({ guessed, held }) => {
      await setEditionStatus(EditionStatus.PREPARING);
      await upsertEdition(2030, EditionStatus.PREPARING);
      const guest = await enrolGuest(2030, "Fantasma");
      const three2030 = await prisma.day.create({ data: { dayNumber: 3, year: 2030 } });
      await prisma.participation.update({ data: { dayId: three2030.id }, where: { id: guest.id } });
      await addGuess(3, guessed);
      const holder = await participationOn(3, held);

      expect(await isParticipationDayPlayed(holder.id, duringTheEdition)).toBe(false);
    });
  });

  describe("saveParticipationTea", () => {
    describe("creating the tea", () => {
      it("creates the tea of a participation that has none, with every field, and says it created it", async () => {
        const ana = await participationOn(3);

        const result = await saveParticipationTea(ana.id, teaInput(), REFUSE_PLAYED, beforeTheEdition);

        const tea = await teaWithStoryOf(ana.id);
        expect(result).toEqual({ created: true, removedPublicIds: [], teaId: tea!.id });
        expect(tea).toMatchObject({
          addMilk: true,
          canReinfuse: true,
          description: "Rooibos, canela y vainilla",
          hasTheine: true,
          infusionTime: 4,
          moreIndications: "Sin azúcar",
          name: "Té de la casa",
          participationId: ana.id,
          reinfuseNumber: 2,
          storeName: "La tetera azul",
          teaType: TeaType.GREEN,
          temperature: 85,
          url: "https://www.example.com/te-de-la-casa",
        });
        expect(idsOf(tea!.ingredients)).toEqual([mintId, gingerId].toSorted());
        expect(tea!.allergens.toSorted()).toEqual([Allergen.MILK, Allergen.SOY]);
        expect(tea!.noAllergens).toBe(false);
      });

      it("creates a tea with its single ingredient and no allergen", async () => {
        const ana = await participationOn(3);

        await saveParticipationTea(ana.id, teaInput({ content: bareContent }), REFUSE_PLAYED, beforeTheEdition);

        const tea = (await teaWithStoryOf(ana.id))!;
        expect(tea.teaType).toBe(TeaType.HERBAL);
        expect(idsOf(tea.ingredients)).toEqual([mintId]);
        expect(tea.allergens).toEqual([]);
        expect(tea.noAllergens).toBe(true);
      });

      it("connects the ingredients without changing the catalogue or the other teas' ingredients", async () => {
        const ana = await participationOn(3);
        const catalogue = await prisma.teaIngredient.findMany({ orderBy: { id: "asc" } });
        const others = await prisma.tea.findMany({ include: { ingredients: true }, orderBy: { id: "asc" } });

        await saveParticipationTea(ana.id, teaInput(), REFUSE_PLAYED, beforeTheEdition);

        expect(await prisma.teaIngredient.findMany({ orderBy: { id: "asc" } })).toEqual(catalogue);
        const othersAfter = await prisma.tea.findMany({
          include: { ingredients: true },
          orderBy: { id: "asc" },
          where: { id: { in: others.map((tea) => tea.id) } },
        });
        expect(othersAfter.map((tea) => [tea.id, idsOf(tea.ingredients)])).toEqual(
          others.map((tea) => [tea.id, idsOf(tea.ingredients)]),
        );
      });

      it.each(Object.values(TeaType))("creates the tea with the type %s given", async (teaType) => {
        const ana = await participationOn(3);

        await saveParticipationTea(
          ana.id,
          teaInput({ content: { ...bareContent, teaType } }),
          REFUSE_PLAYED,
          beforeTheEdition,
        );

        expect((await teaWithStoryOf(ana.id))?.teaType).toBe(teaType);
      });

      it("stores the optional fields left out as null", async () => {
        const ana = await participationOn(3);

        await saveParticipationTea(ana.id, teaInput({ content: bareContent }), REFUSE_PLAYED, beforeTheEdition);

        expect(await teaWithStoryOf(ana.id)).toMatchObject({
          description: null,
          moreIndications: null,
          name: "Té sin más",
          reinfuseNumber: null,
          storeName: null,
          url: null,
        });
      });

      it("stores blank optional fields as null", async () => {
        const ana = await participationOn(3);
        const blanks = { ...bareContent, description: "", moreIndications: "   ", storeName: "", url: " \t " };

        await saveParticipationTea(ana.id, teaInput({ content: blanks }), REFUSE_PLAYED, beforeTheEdition);

        expect(await teaWithStoryOf(ana.id)).toMatchObject({
          description: null,
          moreIndications: null,
          storeName: null,
          url: null,
        });
      });

      it("creates the tea of someone enrolled without a day", async () => {
        const enrolled = await enrolGuest(2025, "Prima Lejana");

        // Never played without a day, even in the middle of the edition and with the played days refused.
        const result = await saveParticipationTea(enrolled.id, teaInput(), REFUSE_PLAYED, duringTheEdition);

        expect(result.created).toBe(true);
        expect((await teaWithStoryOf(enrolled.id))?.id).toBe(result.teaId);
      });

      it("creates no story when there is no story text, no music and no image", async () => {
        const ana = await participationOn(3);

        await saveParticipationTea(ana.id, teaInput({ story: noStory }), REFUSE_PLAYED, beforeTheEdition);

        expect((await teaWithStoryOf(ana.id))?.story).toBeNull();
      });

      it("creates no story when every story field is blank", async () => {
        const ana = await participationOn(3);
        const blankStory = { onlyMusic: false, storyPart1: "  ", storyPart2: "", storyPart3: "\n", youtubeURL: " " };

        await saveParticipationTea(ana.id, teaInput({ story: blankStory }), REFUSE_PLAYED, beforeTheEdition);

        expect((await teaWithStoryOf(ana.id))?.story).toBeNull();
      });

      it.each([
        { story: { onlyMusic: false, storyPart1: "Érase una vez" }, what: "the first part" },
        { story: { onlyMusic: false, storyPart2: "un té" }, what: "the second part" },
        { story: { onlyMusic: false, storyPart3: "que nadie adivinó" }, what: "the third part" },
        { story: { onlyMusic: false, youtubeURL: "https://www.youtube.com/watch?v=jfKfPfyJRdk" }, what: "a song" },
        { story: { onlyMusic: true }, what: "only music" },
      ])("creates the story when it has $what alone, with the rest null", async ({ story }) => {
        const ana = await participationOn(3);

        await saveParticipationTea(ana.id, teaInput({ story }), REFUSE_PLAYED, beforeTheEdition);

        expect((await teaWithStoryOf(ana.id))?.story).toMatchObject({
          images: [],
          onlyMusic: story.onlyMusic,
          storyPart1: story.storyPart1 ?? null,
          storyPart2: story.storyPart2 ?? null,
          storyPart3: story.storyPart3 ?? null,
          youtubeURL: story.youtubeURL ?? null,
        });
      });

      it("creates the story when there is only an image, with the images in the order given", async () => {
        const ana = await participationOn(3);
        const images = [
          { kind: "new" as const, publicId: "advientea-local/2025/teaDay/second" },
          { kind: "new" as const, publicId: "advientea-local/2025/teaDay/first" },
        ];

        const result = await saveParticipationTea(ana.id, teaInput({ images }), REFUSE_PLAYED, beforeTheEdition);

        const story = (await teaWithStoryOf(ana.id))?.story;
        expect(story).toMatchObject({ storyPart1: null, storyPart2: null, storyPart3: null, youtubeURL: null });
        expect(story?.images.map((image) => [image.publicId, image.order])).toEqual([
          ["advientea-local/2025/teaDay/second", 0],
          ["advientea-local/2025/teaDay/first", 1],
        ]);
        expect(result.removedPublicIds).toEqual([]);
      });

      it("creates no story for a new tea when its only slots are existing images", async () => {
        const ana = await participationOn(3);
        const manager = await participationOn(1);
        const theirs = (await teaWithStoryOf(manager.id))!.story!;

        const result = await saveParticipationTea(
          ana.id,
          teaInput({
            images: [
              { id: theirs.images[0].id, kind: "existing" },
              { id: "no-such-image", kind: "existing" },
            ],
            story: noStory,
          }),
          REFUSE_PLAYED,
          beforeTheEdition,
        );

        expect(result.created).toBe(true);
        expect((await teaWithStoryOf(ana.id))!.story).toBeNull();
        expect(result.removedPublicIds).toEqual([]);
        expect((await teaWithStoryOf(manager.id))!.story!.images).toEqual(theirs.images);
      });

      it("ignores the existing images named for a new tea, and never touches the story they belong to", async () => {
        const ana = await participationOn(3);
        const manager = await participationOn(1);
        const theirs = (await teaWithStoryOf(manager.id))!.story!;

        const result = await saveParticipationTea(
          ana.id,
          teaInput({
            images: [
              { id: theirs.images[0].id, kind: "existing" },
              { kind: "new", publicId: "advientea-local/2025/teaDay/mine" },
              { id: "no-such-image", kind: "existing" },
            ],
            story: fullStory,
          }),
          REFUSE_PLAYED,
          beforeTheEdition,
        );

        const mine = (await teaWithStoryOf(ana.id))!.story!;
        expect(mine.images.map((image) => [image.publicId, image.order])).toEqual([
          ["advientea-local/2025/teaDay/mine", 0],
        ]);
        expect(result.removedPublicIds).toEqual([]);
        expect((await teaWithStoryOf(manager.id))!.story!.images).toEqual(theirs.images);
      });

      it("leaves the participation on its day", async () => {
        const ana = await participationOn(3);

        await saveParticipationTea(ana.id, teaInput(), REFUSE_PLAYED, beforeTheEdition);

        const after = await prisma.participation.findUniqueOrThrow({ where: { id: ana.id } });
        expect(after).toEqual({ ...ana, updatedAt: after.updatedAt });
      });
    });

    describe("updating the tea", () => {
      it("updates the content of the existing tea, keeps it on the participation and says it did not create it", async () => {
        const manager = await participationOn(1);
        const before = (await teaWithStoryOf(manager.id))!;
        const teaCount = await prisma.tea.count();

        const result = await saveParticipationTea(manager.id, teaInput(), REFUSE_PLAYED, beforeTheEdition);

        expect(result.created).toBe(false);
        expect(result.teaId).toBe(before.id);
        expect(await prisma.tea.count()).toBe(teaCount);
        expect(await teaWithStoryOf(manager.id)).toMatchObject({
          addMilk: true,
          canReinfuse: true,
          description: "Rooibos, canela y vainilla",
          hasTheine: true,
          id: before.id,
          infusionTime: 4,
          moreIndications: "Sin azúcar",
          name: "Té de la casa",
          participationId: manager.id,
          reinfuseNumber: 2,
          storeName: "La tetera azul",
          teaType: TeaType.GREEN,
          temperature: 85,
          url: "https://www.example.com/te-de-la-casa",
        });
      });

      it("changes the type and replaces the ingredients and the allergens of the existing tea", async () => {
        const manager = await participationOn(1);
        const before = (await teaWithStoryOf(manager.id))!;
        const apple = await ingredientNamed("Manzana");
        const lemon = await ingredientNamed("Limón");
        expect(before.teaType).toBe(TeaType.ROOIBOS);
        expect(idsOf(before.ingredients)).toEqual([apple.id, lemon.id].toSorted());
        await prisma.tea.update({ data: { allergens: [Allergen.GLUTEN] }, where: { id: before.id } });

        await saveParticipationTea(manager.id, teaInput(), REFUSE_PLAYED, beforeTheEdition);

        const after = (await teaWithStoryOf(manager.id))!;
        expect(after.teaType).toBe(TeaType.GREEN);
        expect(idsOf(after.ingredients)).toEqual([mintId, gingerId].toSorted());
        expect(after.allergens.toSorted()).toEqual([Allergen.MILK, Allergen.SOY]);
        expect(after.noAllergens).toBe(false);
        // The ingredients it dropped stay in the catalogue.
        expect(await prisma.teaIngredient.count({ where: { id: { in: [apple.id, lemon.id] } } })).toBe(2);
      });

      it("keeps an ingredient that stays, drops the ones that go and empties the allergens", async () => {
        const manager = await participationOn(1);
        const apple = await ingredientNamed("Manzana");
        const tea = (await teaWithStoryOf(manager.id))!;
        await prisma.tea.update({ data: { allergens: [Allergen.GLUTEN, Allergen.MILK] }, where: { id: tea.id } });

        await saveParticipationTea(
          manager.id,
          teaInput({ content: { ...bareContent, ingredientIds: [apple.id, mintId] } }),
          REFUSE_PLAYED,
          beforeTheEdition,
        );

        const after = (await teaWithStoryOf(manager.id))!;
        expect(after.teaType).toBe(TeaType.HERBAL);
        expect(idsOf(after.ingredients)).toEqual([apple.id, mintId].toSorted());
        expect(after.allergens).toEqual([]);
        expect(after.noAllergens).toBe(true);
      });

      it("writes «Sin alérgenos» on every save, switching it with the allergens both ways", async () => {
        const ana = await participationOn(3);

        await saveParticipationTea(ana.id, teaInput({ content: bareContent }), REFUSE_PLAYED, beforeTheEdition);
        expect(await teaWithStoryOf(ana.id)).toMatchObject({ allergens: [], noAllergens: true });

        await saveParticipationTea(ana.id, teaInput({ content: fullContent }), REFUSE_PLAYED, beforeTheEdition);
        const listed = (await teaWithStoryOf(ana.id))!;
        expect(listed.noAllergens).toBe(false);
        expect(listed.allergens.toSorted()).toEqual([Allergen.MILK, Allergen.SOY]);

        await saveParticipationTea(ana.id, teaInput({ content: bareContent }), REFUSE_PLAYED, beforeTheEdition);
        expect(await teaWithStoryOf(ana.id)).toMatchObject({ allergens: [], noAllergens: true });
      });

      it("writes the column over a tea that never declared its allergens", async () => {
        const ana = await participationOn(3);
        const tea = await addTea(bareTea, [], ana.id);
        expect((await prisma.tea.findUniqueOrThrow({ where: { id: tea.id } })).noAllergens).toBeNull();

        await saveParticipationTea(ana.id, teaInput({ content: bareContent }), REFUSE_PLAYED, beforeTheEdition);

        expect((await prisma.tea.findUniqueOrThrow({ where: { id: tea.id } })).noAllergens).toBe(true);
      });

      it("replaces the ingredients of a tea that had none", async () => {
        const ana = await participationOn(3);
        await addTea(bareTea, [], ana.id);

        await saveParticipationTea(ana.id, teaInput(), REFUSE_PLAYED, beforeTheEdition);

        const after = (await teaWithStoryOf(ana.id))!;
        expect(after.teaType).toBe(TeaType.GREEN);
        expect(idsOf(after.ingredients)).toEqual([mintId, gingerId].toSorted());
      });

      it("replaces the description of the tea, and clears it to null when the new one is empty", async () => {
        const ana = await participationOn(3);
        await saveParticipationTea(ana.id, teaInput(), REFUSE_PLAYED, beforeTheEdition);
        expect((await teaWithStoryOf(ana.id))?.description).toBe("Rooibos, canela y vainilla");

        await saveParticipationTea(
          ana.id,
          teaInput({ content: { ...fullContent, description: "Solo rooibos" } }),
          REFUSE_PLAYED,
          beforeTheEdition,
        );
        expect((await teaWithStoryOf(ana.id))?.description).toBe("Solo rooibos");

        const result = await saveParticipationTea(
          ana.id,
          teaInput({ content: { ...fullContent, description: "" } }),
          REFUSE_PLAYED,
          beforeTheEdition,
        );

        expect(result.created).toBe(false);
        expect((await teaWithStoryOf(ana.id))?.description).toBeNull();
      });

      it("writes a description on a tea that had none", async () => {
        const manager = await participationOn(1);
        expect((await teaWithStoryOf(manager.id))?.description).toBeNull();

        await saveParticipationTea(manager.id, teaInput(), REFUSE_PLAYED, beforeTheEdition);

        expect((await teaWithStoryOf(manager.id))?.description).toBe("Rooibos, canela y vainilla");
      });

      it("writes the type of a tea that kept the default BLEND", async () => {
        const ana = await participationOn(3);
        await saveParticipationTea(ana.id, teaInput({ content: bareContent }), REFUSE_PLAYED, beforeTheEdition);
        await prisma.tea.update({ data: { teaType: TeaType.BLEND }, where: { participationId: ana.id } });

        const result = await saveParticipationTea(
          ana.id,
          teaInput({ content: { ...bareContent, teaType: TeaType.MATCHA } }),
          REFUSE_PLAYED,
          beforeTheEdition,
        );

        expect(result.created).toBe(false);
        expect((await teaWithStoryOf(ana.id))?.teaType).toBe(TeaType.MATCHA);
      });

      it("clears the optional fields that are left out or blank", async () => {
        const manager = await participationOn(1);
        const blanks = { ...bareContent, description: "", moreIndications: "  ", storeName: undefined, url: "" };

        await saveParticipationTea(manager.id, teaInput({ content: blanks }), REFUSE_PLAYED, beforeTheEdition);

        expect(await teaWithStoryOf(manager.id)).toMatchObject({
          description: null,
          moreIndications: null,
          reinfuseNumber: null,
          storeName: null,
          url: null,
        });
      });

      it("sets the fields of the existing story to the ones given, blank ones as null", async () => {
        const manager = await participationOn(1);
        const before = (await teaWithStoryOf(manager.id))!.story!;
        const story = { onlyMusic: true, storyPart1: "Otra historia", storyPart2: "   ", storyPart3: undefined };

        await saveParticipationTea(manager.id, teaInput({ story }), REFUSE_PLAYED, beforeTheEdition);

        expect((await teaWithStoryOf(manager.id))!.story).toMatchObject({
          id: before.id,
          onlyMusic: true,
          storyPart1: "Otra historia",
          storyPart2: null,
          storyPart3: null,
          youtubeURL: null,
        });
      });

      it("never deletes the story, even when everything in it is emptied, and deletes its images", async () => {
        const manager = await participationOn(1);
        const before = (await teaWithStoryOf(manager.id))!.story!;
        const storyCount = await prisma.storyTea.count();

        const result = await saveParticipationTea(
          manager.id,
          teaInput({ images: [], story: noStory }),
          REFUSE_PLAYED,
          beforeTheEdition,
        );

        const after = (await teaWithStoryOf(manager.id))!.story;
        expect(after).toMatchObject({
          id: before.id,
          images: [],
          storyPart1: null,
          storyPart2: null,
          storyPart3: null,
          youtubeURL: null,
        });
        expect(await prisma.storyTea.count()).toBe(storyCount);
        expect(result.removedPublicIds.toSorted()).toEqual(before.images.map((image) => image.publicId).toSorted());
      });

      it("makes the images match the slots in their order and returns the public ids of the ones it deleted", async () => {
        const manager = await participationOn(1);
        const [first, second, third] = (await teaWithStoryOf(manager.id))!.story!.images;

        const result = await saveParticipationTea(
          manager.id,
          teaInput({
            images: [
              { id: third.id, kind: "existing" },
              { kind: "new", publicId: "advientea-local/2025/teaDay/new" },
              { id: first.id, kind: "existing" },
            ],
            story: fullStory,
          }),
          REFUSE_PLAYED,
          beforeTheEdition,
        );

        const images = (await teaWithStoryOf(manager.id))!.story!.images;
        expect(images.map((image) => [image.publicId, image.order])).toEqual([
          [third.publicId, 0],
          ["advientea-local/2025/teaDay/new", 1],
          [first.publicId, 2],
        ]);
        expect(images[0].id).toBe(third.id);
        expect(images[2].id).toBe(first.id);
        expect(result).toMatchObject({ created: false, removedPublicIds: [second.publicId] });
      });

      it("ignores existing ids that are not images of this story and never touches the story they belong to", async () => {
        const manager = await participationOn(1);
        const guest = await participationOn(2);
        const mine = (await teaWithStoryOf(manager.id))!.story!;
        const theirs = (await teaWithStoryOf(guest.id))!.story!;

        const result = await saveParticipationTea(
          manager.id,
          teaInput({
            images: [
              { id: theirs.images[0].id, kind: "existing" },
              { id: mine.images[1].id, kind: "existing" },
              { id: "no-such-image", kind: "existing" },
            ],
            story: fullStory,
          }),
          REFUSE_PLAYED,
          beforeTheEdition,
        );

        const after = (await teaWithStoryOf(manager.id))!.story!.images;
        expect(after.map((image) => [image.id, image.order])).toEqual([[mine.images[1].id, 0]]);
        expect(result.removedPublicIds.toSorted()).toEqual(
          [mine.images[0].publicId, mine.images[2].publicId].toSorted(),
        );
        expect((await teaWithStoryOf(guest.id))!.story!.images).toEqual(theirs.images);
      });

      it("creates the story of an existing tea that had none when there is something to tell", async () => {
        const ana = await participationOn(3);
        const tea = await addTea(bareTea, [], ana.id);

        const result = await saveParticipationTea(
          ana.id,
          teaInput({ images: [{ kind: "new", publicId: "advientea-local/2025/teaDay/one" }], story: fullStory }),
          REFUSE_PLAYED,
          beforeTheEdition,
        );

        expect(result).toEqual({ created: false, removedPublicIds: [], teaId: tea.id });
        const story = (await teaWithStoryOf(ana.id))!.story;
        expect(story).toMatchObject({
          storyPart1: "Érase una vez",
          storyPart2: "un té",
          storyPart3: "que nadie adivinó",
          youtubeURL: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
        });
        expect(story?.images.map((image) => [image.publicId, image.order])).toEqual([
          ["advientea-local/2025/teaDay/one", 0],
        ]);
      });

      it("creates no story for an existing tea that had none when there is nothing to tell", async () => {
        const ana = await participationOn(3);
        await addTea(bareTea, [], ana.id);

        await saveParticipationTea(ana.id, teaInput({ story: noStory }), REFUSE_PLAYED, beforeTheEdition);

        expect((await teaWithStoryOf(ana.id))!.story).toBeNull();
      });

      it("creates no story for an existing tea that had none when its only slots are existing images", async () => {
        const ana = await participationOn(3);
        await addTea(bareTea, [], ana.id);
        const manager = await participationOn(1);
        const theirs = (await teaWithStoryOf(manager.id))!.story!;

        const result = await saveParticipationTea(
          ana.id,
          teaInput({
            images: [
              { id: theirs.images[0].id, kind: "existing" },
              { id: "no-such-image", kind: "existing" },
            ],
            story: noStory,
          }),
          REFUSE_PLAYED,
          beforeTheEdition,
        );

        expect((await teaWithStoryOf(ana.id))!.story).toBeNull();
        expect(result.removedPublicIds).toEqual([]);
        expect((await teaWithStoryOf(manager.id))!.story!.images).toEqual(theirs.images);
      });

      it("leaves the participation on its day and the tea on the participation", async () => {
        const manager = await participationOn(1);
        const teaBefore = (await teaWithStoryOf(manager.id))!;

        await saveParticipationTea(manager.id, teaInput(), REFUSE_PLAYED, beforeTheEdition);

        const after = await prisma.participation.findUniqueOrThrow({ where: { id: manager.id } });
        expect(after).toEqual({ ...manager, updatedAt: after.updatedAt });
        expect((await teaWithStoryOf(manager.id))!.id).toBe(teaBefore.id);
      });

      it("leaves the other teas as they were", async () => {
        const manager = await participationOn(1);
        const guest = await participationOn(2);
        const guestTea = await teaWithStoryOf(guest.id);

        await saveParticipationTea(manager.id, teaInput(), REFUSE_PLAYED, beforeTheEdition);

        expect(await teaWithStoryOf(guest.id)).toEqual(guestTea);
      });
    });

    describe("refusals", () => {
      it("refuses an unknown participation and writes nothing", async () => {
        const before = await everything();

        await expectConflict(
          saveParticipationTea("no-such-participation", teaInput(), ALLOW_PLAYED, beforeTheEdition),
          NO_LONGER_ENROLLED,
        );
        expect(await everything()).toEqual(before);
      });

      it("refuses a participation of an archived edition when asked to, whatever is said about played days", async () => {
        const ana = await participationOn(3);
        const manager = await participationOn(1);
        const enrolled = await enrolGuest(2025, "Prima Lejana");
        await setEditionStatus(EditionStatus.ARCHIVED);
        const before = await everything();

        for (const options of [ALLOW_PLAYED, REFUSE_PLAYED]) {
          await expectConflict(
            saveParticipationTea(ana.id, teaInput(), options, beforeTheEdition),
            editionArchived(2025),
          );
          await expectConflict(
            saveParticipationTea(manager.id, teaInput({ story: fullStory }), options, beforeTheEdition),
            editionArchived(2025),
          );
          await expectConflict(
            saveParticipationTea(enrolled.id, teaInput(), options, beforeTheEdition),
            editionArchived(2025),
          );
        }
        expect(await everything()).toEqual(before);
      });

      it("names the year of the archived edition", async () => {
        const admin = await userNamed("CarlosC");
        const old = await participationIn(2024, EditionStatus.ARCHIVED, admin.id);

        await expectConflict(
          saveParticipationTea(old.id, teaInput(), ALLOW_PLAYED, beforeTheEdition),
          editionArchived(2024),
        );
        expect(await prisma.tea.count({ where: { participationId: old.id } })).toBe(0);
      });

      it("saves a participation of an archived edition when not asked to refuse it, creating and updating", async () => {
        const ana = await participationOn(3);
        const manager = await participationOn(1);
        await setEditionStatus(EditionStatus.ARCHIVED);

        const created = await saveParticipationTea(ana.id, teaInput(), ALLOW_ALL, duringTheEdition);
        const updated = await saveParticipationTea(manager.id, teaInput(), ALLOW_ALL, duringTheEdition);

        expect(created.created).toBe(true);
        expect(updated.created).toBe(false);
        expect((await teaWithStoryOf(ana.id))?.name).toBe("Té de la casa");
        expect((await teaWithStoryOf(manager.id))?.name).toBe("Té de la casa");
      });

      it("creates the missing tea of a day that has opened, even when asked to refuse played days", async () => {
        const ana = await participationOn(3);
        await addGuess(3);

        const result = await saveParticipationTea(ana.id, teaInput(), REFUSE_PLAYED, duringTheEdition);

        expect(result.created).toBe(true);
        expect((await teaWithStoryOf(ana.id))?.id).toBe(result.teaId);
      });

      it("refuses a day whose part 1 is out when asked to, changing nothing of the tea, its story or its images", async () => {
        const manager = await participationOn(1);
        const before = await everything();

        await expectConflict(
          saveParticipationTea(
            manager.id,
            teaInput({ images: [{ kind: "new", publicId: "advientea-local/2025/teaDay/late" }], story: fullStory }),
            REFUSE_PLAYED,
            duringTheEdition,
          ),
          DAY_PLAYED,
        );
        expect(await everything()).toEqual(before);
      });

      it.each(["2025-12-01T00:30:00+01:00", "2025-12-01T06:59:00+01:00"])(
        "updates the existing tea of the day at %s, after midnight but before part 1 is out, when asked to refuse played days",
        async (at) => {
          const manager = await participationOn(1);
          const before = (await teaWithStoryOf(manager.id))!;

          const result = await saveParticipationTea(manager.id, teaInput(), REFUSE_PLAYED, new Date(at));

          expect(result).toMatchObject({ created: false, teaId: before.id });
          expect((await teaWithStoryOf(manager.id))?.name).toBe("Té de la casa");
        },
      );

      it("refuses to update the tea of the day from 07:00 when asked to, changing nothing", async () => {
        const manager = await participationOn(1);
        const before = await everything();

        await expectConflict(
          saveParticipationTea(manager.id, teaInput(), REFUSE_PLAYED, new Date("2025-12-01T07:00:00+01:00")),
          DAY_PLAYED,
        );
        expect(await everything()).toEqual(before);
      });

      it("updates the tea of a day with guesses before its part 1 is out: guesses lock nothing", async () => {
        const manager = await participationOn(1);
        await addGuess(1);

        const early = await saveParticipationTea(manager.id, teaInput(), REFUSE_PLAYED, beforeTheEdition);
        const onTheDay = await saveParticipationTea(
          manager.id,
          teaInput({ content: { ...fullContent, name: "Té de madrugada" } }),
          REFUSE_PLAYED,
          new Date("2025-12-01T06:59:00+01:00"),
        );

        expect(early.created).toBe(false);
        expect(onTheDay.created).toBe(false);
        expect((await teaWithStoryOf(manager.id))?.name).toBe("Té de madrugada");
      });

      it("refuses the tea of a day with guesses from 07:00 when asked to", async () => {
        const manager = await participationOn(1);
        await addGuess(1);
        const before = await everything();

        await expectConflict(
          saveParticipationTea(manager.id, teaInput(), REFUSE_PLAYED, new Date("2025-12-01T07:00:00+01:00")),
          DAY_PLAYED,
        );
        expect(await everything()).toEqual(before);
      });

      it("does not refuse a day because of a guess on the same day number of another edition", async () => {
        await upsertEdition(2030, EditionStatus.PREPARING);
        await addGuess(3, 2030);
        const ana = await participationOn(3);

        const result = await saveParticipationTea(ana.id, teaInput(), REFUSE_PLAYED, beforeTheEdition);

        expect(result.created).toBe(true);
      });

      it("reports the archived edition before the played day", async () => {
        const manager = await participationOn(1);
        await addGuess(1);
        await setEditionStatus(EditionStatus.ARCHIVED);

        await expectConflict(
          saveParticipationTea(manager.id, teaInput(), REFUSE_PLAYED, duringTheEdition),
          editionArchived(2025),
        );
      });

      it("lets a played day through when not asked to refuse it", async () => {
        const manager = await participationOn(1);
        const ana = await participationOn(3);
        await addGuess(3);

        const updated = await saveParticipationTea(manager.id, teaInput(), ALLOW_PLAYED, duringTheEdition);
        const created = await saveParticipationTea(ana.id, teaInput(), ALLOW_PLAYED, duringTheEdition);

        expect(updated.created).toBe(false);
        expect((await teaWithStoryOf(manager.id))?.name).toBe("Té de la casa");
        expect(created.created).toBe(true);
        expect((await teaWithStoryOf(ana.id))?.name).toBe("Té de la casa");
      });

      it.each(["P2025", "P2003"])(
        "reports a participation deleted mid-flight (%s) as no longer there",
        async (code) => {
          const manager = await participationOn(1);
          const before = await everything();
          const transaction = failNextTransaction(code);

          await expectConflict(
            saveParticipationTea(manager.id, teaInput(), ALLOW_PLAYED, beforeTheEdition),
            NO_LONGER_ENROLLED,
          );
          // Without this the call could have answered before ever writing, and the clash would not be exercised.
          expect(transaction).toHaveBeenCalled();
          expect(await everything()).toEqual(before);
        },
      );
    });

    // Day 1 of 2025 is Deinos's «Ruta del desierto», a rooibos with apple and lemon; `day1Tea` keeps its type and
    // ingredients unless told otherwise, and a rename to «Té de la casa» leaves «casa» as the only word that counts.
    // Madrid is UTC+1 in December. A tea section weighs its full points until 12:59, 140/200 from 13:00, 80/200 from 18:00 and nothing
    // from 20:00; time points = floor(Σ points × weight / 600). Only Date is faked, at 21:00, so a rescore that read
    // the clock would give no time points.
    describe("rescoring the day", () => {
      type Sections = Pick<
        TeaGuess,
        "ingredientsPoints" | "personPoints" | "points" | "teaNamePoints" | "teaTypePoints" | "timePoints"
      >;

      // Odd section points no scorer would give for these guesses: a row left alone keeps them.
      const ODD: Sections = {
        ingredientsPoints: 7,
        personPoints: 11,
        points: 7 + 11 + 13 + 17 + 19,
        teaNamePoints: 13,
        teaTypePoints: 17,
        timePoints: 19,
      };

      beforeEach(() => {
        vi.stubEnv("ADVIENTEA_FAKE_NOW", "");
        vi.useFakeTimers({ now: new Date("2025-12-10T21:00:00+01:00"), toFake: ["Date"] });
      });
      afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllEnvs();
      });

      /** Day 1's tea as `fullContent` describes it, with its own type and ingredients unless overridden. */
      async function day1Tea(overrides: Partial<ParticipationTeaInput["content"]> = {}) {
        const apple = await ingredientNamed("Manzana");
        const lemon = await ingredientNamed("Limón");
        return teaInput({
          content: { ...fullContent, ingredientIds: [apple.id, lemon.id], teaType: TeaType.ROOIBOS, ...overrides },
        });
      }

      async function storeGuess({
        at,
        dayNumber,
        ingredientIds = [],
        participationId = null,
        teaName = null,
        teaType = null,
        username,
      }: {
        at: string;
        dayNumber: number;
        ingredientIds?: Array<string>;
        participationId?: null | string;
        teaName?: null | string;
        teaType?: null | TeaType;
        username: string;
      }) {
        const day = await prisma.day.findFirstOrThrow({ where: { dayNumber, year: 2025 } });
        const user = await userNamed(username);
        const answeredAt = new Date(at);
        return prisma.teaGuess.create({
          data: {
            createdAt: answeredAt,
            dayId: day.id,
            guessedIngredients: { connect: ingredientIds.map((id) => ({ id })) },
            guessedParticipationId: participationId,
            guessedTeaName: teaName,
            guessedTeaType: teaType,
            ingredientsAnsweredAt: ingredientIds.length > 0 ? answeredAt : null,
            teaNameAnsweredAt: teaName === null ? null : answeredAt,
            teaTypeAnsweredAt: teaType === null ? null : answeredAt,
            userId: user.id,
            ...ODD,
          },
        });
      }

      /** Ñita's two tries on day 1 and Sony's author-only one, all with odd points. */
      async function storeDay1Guesses() {
        const manager = await participationOn(1);
        const apple = await ingredientNamed("Manzana");
        const lemon = await ingredientNamed("Limón");
        const sony = await prisma.participation.findFirstOrThrow({ where: { day: { dayNumber: 4, year: 2025 } } });
        const oldTry = await storeGuess({
          at: "2025-12-01T08:00:00+01:00",
          dayNumber: 1,
          ingredientIds: [apple.id, lemon.id],
          participationId: manager.id,
          teaName: "Ruta del desierto",
          teaType: TeaType.ROOIBOS,
          username: "Ñita",
        });
        const latestTry = await storeGuess({
          at: "2025-12-01T19:00:00+01:00",
          dayNumber: 1,
          participationId: sony.id,
          teaName: "Casa",
          username: "Ñita",
        });
        // Black at 14:00 and apple at 19:00 on the latest try, whose name was answered at 08:00.
        await prisma.teaGuess.update({
          data: {
            guessedIngredients: { connect: [{ id: apple.id }] },
            guessedTeaType: TeaType.BLACK,
            ingredientsAnsweredAt: new Date("2025-12-01T19:00:00+01:00"),
            teaNameAnsweredAt: new Date("2025-12-01T08:00:00+01:00"),
            teaTypeAnsweredAt: new Date("2025-12-01T14:00:00+01:00"),
          },
          where: { id: latestTry.id },
        });
        const authorOnly = await storeGuess({
          at: "2025-12-01T09:00:00+01:00",
          dayNumber: 1,
          participationId: manager.id,
          username: "Sony",
        });
        return { authorOnly, latestTry, oldTry };
      }

      async function rowOf(id: string) {
        return prisma.teaGuess.findUniqueOrThrow({ include: { guessedIngredients: true }, where: { id } });
      }

      function sectionsOf(row: TeaGuess): Sections {
        const { ingredientsPoints, personPoints, points, teaNamePoints, teaTypePoints, timePoints } = row;
        return { ingredientsPoints, personPoints, points, teaNamePoints, teaTypePoints, timePoints };
      }

      function answerTimesOf(row: TeaGuess) {
        const { createdAt, ingredientsAnsweredAt, teaNameAnsweredAt, teaTypeAnsweredAt } = row;
        return { createdAt, ingredientsAnsweredAt, teaNameAnsweredAt, teaTypeAnsweredAt };
      }

      it("rescores the latest guesses of a played day against the corrected tea, keeping their answer times", async () => {
        const manager = await participationOn(1);
        const { authorOnly, latestTry, oldTry } = await storeDay1Guesses();
        const before = {
          authorOnly: await rowOf(authorOnly.id),
          latestTry: await rowOf(latestTry.id),
          oldTry: await rowOf(oldTry.id),
        };

        await saveParticipationTea(manager.id, await day1Tea(), ALLOW_PLAYED, duringTheEdition);

        const latestAfter = await rowOf(latestTry.id);
        const authorOnlyAfter = await rowOf(authorOnly.id);
        // «Casa» is the name, 250; black is not rooibos, 0; {apple} against {apple, lemon} is 1 of 2, 125; Sony is not
        // the author, 0; time floor((250 × 200 + 0 × 140 + 125 × 80) / 600) = 100.
        expect(sectionsOf(latestAfter)).toEqual({
          ingredientsPoints: 125,
          personPoints: 0,
          points: 475,
          teaNamePoints: 250,
          teaTypePoints: 0,
          timePoints: 100,
        });
        expect(sectionsOf(authorOnlyAfter)).toEqual({
          ingredientsPoints: 0,
          personPoints: 200,
          points: 200,
          teaNamePoints: 0,
          teaTypePoints: 0,
          timePoints: 0,
        });
        expect(answerTimesOf(latestAfter)).toEqual(answerTimesOf(before.latestTry));
        expect(answerTimesOf(authorOnlyAfter)).toEqual(answerTimesOf(before.authorOnly));
        // Ñita's earlier try is not the one the rankings count.
        expect(await rowOf(oldTry.id)).toEqual(before.oldTry);
      });

      it("rescores the latest guesses when a calendar manager corrects the type of a played tea", async () => {
        const manager = await participationOn(1);
        const { authorOnly, latestTry, oldTry } = await storeDay1Guesses();
        const before = { latestTry: await rowOf(latestTry.id), oldTry: await rowOf(oldTry.id) };

        await saveParticipationTea(
          manager.id,
          await day1Tea({ name: "Ruta del desierto", teaType: TeaType.BLACK }),
          ALLOW_PLAYED,
          duringTheEdition,
        );

        const latestAfter = await rowOf(latestTry.id);
        // «Casa» is not the name, 0; black is now right, 100; {apple} against {apple, lemon}, 125; Sony is not the
        // author, 0; time floor((0 × 200 + 100 × 140 + 125 × 80) / 600) = 40.
        expect(sectionsOf(latestAfter)).toEqual({
          ingredientsPoints: 125,
          personPoints: 0,
          points: 265,
          teaNamePoints: 0,
          teaTypePoints: 100,
          timePoints: 40,
        });
        expect(sectionsOf(await rowOf(authorOnly.id))).toEqual({
          ingredientsPoints: 0,
          personPoints: 200,
          points: 200,
          teaNamePoints: 0,
          teaTypePoints: 0,
          timePoints: 0,
        });
        expect(answerTimesOf(latestAfter)).toEqual(answerTimesOf(before.latestTry));
        expect(await rowOf(oldTry.id)).toEqual(before.oldTry);
      });

      it("rescores the latest guesses when a calendar manager corrects the ingredients of a played tea", async () => {
        const manager = await participationOn(1);
        const apple = await ingredientNamed("Manzana");
        const { latestTry, oldTry } = await storeDay1Guesses();
        const before = { latestTry: await rowOf(latestTry.id), oldTry: await rowOf(oldTry.id) };

        await saveParticipationTea(
          manager.id,
          await day1Tea({ ingredientIds: [apple.id], name: "Ruta del desierto" }),
          ALLOW_PLAYED,
          duringTheEdition,
        );

        const latestAfter = await rowOf(latestTry.id);
        // «Casa» is not the name, 0; black is not rooibos, 0; {apple} against {apple} is all of it, 250; Sony is not
        // the author, 0; time floor(250 × 80 / 600) = 33.
        expect(sectionsOf(latestAfter)).toEqual({
          ingredientsPoints: 250,
          personPoints: 0,
          points: 283,
          teaNamePoints: 0,
          teaTypePoints: 0,
          timePoints: 33,
        });
        expect(answerTimesOf(latestAfter)).toEqual(answerTimesOf(before.latestTry));
        expect(await rowOf(oldTry.id)).toEqual(before.oldTry);
      });

      it("rescores the latest guesses when an admin corrects both the type and the ingredients of a played tea", async () => {
        const manager = await participationOn(1);
        const lemon = await ingredientNamed("Limón");
        const { latestTry } = await storeDay1Guesses();

        // An admin's save of a played day, in an edition that is still active.
        await saveParticipationTea(
          manager.id,
          await day1Tea({ ingredientIds: [lemon.id, mintId], name: "Ruta del desierto", teaType: TeaType.BLACK }),
          ALLOW_ALL,
          duringTheEdition,
        );

        // Black is right, 100; {apple} against {lemon, mint} shares nothing, 0; time floor(100 × 140 / 600) = 23.
        expect(sectionsOf(await rowOf(latestTry.id))).toEqual({
          ingredientsPoints: 0,
          personPoints: 0,
          points: 123,
          teaNamePoints: 0,
          teaTypePoints: 100,
          timePoints: 23,
        });
      });

      it("rescores the guesses of a played day when the missing tea is created", async () => {
        const ana = await participationOn(3);
        const guess = await storeGuess({
          at: "2025-12-03T08:00:00+01:00",
          dayNumber: 3,
          participationId: ana.id,
          teaName: "Casa",
          username: "Sony",
        });

        const result = await saveParticipationTea(ana.id, teaInput(), REFUSE_PLAYED, duringTheEdition);

        expect(result.created).toBe(true);
        // «Casa» is the name, 250; the right author, 200; time floor(250 × 200 / 600) = 83.
        expect(sectionsOf(await rowOf(guess.id))).toEqual({
          ingredientsPoints: 0,
          personPoints: 200,
          points: 533,
          teaNamePoints: 250,
          teaTypePoints: 0,
          timePoints: 83,
        });
      });

      it("changes no guess when the saved tea's day has none", async () => {
        const manager = await participationOn(1);
        const ana = await participationOn(3);
        const guest = await participationOn(2);
        // Stale points on another day: a save of day 1 or day 3 must not reach them.
        await storeGuess({
          at: "2025-12-02T08:00:00+01:00",
          dayNumber: 2,
          participationId: guest.id,
          teaName: "Pakistaní",
          username: "Ñita",
        });
        const before = await prisma.teaGuess.findMany({ orderBy: { id: "asc" } });

        await saveParticipationTea(manager.id, teaInput(), ALLOW_PLAYED, duringTheEdition);
        await saveParticipationTea(ana.id, teaInput(), ALLOW_PLAYED, duringTheEdition);

        expect((await teaWithStoryOf(manager.id))?.name).toBe("Té de la casa");
        expect((await teaWithStoryOf(ana.id))?.name).toBe("Té de la casa");
        expect(await prisma.teaGuess.findMany({ orderBy: { id: "asc" } })).toEqual(before);
      });

      it("does not rescore a day of an archived edition, even when the save goes through", async () => {
        const manager = await participationOn(1);
        await storeDay1Guesses();
        await setEditionStatus(EditionStatus.ARCHIVED);
        const before = await prisma.teaGuess.findMany({ orderBy: { id: "asc" } });

        await saveParticipationTea(manager.id, teaInput(), ALLOW_ALL, duringTheEdition);

        expect((await teaWithStoryOf(manager.id))?.name).toBe("Té de la casa");
        expect(await prisma.teaGuess.findMany({ orderBy: { id: "asc" } })).toEqual(before);
      });

      it("changes no points when the save is refused", async () => {
        const manager = await participationOn(1);
        await storeDay1Guesses();
        const before = await everything();

        // A USER on their played day.
        await expectConflict(saveParticipationTea(manager.id, teaInput(), REFUSE_PLAYED, duringTheEdition), DAY_PLAYED);
        expect(await everything()).toEqual(before);

        // A calendar manager on an archived edition.
        await setEditionStatus(EditionStatus.ARCHIVED);
        const archived = await everything();
        await expectConflict(
          saveParticipationTea(manager.id, teaInput(), ALLOW_PLAYED, duringTheEdition),
          editionArchived(2025),
        );
        expect(await everything()).toEqual(archived);
      });
    });

    describe("races", () => {
      it("settles two first saves of the same participation with exactly one tea", async () => {
        for (let round = 0; round < ROUNDS; round++) {
          const racer = await enrolGuest(2025, `Carrera ${round}`);

          const results = await Promise.all([
            saveParticipationTea(
              racer.id,
              teaInput({ content: { ...fullContent, name: "Primero" } }),
              REFUSE_PLAYED,
              beforeTheEdition,
            ),
            saveParticipationTea(
              racer.id,
              teaInput({ content: { ...fullContent, name: "Segundo" } }),
              REFUSE_PLAYED,
              beforeTheEdition,
            ),
          ]);

          expect(results.map((result) => result.created).toSorted()).toEqual([false, true]);
          expect(results[0].teaId).toBe(results[1].teaId);
          const teas = await prisma.tea.findMany({ where: { participationId: racer.id } });
          expect(teas).toHaveLength(1);
          expect(teas[0].id).toBe(results[0].teaId);
          // The second one to get in updated the tea the first one created.
          const second = results.find((result) => !result.created) === results[0] ? "Primero" : "Segundo";
          expect(teas[0].name).toBe(second);
        }
      });

      it("settles a first save that races the unenrolment of the same person: never a tea without its participation", async () => {
        for (let round = 0; round < ROUNDS; round++) {
          const racer = await enrolGuest(2025, `Carrera ${round}`);

          const [saved, unenrolled] = await Promise.allSettled([
            saveParticipationTea(racer.id, teaInput(), REFUSE_PLAYED, beforeTheEdition),
            unenrolParticipant(racer.id, { deleteTea: false }, beforeTheEdition),
          ]);

          // One of the two gives way, as a conflict.
          expect([saved.status, unenrolled.status].toSorted()).toEqual(["fulfilled", "rejected"]);
          const participation = await prisma.participation.findUnique({ where: { id: racer.id } });
          const teas = await prisma.tea.findMany({ where: { participationId: racer.id } });
          if (saved.status === "rejected") {
            expect(saved.reason).toBeInstanceOf(ConflictError);
            expect((saved.reason as ConflictError).message).toBe(NO_LONGER_ENROLLED);
            expect(participation).toBeNull();
            expect(teas).toHaveLength(0);
          } else {
            expect(unenrolled.status === "rejected" && unenrolled.reason).toBeInstanceOf(ConflictError);
            expect(participation).not.toBeNull();
            expect(teas.map((tea) => tea.id)).toEqual([saved.value.teaId]);
          }
        }
      });

      it("settles a save that replaces the images racing the unenrolment that deletes the tea", async () => {
        for (let round = 0; round < ROUNDS; round++) {
          const racer = await enrolGuest(2025, `Carrera ${round}`);
          const tea = await addTea(bareTea, [], racer.id);
          const story = await addStoryTea({ storyPart1: "Érase una vez" }, tea.id);
          const originals = [
            `advientea-local/2025/teaDay/kept-${round}`,
            `advientea-local/2025/teaDay/dropped-${round}`,
          ];
          await replaceStoryImages(
            story.id,
            originals.map((publicId) => ({ kind: "new" as const, publicId })),
          );
          const kept = await prisma.storyImage.findFirstOrThrow({ where: { publicId: originals[0] } });
          const added = `advientea-local/2025/teaDay/added-${round}`;

          const [saved, unenrolled] = await Promise.allSettled([
            saveParticipationTea(
              racer.id,
              teaInput({
                images: [
                  { id: kept.id, kind: "existing" },
                  { kind: "new", publicId: added },
                ],
                story: fullStory,
              }),
              REFUSE_PLAYED,
              beforeTheEdition,
            ),
            unenrolParticipant(racer.id, { deleteTea: true }, beforeTheEdition),
          ]);

          // The unenrolment always goes through: after the save it deletes what the save left, before it the save finds nobody.
          if (unenrolled.status !== "fulfilled") {
            throw new Error(`the unenrolment failed: ${String(unenrolled.reason)}`);
          }
          expect(await prisma.participation.findUnique({ where: { id: racer.id } })).toBeNull();
          expect(await prisma.tea.findUnique({ where: { id: tea.id } })).toBeNull();
          expect(await prisma.storyImage.count({ where: { storyTeaId: story.id } })).toBe(0);
          if (saved.status === "rejected") {
            expect(saved.reason).toBeInstanceOf(ConflictError);
            expect((saved.reason as ConflictError).message).toBe(NO_LONGER_ENROLLED);
            expect(unenrolled.value.storyImagePublicIds.toSorted()).toEqual(originals.toSorted());
          } else {
            expect(saved.value.removedPublicIds).toEqual([originals[1]]);
            expect(unenrolled.value.storyImagePublicIds.toSorted()).toEqual([originals[0], added].toSorted());
          }
        }
      });
    });
  });
  // Day 1 of 2025 is 1 December: part 2 is published at 13:00 Madrid and part 3 at 18:00 (UTC+1). Its holder, the
  // manager Deinos, has a tea with a full story (three parts, a song, onlyMusic false) and three images.
  describe("saveParticipationStoryParts", () => {
    const onDay1 = (time: string) => new Date(`2025-12-01T${time}:00+01:00`);

    async function storyOf(participationId: string) {
      return (await teaWithStoryOf(participationId))?.story ?? null;
    }

    /** `everything()` with the volatile `updatedAt` of the teas left out, and the stories by id. */
    async function snapshot() {
      const all = await everything();
      return {
        ...all,
        stories: new Map(all.stories.map((story) => [story.id, story])),
        teas: all.teas.map((tea) => ({ ...tea, updatedAt: undefined })),
      };
    }

    /** Every row but the late parts of one story is as it was: the tea, part 1, the song, onlyMusic, the images. */
    async function expectOnlyTheLatePartsChanged(storyId: string, before: Awaited<ReturnType<typeof snapshot>>) {
      const after = await snapshot();
      expect(after.days).toEqual(before.days);
      expect(after.guesses).toEqual(before.guesses);
      expect(after.images).toEqual(before.images);
      expect(after.participations).toEqual(before.participations);
      expect(after.teas).toEqual(before.teas);
      expect([...after.stories.keys()].toSorted()).toEqual([...before.stories.keys()].toSorted());
      for (const [id, story] of before.stories) {
        if (id === storyId) {
          expect(after.stories.get(id)).toMatchObject({
            ...story,
            storyPart2: expect.anything(),
            storyPart3: expect.anything(),
            updatedAt: expect.any(Date),
          });
        } else {
          expect(after.stories.get(id)).toEqual(story);
        }
      }
    }

    describe("writing the parts", () => {
      it("writes both parts before part 2 is published, touching nothing else", async () => {
        const manager = await participationOn(1);
        const story = (await storyOf(manager.id))!;
        const before = await snapshot();

        await saveParticipationStoryParts(
          manager.id,
          { storyPart2: "Otra pista", storyPart3: "Otro final" },
          onDay1("08:00"),
        );

        expect(await storyOf(manager.id)).toMatchObject({
          id: story.id,
          onlyMusic: false,
          storyPart1: "Todo pasó hace tiempo",
          storyPart2: "Otra pista",
          storyPart3: "Otro final",
          youtubeURL: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
        });
        await expectOnlyTheLatePartsChanged(story.id, before);
      });

      it("leaves a part that is not given as it was", async () => {
        const manager = await participationOn(1);

        await saveParticipationStoryParts(manager.id, { storyPart3: "Otro final" }, onDay1("08:00"));

        expect(await storyOf(manager.id)).toMatchObject({
          storyPart2: "Tienes pistas en el nombre",
          storyPart3: "Otro final",
        });
      });

      it("leaves part 3 as it was when only part 2 is given", async () => {
        const manager = await participationOn(1);

        await saveParticipationStoryParts(manager.id, { storyPart2: "Otra pista" }, onDay1("08:00"));

        expect(await storyOf(manager.id)).toMatchObject({
          storyPart2: "Otra pista",
          storyPart3: "Cuanto más avanzas, más te pierdes",
        });
      });

      it.each<{ parts: StoryPartsInput; what: string }>([
        { parts: { storyPart2: "", storyPart3: "" }, what: "empty" },
        { parts: { storyPart2: "   ", storyPart3: "\n\t " }, what: "only whitespace" },
        { parts: { storyPart2: null, storyPart3: null }, what: "null" },
        { parts: { storyPart2: undefined, storyPart3: undefined }, what: "undefined" },
      ])("clears to null the parts given as $what", async ({ parts }) => {
        const manager = await participationOn(1);
        const story = (await storyOf(manager.id))!;

        await saveParticipationStoryParts(manager.id, parts, onDay1("08:00"));

        expect(await storyOf(manager.id)).toMatchObject({
          id: story.id,
          storyPart1: "Todo pasó hace tiempo",
          storyPart2: null,
          storyPart3: null,
        });
      });

      it("stores a part exactly as given, spaces and line breaks included", async () => {
        const manager = await participationOn(1);
        const text = "  Primera línea\n\nSegunda línea  ";

        await saveParticipationStoryParts(manager.id, { storyPart2: text }, onDay1("08:00"));

        expect((await storyOf(manager.id))?.storyPart2).toBe(text);
      });

      it("writes nothing and does not fail when no part is given, even once both are published", async () => {
        const manager = await participationOn(1);
        const before = await everything();

        await saveParticipationStoryParts(manager.id, {}, duringTheEdition);

        expect(await everything()).toEqual(before);
      });

      it("writes nothing for an existing tea without a story when no part is given", async () => {
        const ana = await participationOn(3);
        await addTea(bareTea, [], ana.id);
        const before = await everything();

        await saveParticipationStoryParts(ana.id, {}, beforeTheEdition);

        expect(await everything()).toEqual(before);
      });

      it("writes the parts of a guest's tea", async () => {
        const guest = await participationOn(2);

        await saveParticipationStoryParts(guest.id, { storyPart2: "Te", storyPart3: "pillé" }, onDay1("08:00"));

        expect(await storyOf(guest.id)).toMatchObject({ storyPart1: "Jamás", storyPart2: "Te", storyPart3: "pillé" });
      });
    });

    describe("the story row", () => {
      it("creates the story of a tea that had none, with only the parts given", async () => {
        const ana = await participationOn(3);
        const tea = await addTea(bareTea, [], ana.id);
        const storyCount = await prisma.storyTea.count();

        await saveParticipationStoryParts(ana.id, { storyPart2: "un té" }, beforeTheEdition);

        const story = await storyOf(ana.id);
        expect(story).toMatchObject({
          images: [],
          storyPart1: null,
          storyPart2: "un té",
          storyPart3: null,
          teaId: tea.id,
          youtubeURL: null,
        });
        expect(story?.onlyMusic).not.toBe(true);
        expect(await prisma.storyTea.count()).toBe(storyCount + 1);
      });

      it("creates the story with both parts when both are given", async () => {
        const ana = await participationOn(3);
        await addTea(bareTea, [], ana.id);

        await saveParticipationStoryParts(
          ana.id,
          { storyPart2: "un té", storyPart3: "que nadie adivinó" },
          beforeTheEdition,
        );

        expect(await storyOf(ana.id)).toMatchObject({
          storyPart1: null,
          storyPart2: "un té",
          storyPart3: "que nadie adivinó",
        });
      });

      it("creates the story when one part has text and the other is blank, with the blank one as null", async () => {
        const ana = await participationOn(3);
        await addTea(bareTea, [], ana.id);

        await saveParticipationStoryParts(
          ana.id,
          { storyPart2: "  ", storyPart3: "que nadie adivinó" },
          beforeTheEdition,
        );

        expect(await storyOf(ana.id)).toMatchObject({ storyPart2: null, storyPart3: "que nadie adivinó" });
      });

      it.each<{ parts: StoryPartsInput; what: string }>([
        { parts: { storyPart2: "", storyPart3: "   " }, what: "blank" },
        { parts: { storyPart2: null }, what: "null" },
        { parts: { storyPart3: undefined }, what: "undefined" },
      ])("creates no story for a tea that had none when every part given is $what", async ({ parts }) => {
        const ana = await participationOn(3);
        await addTea(bareTea, [], ana.id);
        const before = await everything();

        await saveParticipationStoryParts(ana.id, parts, beforeTheEdition);

        expect(await storyOf(ana.id)).toBeNull();
        expect(await everything()).toEqual(before);
      });

      it("never deletes the story when both parts are cleared", async () => {
        const manager = await participationOn(1);
        const story = (await storyOf(manager.id))!;

        await saveParticipationStoryParts(manager.id, { storyPart2: null, storyPart3: "" }, onDay1("08:00"));

        expect(await storyOf(manager.id)).toMatchObject({
          id: story.id,
          storyPart1: "Todo pasó hace tiempo",
          storyPart2: null,
          storyPart3: null,
        });
        expect((await storyOf(manager.id))?.images.map((image) => image.id)).toEqual(
          story.images.map((image) => image.id),
        );
      });
    });

    describe("the publication hours", () => {
      it("accepts part 2 until 12:59 of the day", async () => {
        const manager = await participationOn(1);

        await saveParticipationStoryParts(manager.id, { storyPart2: "A tiempo" }, onDay1("12:59"));

        expect((await storyOf(manager.id))?.storyPart2).toBe("A tiempo");
      });

      it("accepts both parts after midnight and before 07:00 of the day", async () => {
        const manager = await participationOn(1);

        await saveParticipationStoryParts(
          manager.id,
          { storyPart2: "Pronto", storyPart3: "Muy pronto" },
          onDay1("00:30"),
        );

        expect(await storyOf(manager.id)).toMatchObject({ storyPart2: "Pronto", storyPart3: "Muy pronto" });
      });

      it("refuses part 2 from 13:00, writing nothing, not even part 3", async () => {
        const manager = await participationOn(1);
        const before = await everything();

        await expectConflict(
          saveParticipationStoryParts(manager.id, { storyPart2: "Tarde", storyPart3: "Aún a tiempo" }, onDay1("13:00")),
          partPublished(2),
        );
        expect(await everything()).toEqual(before);
      });

      it("refuses part 2 from 13:00 even when it is cleared", async () => {
        const manager = await participationOn(1);
        const before = await everything();

        await expectConflict(
          saveParticipationStoryParts(manager.id, { storyPart2: null }, onDay1("13:00")),
          partPublished(2),
        );
        expect(await everything()).toEqual(before);
      });

      it("accepts part 3 alone between 13:00 and 17:59, leaving the published part 2 as it was", async () => {
        const manager = await participationOn(1);

        await saveParticipationStoryParts(manager.id, { storyPart3: "A las 13" }, onDay1("13:00"));
        await saveParticipationStoryParts(manager.id, { storyPart3: "A las 17:59" }, onDay1("17:59"));

        expect(await storyOf(manager.id)).toMatchObject({
          storyPart2: "Tienes pistas en el nombre",
          storyPart3: "A las 17:59",
        });
      });

      it("refuses part 3 from 18:00, writing nothing", async () => {
        const manager = await participationOn(1);
        const before = await everything();

        await expectConflict(
          saveParticipationStoryParts(manager.id, { storyPart3: "Tarde" }, onDay1("18:00")),
          partPublished(3),
        );
        expect(await everything()).toEqual(before);
      });

      it("names part 2 first when both are given once both are published", async () => {
        const manager = await participationOn(1);

        await expectConflict(
          saveParticipationStoryParts(manager.id, { storyPart2: "Tarde", storyPart3: "Tarde" }, onDay1("18:00")),
          partPublished(2),
        );
      });

      it("refuses both parts on the days after", async () => {
        const manager = await participationOn(1);
        const before = await everything();

        await expectConflict(
          saveParticipationStoryParts(manager.id, { storyPart2: "Tarde" }, duringTheEdition),
          partPublished(2),
        );
        await expectConflict(
          saveParticipationStoryParts(manager.id, { storyPart3: "Tarde" }, duringTheEdition),
          partPublished(3),
        );
        expect(await everything()).toEqual(before);
      });

      it("looks at the day of the participation, not at the others", async () => {
        const ana = await participationOn(3);
        await addTea(bareTea, [], ana.id);

        // Day 1's parts are all out by 2 December at 19:00; day 3's are not.
        await saveParticipationStoryParts(
          ana.id,
          { storyPart2: "un té", storyPart3: "que nadie adivinó" },
          new Date("2025-12-02T19:00:00+01:00"),
        );

        expect(await storyOf(ana.id)).toMatchObject({ storyPart2: "un té", storyPart3: "que nadie adivinó" });
      });

      it("publishes nothing of an edition in preparation, whatever the date", async () => {
        await setEditionStatus(EditionStatus.PREPARING);
        const manager = await participationOn(1);

        await saveParticipationStoryParts(
          manager.id,
          { storyPart2: "Otra pista", storyPart3: "Otro final" },
          duringTheEdition,
        );

        expect(await storyOf(manager.id)).toMatchObject({ storyPart2: "Otra pista", storyPart3: "Otro final" });
      });

      it("has nothing published for someone without a day, even in the middle of the edition", async () => {
        const enrolled = await enrolGuest(2025, "Prima Lejana");
        await addTea(bareTea, [], enrolled.id);

        await saveParticipationStoryParts(
          enrolled.id,
          { storyPart2: "un té", storyPart3: "que nadie adivinó" },
          duringTheEdition,
        );

        expect(await storyOf(enrolled.id)).toMatchObject({ storyPart2: "un té", storyPart3: "que nadie adivinó" });
      });

      it("ignores the guesses of the day and scores nothing again", async () => {
        const manager = await participationOn(1);
        await addGuess(1);
        const guesses = await prisma.teaGuess.findMany({ orderBy: { id: "asc" } });

        await saveParticipationStoryParts(manager.id, { storyPart2: "Otra pista" }, onDay1("08:00"));

        expect((await storyOf(manager.id))?.storyPart2).toBe("Otra pista");
        expect(await prisma.teaGuess.findMany({ orderBy: { id: "asc" } })).toEqual(guesses);
      });
    });

    describe("refusals", () => {
      it("refuses an unknown participation and writes nothing", async () => {
        const before = await everything();

        await expectConflict(
          saveParticipationStoryParts("no-such-participation", { storyPart2: "un té" }, beforeTheEdition),
          NO_LONGER_ENROLLED,
        );
        expect(await everything()).toEqual(before);
      });

      it("refuses a participation of an archived edition, naming its year, and writes nothing", async () => {
        const manager = await participationOn(1);
        await setEditionStatus(EditionStatus.ARCHIVED);
        const before = await everything();

        await expectConflict(
          saveParticipationStoryParts(manager.id, { storyPart2: "un té" }, beforeTheEdition),
          editionArchived(2025),
        );
        expect(await everything()).toEqual(before);
      });

      it("reports the archived edition before the missing tea and the published parts", async () => {
        const ana = await participationOn(3);
        const manager = await participationOn(1);
        await setEditionStatus(EditionStatus.ARCHIVED);

        await expectConflict(
          saveParticipationStoryParts(ana.id, { storyPart2: "un té" }, beforeTheEdition),
          editionArchived(2025),
        );
        await expectConflict(saveParticipationStoryParts(manager.id, {}, duringTheEdition), editionArchived(2025));
      });

      it("refuses a participation without a tea and creates nothing", async () => {
        const ana = await participationOn(3);
        const before = await everything();

        await expectConflict(
          saveParticipationStoryParts(
            ana.id,
            { storyPart2: "un té", storyPart3: "que nadie adivinó" },
            beforeTheEdition,
          ),
          NO_TEA_YET,
        );
        expect(await everything()).toEqual(before);
      });

      it.each(["P2025", "P2003"])(
        "reports a participation deleted mid-flight (%s) as no longer there",
        async (code) => {
          const manager = await participationOn(1);
          const before = await everything();
          const transaction = failNextTransaction(code);

          await expectConflict(
            saveParticipationStoryParts(manager.id, { storyPart2: "Otra pista" }, onDay1("08:00")),
            NO_LONGER_ENROLLED,
          );
          // Without this the call could have answered before ever writing, and the clash would not be exercised.
          expect(transaction).toHaveBeenCalled();
          expect(await everything()).toEqual(before);
        },
      );

      it("refuses a participation without a tea even when no part is given", async () => {
        const ana = await participationOn(3);

        await expectConflict(saveParticipationStoryParts(ana.id, {}, beforeTheEdition), NO_TEA_YET);
      });

      it("reports the missing tea before the published parts", async () => {
        const ana = await participationOn(3);

        await expectConflict(
          saveParticipationStoryParts(ana.id, { storyPart2: "un té" }, duringTheEdition),
          NO_TEA_YET,
        );
      });
    });
  });
});
