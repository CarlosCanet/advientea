import { beforeEach, describe, expect, it } from "vitest";

import { Day, User } from "@/generated/prisma/client";
import { createTeaGuess, getAllGuesses, getLastGuess } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import { GuessScore } from "@/lib/tea-guess-scoring";
import { TeaGuessFormData } from "@/lib/types";

describe("Dal tea guess", async () => {
  let testUser: User;
  let testDay1: Day;
  let testDay2: Day;
  let guessComplete1: TeaGuessFormData;
  let guessComplete2: TeaGuessFormData;
  let guessOnlyTeaName: TeaGuessFormData;
  let guessOnlyTeaType: TeaGuessFormData;
  let guessOnlyUsername: TeaGuessFormData;
  let guessOnlyIngredients: TeaGuessFormData;
  // Odd values per section, so each column is told apart from the others.
  const TEST_SCORE: GuessScore = { ingredients: 3, person: 5, teaName: 7, teaType: 11, time: 13, total: 39 };

  beforeEach(async () => {
    const participationRecord1 = await prisma.participation.findFirstOrThrow({
      include: { day: true, tea: { include: { ingredients: true } }, user: true },
      where: { tea: { isNot: null }, user: { isNot: null } },
    });
    const participationRecord2 = await prisma.participation.findFirstOrThrow({
      include: { day: true, tea: { include: { ingredients: true } }, user: true },
      where: { id: { not: participationRecord1.id }, tea: { isNot: null }, user: null },
    });
    const ownerDay1 = participationRecord1.user;
    testUser = await prisma.user.findFirstOrThrow({ where: { id: { not: ownerDay1!.id } } });
    if (!participationRecord1.day || !participationRecord2.day)
      throw new Error("DB test seed has participations without a day");
    testDay1 = participationRecord1.day;
    testDay2 = participationRecord2.day;
    if (!participationRecord1.tea) throw new Error("DB test seed has no valid teas");
    if (!participationRecord2.tea) throw new Error("DB test seed has no valid teas");
    const tea1 = participationRecord1.tea;
    const tea2 = participationRecord2.tea;
    guessComplete1 = {
      ingredients: tea1.ingredients.map((ingredient) => ingredient.id),
      personName: ownerDay1?.username ?? "",
      teaName: tea1?.name,
      teaType: tea1?.teaType,
    };
    guessComplete2 = {
      ingredients: tea2.ingredients.map((ingredient) => ingredient.id),
      personName: participationRecord2.guestName!,
      teaName: tea2?.name,
      teaType: tea2?.teaType,
    };
    guessOnlyTeaName = {
      teaName: tea2?.name,
    };
    guessOnlyTeaType = {
      teaType: tea2?.teaType,
    };
    guessOnlyUsername = {
      personName: ownerDay1?.username,
    };
    guessOnlyIngredients = {
      ingredients: tea1.ingredients.map((ingredient) => ingredient.id),
    };
  });

  it("should create a guess correctly", async () => {
    const result1 = await createTeaGuess(testUser.id, testDay1.id, guessComplete1, TEST_SCORE);
    const result2 = await createTeaGuess(testUser.id, testDay2.id, guessComplete2, TEST_SCORE);
    const result3 = await createTeaGuess(testUser.id, testDay2.id, guessOnlyTeaName, TEST_SCORE);
    const result4 = await createTeaGuess(testUser.id, testDay2.id, guessOnlyTeaType, TEST_SCORE);
    const result5 = await createTeaGuess(testUser.id, testDay1.id, guessOnlyUsername, TEST_SCORE);
    const result6 = await createTeaGuess(testUser.id, testDay2.id, guessOnlyIngredients, TEST_SCORE);
    expect(result1).toBeDefined();
    expect(result1?.userId).toBe(testUser.id);
    expect(result1?.dayId).toBe(testDay1.id);
    expect(result1?.guessedPersonName).toBe(guessComplete1.personName);
    expect(result1?.guessedTeaName).toBe(guessComplete1.teaName);
    expect(result1?.guessedTeaType).toBe(guessComplete1.teaType);
    const resultIngredients1 = result1?.guessedIngredients.map((ingredient) => ingredient.id).sort();
    expect(resultIngredients1).toEqual(guessComplete1.ingredients?.sort());

    expect(result2).toBeDefined();
    expect(result2?.userId).toBe(testUser.id);
    expect(result2?.dayId).toBe(testDay2.id);
    expect(result2?.guessedPersonName).toBe(guessComplete2.personName);
    expect(result2?.guessedTeaName).toBe(guessComplete2.teaName);
    expect(result2?.guessedTeaType).toBe(guessComplete2.teaType);
    const resultIngredients2 = result2?.guessedIngredients.map((ingredient) => ingredient.id).sort();
    expect(resultIngredients2).toEqual(guessComplete2.ingredients?.sort());

    expect(result3).toBeDefined();
    expect(result3?.userId).toBe(testUser.id);
    expect(result3?.dayId).toBe(testDay2.id);
    expect(result3?.guessedTeaName).toBe(guessOnlyTeaName.teaName);
    expect(result3?.guessedPersonName).toBeNull();
    expect(result3?.guessedTeaType).toBeNull();
    expect(result3?.guessedIngredients).toEqual([]);

    expect(result4).toBeDefined();
    expect(result4?.userId).toBe(testUser.id);
    expect(result4?.dayId).toBe(testDay2.id);
    expect(result4?.guessedTeaType).toBe(guessOnlyTeaType.teaType);
    expect(result4?.guessedPersonName).toBeNull();
    expect(result4?.guessedTeaName).toBeNull();
    expect(result4?.guessedIngredients).toEqual([]);

    expect(result5).toBeDefined();
    expect(result5?.userId).toBe(testUser.id);
    expect(result5?.dayId).toBe(testDay1.id);
    expect(result5?.guessedPersonName).toBe(guessOnlyUsername.personName);
    expect(result5?.guessedTeaType).toBeNull();
    expect(result5?.guessedTeaName).toBeNull();
    expect(result5?.guessedIngredients).toEqual([]);

    expect(result6).toBeDefined();
    expect(result6?.userId).toBe(testUser.id);
    expect(result6?.dayId).toBe(testDay2.id);
    expect(result6?.guessedPersonName).toBeNull();
    expect(result6?.guessedTeaName).toBeNull();
    expect(result6?.guessedTeaType).toBeNull();
    const resultIngredients7 = result6?.guessedIngredients.map((ingredient) => ingredient.id).sort();
    expect(resultIngredients7).toEqual(guessOnlyIngredients.ingredients?.sort());
  });

  it("should return null when creating a guess for a day that doesn't exist", async () => {
    const day0Id = "random-cuid";
    const dayRecord1 = await prisma.day.findFirst({ where: { id: day0Id } });
    const result1 = await createTeaGuess(testUser.id, day0Id, guessComplete1, TEST_SCORE);

    expect(dayRecord1).toBeNull();
    expect(result1).toBeNull();
  });

  it("should retrieve the last guess correctly", async () => {
    await createTeaGuess(testUser.id, testDay1.id, guessComplete1, TEST_SCORE);
    await new Promise((resolve) => setTimeout(resolve, 500));
    await createTeaGuess(testUser.id, testDay1.id, guessComplete2, TEST_SCORE);

    const result = await getLastGuess(testUser.id, testDay1.id);
    expect(result).toBeDefined();
    expect(result?.userId).toBe(testUser.id);
    expect(result?.dayId).toBe(testDay1.id);
    expect(result?.guessedPersonName).toBe(guessComplete2.personName);
    expect(result?.guessedTeaName).toBe(guessComplete2.teaName);
    expect(result?.guessedTeaType).toBe(guessComplete2.teaType);
    const resultIngredients = result?.guessedIngredients.map((ingredient) => ingredient.id).sort();
    expect(resultIngredients).toEqual(guessComplete2.ingredients?.sort());
    // Better way to check arrays
    expect(result?.guessedIngredients.map((i) => i.id)).toEqual(expect.arrayContaining(guessComplete2.ingredients!));
    expect(result?.guessedIngredients).toHaveLength(guessComplete2.ingredients!.length);
  });

  it("stores each section and the total", async () => {
    const created = await createTeaGuess(testUser.id, testDay1.id, guessComplete1, TEST_SCORE);

    const row = await prisma.teaGuess.findUniqueOrThrow({ where: { id: created!.id } });
    expect(row).toMatchObject({
      ingredientsPoints: 3,
      personPoints: 5,
      points: 39,
      teaNamePoints: 7,
      teaTypePoints: 11,
      timePoints: 13,
    });
  });

  it("returns the section columns with the last guess", async () => {
    const older = await createTeaGuess(testUser.id, testDay1.id, guessComplete1, TEST_SCORE);
    const newer = await createTeaGuess(testUser.id, testDay1.id, guessOnlyUsername, {
      ingredients: 0,
      person: 200,
      teaName: 0,
      teaType: 0,
      time: 0,
      total: 200,
    });
    await prisma.teaGuess.update({
      data: { createdAt: new Date("2025-12-01T09:00:00+01:00") },
      where: { id: older!.id },
    });
    await prisma.teaGuess.update({
      data: { createdAt: new Date("2025-12-01T10:00:00+01:00") },
      where: { id: newer!.id },
    });

    const result = await getLastGuess(testUser.id, testDay1.id);

    expect(result).toMatchObject({
      guessedPersonName: guessOnlyUsername.personName,
      id: newer!.id,
      ingredientsPoints: 0,
      personPoints: 200,
      points: 200,
      teaNamePoints: 0,
      teaTypePoints: 0,
      timePoints: 0,
    });
  });

  it("returns null sections with the last guess of a row from before them", async () => {
    const legacy = await prisma.teaGuess.create({
      data: { dayId: testDay1.id, guessedTeaName: "Té de 2025", points: 640, userId: testUser.id },
    });

    const result = await getLastGuess(testUser.id, testDay1.id);

    expect(result).toMatchObject({
      id: legacy.id,
      ingredientsPoints: null,
      personPoints: null,
      points: 640,
      teaNamePoints: null,
      teaTypePoints: null,
      timePoints: null,
    });
  });

  it("should retrieve all guesses correctly", async () => {
    const result1 = await createTeaGuess(testUser.id, testDay1.id, guessComplete1, TEST_SCORE);
    await new Promise((resolve) => setTimeout(resolve, 500));
    const result2 = await createTeaGuess(testUser.id, testDay1.id, guessComplete2, TEST_SCORE);
    await new Promise((resolve) => setTimeout(resolve, 200));
    const result3 = await createTeaGuess(testUser.id, testDay1.id, guessOnlyIngredients, TEST_SCORE);

    const resultGuesses = await getAllGuesses(testUser.id, testDay1.id);
    expect(resultGuesses).toHaveLength(3);
    expect(result1).toBeDefined();
    expect(resultGuesses[2].id).toEqual(result1?.id);
    expect(result2).toBeDefined();
    expect(resultGuesses[1].id).toEqual(result2?.id);
    expect(result3).toBeDefined();
    expect(resultGuesses[0].id).toEqual(result3?.id);
  });
});
