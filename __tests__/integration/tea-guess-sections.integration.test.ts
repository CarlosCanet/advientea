import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { submitTeaGuess } from "@/app/actions/teaGuessActions";
import { Day, Participation, TeaIngredient, TeaType, User } from "@/generated/prisma/client";
import { EditionStatus } from "@/generated/prisma/enums";
import { requireSession, upsertEdition } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import { getDailyRanking, getOverallRanking } from "@/lib/services/ranking-service";

// Only the session is faked: the checks, the scoring and the rows are the real ones.
vi.mock("@/lib/dal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/dal")>()),
  requireSession: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

type Typed = { ingredientIds?: string[]; participationId?: string; teaName?: string; teaType?: TeaType };

function toForm({ ingredientIds, participationId, teaName, teaType }: Typed): FormData {
  const formData = new FormData();
  if (teaName !== undefined) {
    formData.append("teaName", teaName);
  }
  if (teaType !== undefined) {
    formData.append("teaType", teaType);
  }
  if (participationId !== undefined) {
    formData.append("participationId", participationId);
  }
  ingredientIds?.forEach((id, index) => formData.append(`ingredient-${index}`, id));
  return formData;
}

type Sections = {
  ingredientsPoints: null | number;
  personPoints: null | number;
  teaNamePoints: null | number;
  teaTypePoints: null | number;
  timePoints: null | number;
};

// Odd section points no scorer would give for these guesses: a stored section that leaked into a new row shows up.
const ODD: Sections = { ingredientsPoints: 7, personPoints: 11, teaNamePoints: 13, teaTypePoints: 17, timePoints: 19 };
const ODD_TOTAL = 7 + 11 + 13 + 17 + 19;
const NO_SECTIONS: Sections = {
  ingredientsPoints: null,
  personPoints: null,
  teaNamePoints: null,
  teaTypePoints: null,
  timePoints: null,
};

const TEA_CLOSED = "No puedes adivinar el té de este día";
const PERSON_CLOSED = "No puedes adivinar la persona de este día";

// The seed's 2025 edition is active with five days: day 1 is Deinos's «Ruta del desierto», a rooibos with apple and
// lemon; part 1 of its story comes out on 1 December at 07:00, its tea at 20:00 and the names on 5 December at 20:00.
// Ñita takes part, on day 3. Only Date is faked: the database driver keeps its real timers. Madrid is UTC+1 in
// December. A tea section weighs its full points until 12:59, 140/200 from 13:00, 80/200 from 18:00 and nothing
// from 20:00; time points = floor(Σ points × weight / 600).
describe("submitTeaGuess stores the points of each section", () => {
  let nita: User;
  let day1: Day;
  let deinos: Participation;
  let sony: Participation;
  let nitaParticipation: Participation;
  let apple: TeaIngredient;
  let lemon: TeaIngredient;
  let cinnamon: TeaIngredient;
  let pinned: Set<string>;

  beforeEach(async () => {
    nita = await prisma.user.findFirstOrThrow({ where: { username: "Ñita" } });
    day1 = await prisma.day.findFirstOrThrow({ where: { dayNumber: 1, year: 2025 } });
    deinos = await prisma.participation.findFirstOrThrow({ where: { dayId: day1.id } });
    sony = await prisma.participation.findFirstOrThrow({ where: { user: { username: "Sony" }, year: 2025 } });
    nitaParticipation = await prisma.participation.findFirstOrThrow({ where: { userId: nita.id, year: 2025 } });
    apple = await prisma.teaIngredient.findUniqueOrThrow({ where: { name: "Manzana" } });
    lemon = await prisma.teaIngredient.findUniqueOrThrow({ where: { name: "Limón" } });
    cinnamon = await prisma.teaIngredient.findUniqueOrThrow({ where: { name: "Canela" } });
    pinned = new Set();
    vi.mocked(requireSession).mockResolvedValue({
      isAuth: true,
      role: nita.role,
      user: { ...nita, name: nita.username },
      userId: nita.id,
    } as unknown as Awaited<ReturnType<typeof requireSession>>);
    vi.stubEnv("ADVIENTEA_FAKE_NOW", "");
    vi.useFakeTimers({ toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  /** Submits at `now` and pins the new row's createdAt to it, since the database default would use the real clock. */
  async function attemptAt(now: string, typed: Typed) {
    vi.setSystemTime(new Date(now));
    const result = await submitTeaGuess(day1.id, null, toForm(typed));
    const fresh = await prisma.teaGuess.findMany({
      select: { id: true },
      where: { dayId: day1.id, id: { notIn: [...pinned] }, userId: nita.id },
    });
    for (const { id } of fresh) {
      await prisma.teaGuess.update({ data: { createdAt: new Date(now) }, where: { id } });
      pinned.add(id);
    }
    return result;
  }

  async function guessAt(now: string, typed: Typed) {
    const result = await attemptAt(now, typed);
    expect(result.success, result.message).toBe(true);
  }

  /** A row as an earlier attempt left it, written straight to the database. */
  async function storePrevious({
    answeredAt = null,
    createdAt = "2025-12-01T08:00:00+01:00",
    ingredients = [],
    participationId = null,
    personName = null,
    points,
    sections,
    teaName = null,
    teaType = null,
  }: {
    answeredAt?: null | string;
    createdAt?: string;
    ingredients?: TeaIngredient[];
    participationId?: null | string;
    personName?: null | string;
    points: number;
    sections: Sections;
    teaName?: null | string;
    teaType?: null | TeaType;
  }) {
    const at = answeredAt ? new Date(answeredAt) : null;
    const row = await prisma.teaGuess.create({
      data: {
        createdAt: new Date(createdAt),
        dayId: day1.id,
        guessedIngredients: { connect: ingredients.map(({ id }) => ({ id })) },
        guessedParticipationId: participationId,
        guessedPersonName: personName,
        guessedTeaName: teaName,
        guessedTeaType: teaType,
        ingredientsAnsweredAt: ingredients.length > 0 ? at : null,
        points,
        teaNameAnsweredAt: teaName ? at : null,
        teaTypeAnsweredAt: teaType ? at : null,
        userId: nita.id,
        ...sections,
      },
    });
    pinned.add(row.id);
    return row;
  }

  async function storedRows() {
    const rows = await prisma.teaGuess.findMany({
      include: { guessedIngredients: true },
      orderBy: { createdAt: "asc" },
      where: { dayId: day1.id, userId: nita.id },
    });
    return rows.map((row) => ({
      ingredients: row.guessedIngredients.map(({ id }) => id).sort(),
      ingredientsAnsweredAt: row.ingredientsAnsweredAt,
      ingredientsPoints: row.ingredientsPoints,
      participationId: row.guessedParticipationId,
      personName: row.guessedPersonName,
      personPoints: row.personPoints,
      points: row.points,
      teaName: row.guessedTeaName,
      teaNameAnsweredAt: row.teaNameAnsweredAt,
      teaNamePoints: row.teaNamePoints,
      teaType: row.guessedTeaType,
      teaTypeAnsweredAt: row.teaTypeAnsweredAt,
      teaTypePoints: row.teaTypePoints,
      timePoints: row.timePoints,
    }));
  }

  async function lastRow() {
    const rows = await storedRows();
    return rows[rows.length - 1];
  }

  /** The day's tea, guessed exactly; built per test because the ingredients are read in beforeEach. */
  function rightTea() {
    return { ingredients: [apple, lemon], teaName: "Ruta del desierto", teaType: TeaType.ROOIBOS };
  }

  async function anotherEditionsParticipation() {
    await upsertEdition(2030, EditionStatus.PREPARING);
    return prisma.participation.create({ data: { guestName: "Fantasma", year: 2030 } });
  }

  describe("a first guess", () => {
    it("is scored now, section by section, with the total in points and every answer time", async () => {
      await guessAt("2025-12-01T10:30:00+01:00", {
        ingredientIds: [apple.id, lemon.id],
        participationId: deinos.id,
        teaName: "Ruta del desierto",
        teaType: TeaType.ROOIBOS,
      });

      const at = new Date("2025-12-01T10:30:00+01:00");
      expect(await storedRows()).toEqual([
        {
          ingredients: [apple.id, lemon.id].sort(),
          ingredientsAnsweredAt: at,
          ingredientsPoints: 250,
          participationId: deinos.id,
          personName: null,
          personPoints: 200,
          points: 1000,
          teaName: "Ruta del desierto",
          teaNameAnsweredAt: at,
          teaNamePoints: 250,
          teaType: TeaType.ROOIBOS,
          teaTypeAnsweredAt: at,
          teaTypePoints: 100,
          timePoints: 200,
        },
      ]);
    });

    it("gives a section left out no answer time, and the time points by the hour of the rest", async () => {
      await guessAt("2025-12-01T15:45:00+01:00", { teaType: TeaType.ROOIBOS });

      // floor(100 × 140 / 600) = 23.
      expect(await lastRow()).toMatchObject({
        ingredientsAnsweredAt: null,
        points: 123,
        teaNameAnsweredAt: null,
        teaTypeAnsweredAt: new Date("2025-12-01T15:45:00+01:00"),
        teaTypePoints: 100,
        timePoints: 23,
      });
    });

    it("gives no time points to a person-only guess, even in the morning", async () => {
      await guessAt("2025-12-01T09:00:00+01:00", { participationId: deinos.id });

      expect(await storedRows()).toEqual([
        {
          ingredients: [],
          ingredientsAnsweredAt: null,
          ingredientsPoints: 0,
          participationId: deinos.id,
          personName: null,
          personPoints: 200,
          points: 200,
          teaName: null,
          teaNameAnsweredAt: null,
          teaNamePoints: 0,
          teaType: null,
          teaTypeAnsweredAt: null,
          teaTypePoints: 0,
          timePoints: 0,
        },
      ]);
    });

    it("scores a wrong author with no person points", async () => {
      await guessAt("2025-12-01T09:00:00+01:00", { participationId: sony.id });

      expect(await lastRow()).toMatchObject({ participationId: sony.id, personPoints: 0, points: 0 });
    });
  });

  describe("the day opens for guessing at 07:00", () => {
    it.each([
      { message: TEA_CLOSED, name: "the tea", typed: () => ({ teaName: "Ruta del desierto" }) },
      { message: PERSON_CLOSED, name: "the person", typed: () => ({ participationId: deinos.id }) },
    ])("refuses $name at 06:59 and stores nothing", async ({ message, typed }) => {
      const result = await attemptAt("2025-12-01T06:59:00+01:00", typed());

      expect(result).toMatchObject({ message, success: false });
      expect(await storedRows()).toHaveLength(0);
    });

    it.each([
      { name: "the tea", typed: () => ({ teaName: "Ruta del desierto" }) },
      { name: "the person", typed: () => ({ participationId: deinos.id }) },
    ])("accepts $name at 07:00", async ({ typed }) => {
      await guessAt("2025-12-01T07:00:00+01:00", typed());

      expect(await storedRows()).toHaveLength(1);
    });
  });

  describe("a later attempt starts from the latest one", () => {
    it("keeps the answer time of every unchanged section and scores each by its own", async () => {
      await guessAt("2025-12-01T09:00:00+01:00", { teaName: "Ruta del desierto", teaType: TeaType.BLACK });
      await guessAt("2025-12-01T15:00:00+01:00", { teaType: TeaType.ROOIBOS });

      // floor((250 × 200 + 100 × 140) / 600) = 106.
      expect(await lastRow()).toMatchObject({
        points: 250 + 100 + 106,
        teaName: "Ruta del desierto",
        teaNameAnsweredAt: new Date("2025-12-01T09:00:00+01:00"),
        teaNamePoints: 250,
        teaType: TeaType.ROOIBOS,
        teaTypeAnsweredAt: new Date("2025-12-01T15:00:00+01:00"),
        teaTypePoints: 100,
        timePoints: 106,
      });
    });

    it("lets the person change after the tea reveal, the tea keeping its time points", async () => {
      await guessAt("2025-12-01T09:00:00+01:00", { teaName: "Ruta del desierto" });
      await guessAt("2025-12-01T21:00:00+01:00", { participationId: deinos.id });

      // floor(250 × 200 / 600) = 83.
      expect(await lastRow()).toMatchObject({
        participationId: deinos.id,
        personPoints: 200,
        points: 250 + 83 + 200,
        teaName: "Ruta del desierto",
        teaNameAnsweredAt: new Date("2025-12-01T09:00:00+01:00"),
        timePoints: 83,
      });
    });

    it("treats tea fields resent as they were like fields left out, ingredients in any order", async () => {
      await storePrevious({
        ...rightTea(),
        answeredAt: "2025-12-01T08:00:00+01:00",
        participationId: sony.id,
        points: ODD_TOTAL,
        sections: ODD,
      });

      await guessAt("2025-12-01T21:00:00+01:00", {
        ingredientIds: [lemon.id, apple.id],
        participationId: deinos.id,
        teaName: "Ruta del desierto",
        teaType: TeaType.ROOIBOS,
      });

      const morning = new Date("2025-12-01T08:00:00+01:00");
      expect(await lastRow()).toMatchObject({
        ingredientsAnsweredAt: morning,
        participationId: deinos.id,
        teaNameAnsweredAt: morning,
        teaTypeAnsweredAt: morning,
      });
    });

    it("scores every section again from the stored answers, never copying the stored points", async () => {
      await storePrevious({
        ...rightTea(),
        answeredAt: "2025-12-01T08:00:00+01:00",
        participationId: sony.id,
        points: ODD_TOTAL,
        sections: ODD,
      });

      await guessAt("2025-12-01T21:00:00+01:00", { participationId: deinos.id });

      expect(await lastRow()).toMatchObject({
        ingredientsPoints: 250,
        personPoints: 200,
        points: 1000,
        teaNamePoints: 250,
        teaTypePoints: 100,
        timePoints: 200,
      });
    });

    it("starts from the latest attempt, not an earlier one", async () => {
      await storePrevious({
        answeredAt: "2025-12-01T08:00:00+01:00",
        createdAt: "2025-12-01T08:00:00+01:00",
        participationId: sony.id,
        points: 500,
        sections: ODD,
        teaName: "Chai",
        teaType: TeaType.BLACK,
      });
      await storePrevious({
        ...rightTea(),
        answeredAt: "2025-12-01T09:00:00+01:00",
        createdAt: "2025-12-01T09:00:00+01:00",
        participationId: sony.id,
        points: ODD_TOTAL,
        sections: ODD,
      });

      await guessAt("2025-12-01T21:00:00+01:00", { participationId: deinos.id });

      expect(await lastRow()).toMatchObject({
        ingredients: [apple.id, lemon.id].sort(),
        participationId: deinos.id,
        teaName: "Ruta del desierto",
        teaNameAnsweredAt: new Date("2025-12-01T09:00:00+01:00"),
        teaType: TeaType.ROOIBOS,
      });
    });

    it("answers changed ingredients now, compared as a set", async () => {
      await storePrevious({
        ...rightTea(),
        answeredAt: "2025-12-01T08:00:00+01:00",
        participationId: sony.id,
        points: ODD_TOTAL,
        sections: ODD,
      });

      await guessAt("2025-12-01T12:00:00+01:00", { ingredientIds: [apple.id, cinnamon.id] });

      // Jaccard: {apple} of {apple, lemon, cinnamon} = floor(250 / 3) = 83.
      expect(await lastRow()).toMatchObject({
        ingredients: [apple.id, cinnamon.id].sort(),
        ingredientsAnsweredAt: new Date("2025-12-01T12:00:00+01:00"),
        ingredientsPoints: 83,
        teaNameAnsweredAt: new Date("2025-12-01T08:00:00+01:00"),
      });
    });

    it("leaves the earlier rows as they were", async () => {
      const previous = await storePrevious({
        ...rightTea(),
        participationId: sony.id,
        points: ODD_TOTAL,
        sections: ODD,
      });

      await guessAt("2025-12-01T21:00:00+01:00", { participationId: deinos.id });

      expect(await prisma.teaGuess.findUniqueOrThrow({ where: { id: previous.id } })).toMatchObject({
        guessedParticipationId: sony.id,
        points: ODD_TOTAL,
        ...ODD,
      });
    });
  });

  describe("a row from 2025, with a person's name and no answer times", () => {
    it("gets its carried tea answered now, and the new row no person's name", async () => {
      await storePrevious({ ...rightTea(), personName: "Sony", points: 999, sections: NO_SECTIONS });

      await guessAt("2025-12-01T15:00:00+01:00", { participationId: deinos.id });

      const afternoon = new Date("2025-12-01T15:00:00+01:00");
      // floor(600 × 140 / 600) = 140.
      expect(await lastRow()).toEqual({
        ingredients: [apple.id, lemon.id].sort(),
        ingredientsAnsweredAt: afternoon,
        ingredientsPoints: 250,
        participationId: deinos.id,
        personName: null,
        personPoints: 200,
        points: 250 + 100 + 250 + 140 + 200,
        teaName: "Ruta del desierto",
        teaNameAnsweredAt: afternoon,
        teaNamePoints: 250,
        teaType: TeaType.ROOIBOS,
        teaTypeAnsweredAt: afternoon,
        teaTypePoints: 100,
        timePoints: 140,
      });
    });

    it("gives no time points when it had no tea part", async () => {
      await storePrevious({ personName: "Sony", points: 999, sections: NO_SECTIONS });

      await guessAt("2025-12-01T09:00:00+01:00", { participationId: deinos.id });

      expect(await lastRow()).toMatchObject({
        ingredientsAnsweredAt: null,
        ingredientsPoints: 0,
        personPoints: 200,
        points: 200,
        teaNameAnsweredAt: null,
        teaNamePoints: 0,
        teaTypeAnsweredAt: null,
        teaTypePoints: 0,
        timePoints: 0,
      });
    });
  });

  describe("the checks against the database", () => {
    it("refuses an ingredient that is not in the catalogue", async () => {
      const result = await attemptAt("2025-12-01T10:00:00+01:00", {
        ingredientIds: [apple.id, "cl0000000000000000000ghost"],
      });

      expect(result).toMatchObject({ message: "Algún ingrediente no está en el catálogo.", success: false });
      expect(await storedRows()).toHaveLength(0);
    });

    it("refuses a participation of another edition as the author", async () => {
      const stranger = await anotherEditionsParticipation();

      const result = await attemptAt("2025-12-01T10:00:00+01:00", { participationId: stranger.id });

      expect(result).toMatchObject({ message: "Esa persona no participa en esta edición.", success: false });
      expect(await storedRows()).toHaveLength(0);
    });

    it("refuses a participation that does not exist as the author", async () => {
      const result = await attemptAt("2025-12-01T10:00:00+01:00", { participationId: "cl0000000000000000000ghost" });

      expect(result).toMatchObject({ message: "Esa persona no participa en esta edición.", success: false });
      expect(await storedRows()).toHaveLength(0);
    });

    it("refuses the guesser's own participation as the author", async () => {
      const result = await attemptAt("2025-12-01T10:00:00+01:00", { participationId: nitaParticipation.id });

      expect(result).toMatchObject({ message: "No puedes elegirte a ti.", success: false });
      expect(await storedRows()).toHaveLength(0);
    });

    it("does not check again an author carried unchanged from the previous guess", async () => {
      const stranger = await anotherEditionsParticipation();
      await storePrevious({ participationId: stranger.id, points: 0, sections: ODD, teaName: "Chai" });

      await guessAt("2025-12-01T10:00:00+01:00", { teaName: "Ruta del desierto" });

      expect(await lastRow()).toMatchObject({ participationId: stranger.id, teaName: "Ruta del desierto" });
    });
  });

  describe("refused attempts store nothing", () => {
    it("refuses an attempt that changes nothing", async () => {
      await storePrevious({ ...rightTea(), participationId: sony.id, points: ODD_TOTAL, sections: ODD });
      vi.spyOn(console, "warn").mockImplementation(() => {});

      const result = await attemptAt("2025-12-01T12:00:00+01:00", {
        ingredientIds: [lemon.id, apple.id],
        participationId: sony.id,
        teaName: "Ruta del desierto",
        teaType: TeaType.ROOIBOS,
      });

      expect(result).toMatchObject({ message: "No has cambiado nada.", success: false });
      expect(await storedRows()).toHaveLength(1);
    });

    it("refuses a changed tea after the tea reveal with today's message", async () => {
      await storePrevious({ ...rightTea(), participationId: sony.id, points: ODD_TOTAL, sections: ODD });

      const result = await attemptAt("2025-12-01T21:00:00+01:00", { participationId: deinos.id, teaName: "Chai" });

      expect(result).toMatchObject({ message: TEA_CLOSED, success: false });
      expect(await storedRows()).toHaveLength(1);
    });

    it("refuses a changed person after the names are out with today's message", async () => {
      await storePrevious({ ...rightTea(), participationId: sony.id, points: ODD_TOTAL, sections: ODD });

      const result = await attemptAt("2025-12-06T10:00:00+01:00", { participationId: deinos.id });

      expect(result).toMatchObject({ message: PERSON_CLOSED, success: false });
      expect(await storedRows()).toHaveLength(1);
    });
  });

  describe("the rankings read the stored sections", () => {
    it("leave the person's points out until the names are revealed, then add them", async () => {
      await guessAt("2025-12-01T10:00:00+01:00", {
        ingredientIds: [apple.id, lemon.id],
        teaName: "Ruta del desierto",
        teaType: TeaType.ROOIBOS,
      });
      await guessAt("2025-12-01T21:00:00+01:00", { participationId: deinos.id });
      const full = 1000;

      vi.setSystemTime(new Date("2025-12-03T12:00:00+01:00"));
      const hiddenDaily = await getDailyRanking(day1.id);
      const hiddenOverall = await getOverallRanking(2025);
      expect(hiddenDaily!.find(({ userId }) => userId === nita.id)).toMatchObject({ points: full - 200, rank: 1 });
      expect(hiddenOverall!.find(({ userId }) => userId === nita.id)).toMatchObject({ points: full - 200, rank: 1 });

      vi.setSystemTime(new Date("2025-12-06T12:00:00+01:00"));
      const daily = await getDailyRanking(day1.id);
      const overall = await getOverallRanking(2025);
      expect(daily!.find(({ userId }) => userId === nita.id)).toMatchObject({ points: full, rank: 1 });
      expect(overall!.find(({ userId }) => userId === nita.id)).toMatchObject({ points: full, rank: 1 });
    });
  });
});
