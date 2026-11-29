import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { submitTeaGuess } from "@/app/actions/teaGuessActions";
import { Day, TeaIngredient, TeaType, User } from "@/generated/prisma/client";
import { requireSession } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import { getDailyRanking, getOverallRanking } from "@/lib/services/ranking-service";
import { calculatePersonNameScore } from "@/lib/tea-guess-scoring";

// Only the session is faked: the checks, the scoring and the rows are the real ones.
vi.mock("@/lib/dal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/dal")>()),
  requireSession: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

type Typed = { ingredients?: string[]; personName?: string; teaName?: string; teaType?: TeaType };

function toForm({ ingredients, personName, teaName, teaType }: Typed): FormData {
  const formData = new FormData();
  if (teaName !== undefined) formData.append("teaName", teaName);
  if (teaType !== undefined) formData.append("teaType", teaType);
  if (personName !== undefined) formData.append("personName", personName);
  ingredients?.forEach((id, index) => formData.append(`ingredient-${index}`, id));
  return formData;
}

type Sections = {
  ingredientsPoints: null | number;
  personPoints: null | number;
  teaNamePoints: null | number;
  teaTypePoints: null | number;
  timePoints: null | number;
};

// Odd section points no scorer would give for these guesses: a kept section shows up as exactly this value.
const ODD: Sections = { ingredientsPoints: 7, personPoints: 11, teaNamePoints: 13, teaTypePoints: 17, timePoints: 19 };
const ODD_TOTAL = 7 + 11 + 13 + 17 + 19;
const NO_SECTIONS: Sections = {
  ingredientsPoints: null,
  personPoints: null,
  teaNamePoints: null,
  teaTypePoints: null,
  timePoints: null,
};

// The seed's 2025 edition is active with five days: day 1 is Deinos's «Ruta del desierto», a rooibos with apple and
// lemon; its tea comes out on 1 December at 20:00 and the names on 5 December at 20:00. Ñita takes part and does
// not hold day 1. Only Date is faked: the database driver keeps its real timers. Madrid is UTC+1 in December.
// Time points: 200 until 10:59, 20 fewer each hour after (100 at 15:00), none from 20:00.
// Guessed ingredients score nothing today: the scoring compares the tea's ingredient names with the guessed ids.
// The ids are still stored. Known bug, left to the ingredients work; these cases expect it until then.
const INGREDIENT_POINTS = 0;
const DEINO_POINTS = calculatePersonNameScore("Deinos", "Deino");
const SONY_POINTS = calculatePersonNameScore("Deinos", "Sony");

describe("submitTeaGuess stores the points of each section", () => {
  let nita: User;
  let day1: Day;
  let apple: TeaIngredient;
  let lemon: TeaIngredient;
  let cinnamon: TeaIngredient;
  let pinned: Set<string>;

  beforeEach(async () => {
    nita = await prisma.user.findFirstOrThrow({ where: { username: "Ñita" } });
    day1 = await prisma.day.findFirstOrThrow({ where: { dayNumber: 1, year: 2025 } });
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
    createdAt = "2025-12-01T08:00:00+01:00",
    ingredients = [],
    personName = null,
    points,
    sections,
    teaName = null,
    teaType = null,
  }: {
    createdAt?: string;
    ingredients?: TeaIngredient[];
    personName?: null | string;
    points: number;
    sections: Sections;
    teaName?: null | string;
    teaType?: null | TeaType;
  }) {
    const row = await prisma.teaGuess.create({
      data: {
        createdAt: new Date(createdAt),
        dayId: day1.id,
        guessedIngredients: { connect: ingredients.map(({ id }) => ({ id })) },
        guessedPersonName: personName,
        guessedTeaName: teaName,
        guessedTeaType: teaType,
        points,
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
      ingredientsPoints: row.ingredientsPoints,
      personName: row.guessedPersonName,
      personPoints: row.personPoints,
      points: row.points,
      teaName: row.guessedTeaName,
      teaNamePoints: row.teaNamePoints,
      teaType: row.guessedTeaType,
      teaTypePoints: row.teaTypePoints,
      timePoints: row.timePoints,
    }));
  }

  async function lastRow() {
    const rows = await storedRows();
    return rows[rows.length - 1];
  }

  /** The day's tea, guessed exactly; built per test because the ingredients are read in beforeEach. */
  function previousTea() {
    return { ingredients: [apple, lemon], teaName: "Ruta del desierto", teaType: TeaType.ROOIBOS };
  }

  describe("a first guess", () => {
    it("is scored now, section by section, with the total in points", async () => {
      await guessAt("2025-12-01T10:30:00+01:00", {
        ingredients: [apple.id, lemon.id],
        personName: "Deino",
        teaName: "Ruta del desierto",
        teaType: TeaType.ROOIBOS,
      });

      expect(await storedRows()).toEqual([
        {
          ingredients: [apple.id, lemon.id].sort(),
          ingredientsPoints: INGREDIENT_POINTS,
          personName: "Deino",
          personPoints: DEINO_POINTS,
          points: 200 + 200 + INGREDIENT_POINTS + 200 + DEINO_POINTS,
          teaName: "Ruta del desierto",
          teaNamePoints: 200,
          teaType: TeaType.ROOIBOS,
          teaTypePoints: 200,
          timePoints: 200,
        },
      ]);
    });

    it("gives whole time points by the hour", async () => {
      await guessAt("2025-12-01T15:45:00+01:00", { teaType: TeaType.ROOIBOS });

      expect(await lastRow()).toMatchObject({ points: 300, teaTypePoints: 200, timePoints: 100 });
    });

    it("gives no time points to a person-only guess, even in the morning", async () => {
      await guessAt("2025-12-01T09:00:00+01:00", { personName: "Deinos" });

      expect(await storedRows()).toEqual([
        {
          ingredients: [],
          ingredientsPoints: 0,
          personName: "Deinos",
          personPoints: 200,
          points: 200,
          teaName: null,
          teaNamePoints: 0,
          teaType: null,
          teaTypePoints: 0,
          timePoints: 0,
        },
      ]);
    });
  });

  describe("a later attempt starts from the latest one", () => {
    it("keeps the points of every unchanged section exactly and rescores only the person", async () => {
      await storePrevious({ ...previousTea(), personName: "Sony", points: ODD_TOTAL, sections: ODD });

      // After the tea reveal: the tea may no longer be guessed, but it is not changing.
      await guessAt("2025-12-01T21:00:00+01:00", { personName: "Deinos" });

      const rows = await storedRows();
      expect(rows).toHaveLength(2);
      expect(rows[1]).toEqual({
        ingredients: [apple.id, lemon.id].sort(),
        ingredientsPoints: 7,
        personName: "Deinos",
        personPoints: 200,
        points: 7 + 200 + 13 + 17 + 19,
        teaName: "Ruta del desierto",
        teaNamePoints: 13,
        teaType: TeaType.ROOIBOS,
        teaTypePoints: 17,
        timePoints: 19,
      });
    });

    it("treats tea fields resent as they were like fields left empty, ingredients in any order", async () => {
      await storePrevious({ ...previousTea(), personName: "Sony", points: ODD_TOTAL, sections: ODD });

      await guessAt("2025-12-01T21:00:00+01:00", {
        ingredients: [lemon.id, apple.id],
        personName: "Deinos",
        teaName: "Ruta del desierto",
        teaType: TeaType.ROOIBOS,
      });

      expect(await lastRow()).toMatchObject({
        ingredientsPoints: 7,
        personPoints: 200,
        points: 7 + 200 + 13 + 17 + 19,
        teaNamePoints: 13,
        teaTypePoints: 17,
        timePoints: 19,
      });
    });

    it("starts from the latest attempt, not an earlier one", async () => {
      await storePrevious({
        createdAt: "2025-12-01T08:00:00+01:00",
        personName: "Sony",
        points: 500,
        sections: {
          ingredientsPoints: 100,
          personPoints: 100,
          teaNamePoints: 100,
          teaTypePoints: 100,
          timePoints: 100,
        },
        teaName: "Chai",
        teaType: TeaType.BLACK,
      });
      await storePrevious({
        ...previousTea(),
        createdAt: "2025-12-01T09:00:00+01:00",
        personName: "Sony",
        points: ODD_TOTAL,
        sections: ODD,
      });

      await guessAt("2025-12-01T21:00:00+01:00", { personName: "Deinos" });

      expect(await lastRow()).toMatchObject({
        ingredients: [apple.id, lemon.id].sort(),
        personName: "Deinos",
        points: 7 + 200 + 13 + 17 + 19,
        teaName: "Ruta del desierto",
        teaType: TeaType.ROOIBOS,
      });
    });

    it("rescores a changed tea type and the time now, keeping the other sections", async () => {
      await storePrevious({ ...previousTea(), personName: "Sony", points: ODD_TOTAL, sections: ODD });

      await guessAt("2025-12-01T15:00:00+01:00", { teaType: TeaType.BLACK });

      expect(await lastRow()).toEqual({
        ingredients: [apple.id, lemon.id].sort(),
        ingredientsPoints: 7,
        personName: "Sony",
        personPoints: 11,
        points: 7 + 11 + 13 + 0 + 100,
        teaName: "Ruta del desierto",
        teaNamePoints: 13,
        teaType: TeaType.BLACK,
        teaTypePoints: 0,
        timePoints: 100,
      });
    });

    it("rescores a changed tea name and the time now, keeping the other sections", async () => {
      await storePrevious({
        ingredients: [apple],
        personName: "Sony",
        points: ODD_TOTAL,
        sections: ODD,
        teaName: "Chai",
        teaType: TeaType.ROOIBOS,
      });

      await guessAt("2025-12-01T17:00:00+01:00", { teaName: "Ruta del desierto" });

      expect(await lastRow()).toEqual({
        ingredients: [apple.id],
        ingredientsPoints: 7,
        personName: "Sony",
        personPoints: 11,
        points: 7 + 11 + 200 + 17 + 60,
        teaName: "Ruta del desierto",
        teaNamePoints: 200,
        teaType: TeaType.ROOIBOS,
        teaTypePoints: 17,
        timePoints: 60,
      });
    });

    it("rescores changed ingredients, compared as a set, and the time now", async () => {
      await storePrevious({ ...previousTea(), personName: "Sony", points: ODD_TOTAL, sections: ODD });

      await guessAt("2025-12-01T12:00:00+01:00", { ingredients: [apple.id, cinnamon.id] });

      expect(await lastRow()).toEqual({
        ingredients: [apple.id, cinnamon.id].sort(),
        ingredientsPoints: INGREDIENT_POINTS,
        personName: "Sony",
        personPoints: 11,
        points: INGREDIENT_POINTS + 11 + 13 + 17 + 160,
        teaName: "Ruta del desierto",
        teaNamePoints: 13,
        teaType: TeaType.ROOIBOS,
        teaTypePoints: 17,
        timePoints: 160,
      });
    });

    it("rescores both the tea and the person when both change", async () => {
      await storePrevious({ ...previousTea(), personName: "Sony", points: ODD_TOTAL, sections: ODD });

      await guessAt("2025-12-01T10:00:00+01:00", { personName: "Deino", teaType: TeaType.GREEN });

      expect(await lastRow()).toMatchObject({
        ingredientsPoints: 7,
        personPoints: DEINO_POINTS,
        points: 7 + DEINO_POINTS + 13 + 0 + 200,
        teaNamePoints: 13,
        teaTypePoints: 0,
        timePoints: 200,
      });
    });

    it("adds time points once a person-only guess gets a tea part, and keeps them for a later person", async () => {
      await guessAt("2025-12-01T09:00:00+01:00", { personName: "Sony" });
      await guessAt("2025-12-01T15:00:00+01:00", { teaName: "Ruta del desierto" });
      await guessAt("2025-12-01T21:00:00+01:00", { personName: "Deinos" });

      const rows = await storedRows();
      expect(
        rows.map(({ personPoints, points, teaNamePoints, timePoints }) => ({
          personPoints,
          points,
          teaNamePoints,
          timePoints,
        })),
      ).toEqual([
        { personPoints: SONY_POINTS, points: SONY_POINTS, teaNamePoints: 0, timePoints: 0 },
        { personPoints: SONY_POINTS, points: 300 + SONY_POINTS, teaNamePoints: 200, timePoints: 100 },
        { personPoints: 200, points: 500, teaNamePoints: 200, timePoints: 100 },
      ]);
      expect(rows[2]).toMatchObject({ personName: "Deinos", teaName: "Ruta del desierto" });
    });

    it("keeps a person-only guess at no time points when only the person changes", async () => {
      await storePrevious({
        personName: "Sony",
        points: 11,
        sections: { ingredientsPoints: 0, personPoints: 11, teaNamePoints: 0, teaTypePoints: 0, timePoints: 0 },
      });

      await guessAt("2025-12-01T09:00:00+01:00", { personName: "Deinos" });

      expect(await lastRow()).toMatchObject({ personPoints: 200, points: 200, timePoints: 0 });
    });

    it("leaves the earlier rows as they were", async () => {
      const previous = await storePrevious({ ...previousTea(), personName: "Sony", points: ODD_TOTAL, sections: ODD });

      await guessAt("2025-12-01T21:00:00+01:00", { personName: "Deinos" });

      expect(await prisma.teaGuess.findUniqueOrThrow({ where: { id: previous.id } })).toMatchObject({
        guessedPersonName: "Sony",
        points: ODD_TOTAL,
        ...ODD,
      });
    });
  });

  describe("a row from before the sections", () => {
    it("gets every section rescored now", async () => {
      await storePrevious({ ...previousTea(), personName: "Sony", points: 999, sections: NO_SECTIONS });

      await guessAt("2025-12-01T10:00:00+01:00", { personName: "Deino" });

      expect(await lastRow()).toEqual({
        ingredients: [apple.id, lemon.id].sort(),
        ingredientsPoints: INGREDIENT_POINTS,
        personName: "Deino",
        personPoints: DEINO_POINTS,
        points: 200 + 200 + INGREDIENT_POINTS + 200 + DEINO_POINTS,
        teaName: "Ruta del desierto",
        teaNamePoints: 200,
        teaType: TeaType.ROOIBOS,
        teaTypePoints: 200,
        timePoints: 200,
      });
    });

    it("gives no time points when it had no tea part", async () => {
      await storePrevious({ personName: "Sony", points: 999, sections: NO_SECTIONS });

      await guessAt("2025-12-01T09:00:00+01:00", { personName: "Deinos" });

      expect(await lastRow()).toMatchObject({
        ingredientsPoints: 0,
        personPoints: 200,
        points: 200,
        teaNamePoints: 0,
        teaTypePoints: 0,
        timePoints: 0,
      });
    });
  });

  describe("refused attempts store nothing", () => {
    it("refuses an attempt that changes nothing", async () => {
      await storePrevious({ ...previousTea(), personName: "Sony", points: ODD_TOTAL, sections: ODD });
      vi.spyOn(console, "warn").mockImplementation(() => {});

      const result = await attemptAt("2025-12-01T12:00:00+01:00", {
        ingredients: [lemon.id, apple.id],
        personName: "Sony",
        teaName: "Ruta del desierto",
        teaType: TeaType.ROOIBOS,
      });

      expect(result).toMatchObject({ message: "No has cambiado nada.", success: false });
      expect(await storedRows()).toHaveLength(1);
    });

    it("refuses a changed tea after the tea reveal with today's message", async () => {
      await storePrevious({ ...previousTea(), personName: "Sony", points: ODD_TOTAL, sections: ODD });

      const result = await attemptAt("2025-12-01T21:00:00+01:00", { personName: "Deinos", teaName: "Chai" });

      expect(result).toMatchObject({ message: "No puedes adivinar el té de este día", success: false });
      expect(await storedRows()).toHaveLength(1);
    });

    it("refuses a changed person after the names are out with today's message", async () => {
      await storePrevious({ ...previousTea(), personName: "Sony", points: ODD_TOTAL, sections: ODD });

      const result = await attemptAt("2025-12-06T10:00:00+01:00", { personName: "Deinos" });

      expect(result).toMatchObject({ message: "No puedes adivinar la persona de este día", success: false });
      expect(await storedRows()).toHaveLength(1);
    });
  });

  describe("the rankings read the stored sections", () => {
    it("leave the person's points out until the names are revealed, then add them", async () => {
      await guessAt("2025-12-01T10:00:00+01:00", {
        ingredients: [apple.id, lemon.id],
        teaName: "Ruta del desierto",
        teaType: TeaType.ROOIBOS,
      });
      await guessAt("2025-12-01T21:00:00+01:00", { personName: "Deinos" });
      const full = 200 + 200 + INGREDIENT_POINTS + 200 + 200;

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
