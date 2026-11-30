import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Day, Participation, TeaGuess, TeaIngredient, TeaType, User } from "@/generated/prisma/client";
import { EditionStatus } from "@/generated/prisma/enums";
import { rescoreDayGuessesInTransaction } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import { calculateGuessScore } from "@/lib/tea-guess-scoring";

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

// The seed gives day 1 of 2025 to Deinos: «Ruta del desierto», a rooibos with apple and lemon. Day 2 is the guest's
// «Pakistaní»; day 3 is Ñita's and has no tea. Madrid is UTC+1 in December. A tea section weighs its full points
// until 12:59, 140/200 from 13:00, 80/200 from 18:00 and nothing from 20:00; time points = floor(Σ points × weight /
// 600). Only Date is faked, at 21:00, so a rescore that read the clock would give no time points.
describe("rescoreDayGuessesInTransaction", () => {
  let nita: User;
  let sony: User;
  let miko: User;
  let day1: Day;
  let day2: Day;
  let day3: Day;
  let deinos: Participation;
  let sonyParticipation: Participation;
  let apple: TeaIngredient;
  let lemon: TeaIngredient;
  let cinnamon: TeaIngredient;

  beforeEach(async () => {
    nita = await prisma.user.findFirstOrThrow({ where: { username: "Ñita" } });
    sony = await prisma.user.findFirstOrThrow({ where: { username: "Sony" } });
    miko = await prisma.user.findFirstOrThrow({ where: { username: "mikoalilla" } });
    day1 = await prisma.day.findFirstOrThrow({ where: { dayNumber: 1, year: 2025 } });
    day2 = await prisma.day.findFirstOrThrow({ where: { dayNumber: 2, year: 2025 } });
    day3 = await prisma.day.findFirstOrThrow({ where: { dayNumber: 3, year: 2025 } });
    deinos = await prisma.participation.findFirstOrThrow({ where: { dayId: day1.id } });
    sonyParticipation = await prisma.participation.findFirstOrThrow({ where: { userId: sony.id, year: 2025 } });
    apple = await prisma.teaIngredient.findUniqueOrThrow({ where: { name: "Manzana" } });
    lemon = await prisma.teaIngredient.findUniqueOrThrow({ where: { name: "Limón" } });
    cinnamon = await prisma.teaIngredient.findUniqueOrThrow({ where: { name: "Canela" } });
    vi.stubEnv("ADVIENTEA_FAKE_NOW", "");
    vi.useFakeTimers({ now: new Date("2025-12-01T21:00:00+01:00"), toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  async function rescore(dayId: string) {
    return prisma.$transaction(async (tx) => rescoreDayGuessesInTransaction(tx, dayId));
  }

  /** Day 1's tea becomes a black tea with apple and cinnamon; its name and author stay. */
  async function changeDay1Tea() {
    await prisma.tea.update({
      data: { ingredients: { set: [{ id: apple.id }, { id: cinnamon.id }] }, teaType: TeaType.BLACK },
      where: { participationId: deinos.id },
    });
  }

  async function storeGuess({
    createdAt,
    day,
    ingredients = [],
    ingredientsAt = null,
    participationId = null,
    sections = ODD,
    teaName = null,
    teaNameAt = null,
    teaType = null,
    teaTypeAt = null,
    user,
  }: {
    createdAt: string;
    day: Day;
    ingredients?: TeaIngredient[];
    ingredientsAt?: null | string;
    participationId?: null | string;
    sections?: Sections;
    teaName?: null | string;
    teaNameAt?: null | string;
    teaType?: null | TeaType;
    teaTypeAt?: null | string;
    user: User;
  }) {
    return prisma.teaGuess.create({
      data: {
        createdAt: new Date(createdAt),
        dayId: day.id,
        guessedIngredients: { connect: ingredients.map(({ id }) => ({ id })) },
        guessedParticipationId: participationId,
        guessedTeaName: teaName,
        guessedTeaType: teaType,
        ingredientsAnsweredAt: ingredientsAt ? new Date(ingredientsAt) : null,
        teaNameAnsweredAt: teaNameAt ? new Date(teaNameAt) : null,
        teaTypeAnsweredAt: teaTypeAt ? new Date(teaTypeAt) : null,
        userId: user.id,
        ...sections,
      },
    });
  }

  /** Ñita's first try: the old tea exactly, and the right author, all at 08:00. */
  function storeOldTeaGuess() {
    return storeGuess({
      createdAt: "2025-12-01T08:00:00+01:00",
      day: day1,
      ingredients: [apple, lemon],
      ingredientsAt: "2025-12-01T08:00:00+01:00",
      participationId: deinos.id,
      teaName: "Ruta del desierto",
      teaNameAt: "2025-12-01T08:00:00+01:00",
      teaType: TeaType.ROOIBOS,
      teaTypeAt: "2025-12-01T08:00:00+01:00",
      user: nita,
    });
  }

  /** Ñita's latest try: half the name at 08:00, black at 14:00, apple and cinnamon at 19:00, and Sony as the author. */
  function storeNewTeaGuess() {
    return storeGuess({
      createdAt: "2025-12-01T19:00:00+01:00",
      day: day1,
      ingredients: [apple, cinnamon],
      ingredientsAt: "2025-12-01T19:00:00+01:00",
      participationId: sonyParticipation.id,
      teaName: "Desierto",
      teaNameAt: "2025-12-01T08:00:00+01:00",
      teaType: TeaType.BLACK,
      teaTypeAt: "2025-12-01T14:00:00+01:00",
      user: nita,
    });
  }

  /** Sony guessed only the author, right. */
  function storeAuthorOnlyGuess() {
    return storeGuess({
      createdAt: "2025-12-01T09:00:00+01:00",
      day: day1,
      participationId: deinos.id,
      user: sony,
    });
  }

  /** A row from before the sections: only the total and the free-text person. */
  function storeLegacyGuess(day: Day) {
    return prisma.teaGuess.create({
      data: {
        createdAt: new Date("2025-12-01T10:00:00+01:00"),
        dayId: day.id,
        guessedPersonName: "Deinos",
        guessedTeaName: "Ruta del desierto",
        guessedTeaType: TeaType.ROOIBOS,
        points: 640,
        userId: miko.id,
      },
    });
  }

  async function rowOf(id: string) {
    return prisma.teaGuess.findUniqueOrThrow({ include: { guessedIngredients: true }, where: { id } });
  }

  function sectionsOf(row: TeaGuess): Sections {
    const { ingredientsPoints, personPoints, points, teaNamePoints, teaTypePoints, timePoints } = row;
    return { ingredientsPoints, personPoints, points, teaNamePoints, teaTypePoints, timePoints };
  }

  it("rescores only each user's latest row of the day against the changed tea, and counts the rows it updated", async () => {
    const oldTry = await storeOldTeaGuess();
    const newTry = await storeNewTeaGuess();
    const authorOnly = await storeAuthorOnlyGuess();
    const oldTryBefore = await rowOf(oldTry.id);
    await changeDay1Tea();

    const updated = await rescore(day1.id);

    expect(updated).toBe(2);
    // Name 1 word of 2, 125; black 100; the ingredients exactly, 250; Sony is not the author, 0;
    // time floor((125 × 200 + 100 × 140 + 250 × 80) / 600) = 98.
    expect(sectionsOf(await rowOf(newTry.id))).toEqual({
      ingredientsPoints: 250,
      personPoints: 0,
      points: 573,
      teaNamePoints: 125,
      teaTypePoints: 100,
      timePoints: 98,
    });
    expect(sectionsOf(await rowOf(authorOnly.id))).toEqual({
      ingredientsPoints: 0,
      personPoints: 200,
      points: 200,
      teaNamePoints: 0,
      teaTypePoints: 0,
      timePoints: 0,
    });
    // Ñita's earlier try is not the one the rankings count: it keeps its odd points and is not even written.
    expect(await rowOf(oldTry.id)).toEqual(oldTryBefore);
  });

  it("finds the latest row by when it was answered, not by the order the rows were stored in", async () => {
    const newTry = await storeNewTeaGuess();
    const oldTry = await storeOldTeaGuess();
    const oldTryBefore = await rowOf(oldTry.id);
    await changeDay1Tea();

    const updated = await rescore(day1.id);

    expect(updated).toBe(1);
    expect(sectionsOf(await rowOf(newTry.id))).toMatchObject({ points: 573 });
    expect(await rowOf(oldTry.id)).toEqual(oldTryBefore);
  });

  it("gives every rescored row the total calculateGuessScore gives its stored answers", async () => {
    await storeOldTeaGuess();
    const rows = [await storeNewTeaGuess(), await storeAuthorOnlyGuess()];
    await changeDay1Tea();

    await rescore(day1.id);

    const tea = await prisma.tea.findUniqueOrThrow({
      include: { ingredients: true },
      where: { participationId: deinos.id },
    });
    const answer = {
      authorParticipationId: deinos.id,
      ingredientIds: tea.ingredients.map(({ id }) => id),
      teaName: tea.name,
      teaType: tea.teaType,
    };
    for (const { id } of rows) {
      const row = await rowOf(id);
      const score = calculateGuessScore(answer, {
        ingredientIds: row.guessedIngredients.map((ingredient) => ingredient.id),
        ingredientsAnsweredAt: row.ingredientsAnsweredAt,
        participationId: row.guessedParticipationId ?? undefined,
        teaName: row.guessedTeaName ?? undefined,
        teaNameAnsweredAt: row.teaNameAnsweredAt,
        teaType: row.guessedTeaType ?? undefined,
        teaTypeAnsweredAt: row.teaTypeAnsweredAt,
      });
      expect(sectionsOf(row)).toEqual({
        ingredientsPoints: score.ingredients,
        personPoints: score.person,
        points: score.total,
        teaNamePoints: score.teaName,
        teaTypePoints: score.teaType,
        timePoints: score.time,
      });
    }
  });

  it("leaves every stored answer and answer time as it was", async () => {
    const rows = [await storeOldTeaGuess(), await storeNewTeaGuess(), await storeAuthorOnlyGuess()];
    const before = await Promise.all(rows.map(({ id }) => rowOf(id)));
    await changeDay1Tea();

    await rescore(day1.id);

    const after = await Promise.all(rows.map(({ id }) => rowOf(id)));
    const answersOf = (row: (typeof after)[number]) => ({
      createdAt: row.createdAt,
      dayId: row.dayId,
      guessedIngredients: row.guessedIngredients.map(({ id }) => id).toSorted(),
      guessedParticipationId: row.guessedParticipationId,
      guessedPersonName: row.guessedPersonName,
      guessedTeaName: row.guessedTeaName,
      guessedTeaType: row.guessedTeaType,
      ingredientsAnsweredAt: row.ingredientsAnsweredAt,
      teaNameAnsweredAt: row.teaNameAnsweredAt,
      teaTypeAnsweredAt: row.teaTypeAnsweredAt,
      userId: row.userId,
    });
    expect(after.map(answersOf)).toEqual(before.map(answersOf));
  });

  it("leaves a row without sections alone and does not count it", async () => {
    const legacy = await storeLegacyGuess(day1);
    await storeAuthorOnlyGuess();
    const before = await rowOf(legacy.id);
    await changeDay1Tea();

    const updated = await rescore(day1.id);

    expect(updated).toBe(1);
    expect(await rowOf(legacy.id)).toEqual(before);
  });

  it("leaves a user alone when their latest row of the day is from before the sections", async () => {
    const withSections = await storeGuess({
      createdAt: "2025-12-01T08:00:00+01:00",
      day: day1,
      participationId: deinos.id,
      user: miko,
    });
    const legacy = await storeLegacyGuess(day1);
    await storeAuthorOnlyGuess();
    const before = [await rowOf(withSections.id), await rowOf(legacy.id)];
    await changeDay1Tea();

    const updated = await rescore(day1.id);

    expect(updated).toBe(1);
    expect([await rowOf(withSections.id), await rowOf(legacy.id)]).toEqual(before);
  });

  it("leaves the rows of other days alone", async () => {
    const otherDay = await storeGuess({
      createdAt: "2025-12-02T08:00:00+01:00",
      day: day2,
      participationId: deinos.id,
      teaName: "Pakistaní",
      teaNameAt: "2025-12-02T08:00:00+01:00",
      user: nita,
    });
    await storeAuthorOnlyGuess();
    const before = await rowOf(otherDay.id);
    await changeDay1Tea();

    const updated = await rescore(day1.id);

    expect(updated).toBe(1);
    expect(await rowOf(otherDay.id)).toEqual(before);
  });

  it("does nothing and returns 0 on a day of an archived edition", async () => {
    const rows = [await storeOldTeaGuess(), await storeNewTeaGuess(), await storeAuthorOnlyGuess()];
    await changeDay1Tea();
    await prisma.edition.update({ data: { status: EditionStatus.ARCHIVED }, where: { year: 2025 } });
    const before = await Promise.all(rows.map(({ id }) => rowOf(id)));

    const updated = await rescore(day1.id);

    expect(updated).toBe(0);
    expect(await Promise.all(rows.map(({ id }) => rowOf(id)))).toEqual(before);
  });

  it("does nothing and returns 0 on a day without a tea", async () => {
    const row = await storeGuess({
      createdAt: "2025-12-03T08:00:00+01:00",
      day: day3,
      teaName: "Ruta del desierto",
      teaNameAt: "2025-12-03T08:00:00+01:00",
      user: sony,
    });
    const before = await rowOf(row.id);

    const updated = await rescore(day3.id);

    expect(updated).toBe(0);
    expect(await rowOf(row.id)).toEqual(before);
  });
});
