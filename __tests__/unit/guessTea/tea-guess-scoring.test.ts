import { describe, expect, it } from "vitest";

import { TeaType } from "@/generated/prisma/enums";
import {
  calculateDailyScore,
  calculateGuessScore,
  calculateIngredientsScore,
  calculatePersonNameScore,
  calculateTeaNameScore,
  calculateTeaTypeScore,
  calculateTimeScore,
} from "@/lib/tea-guess-scoring";
import { TeaGuessFormData } from "@/lib/types";

describe("Tea guess scoring", () => {
  describe("TeaName scoring", () => {
    it("should give 200 points for exact match", () => {
      const result1 = calculateTeaNameScore("Té Pakistaní", "Té Pakistaní");
      const result2 = calculateTeaNameScore("Té Pakistaní", "Te Pakistani");
      const result3 = calculateTeaNameScore("Té Pakistaní", "Te paKistani");

      expect(result1).toBe(200);
      expect(result2).toBe(200);
      expect(result3).toBe(200);
    });

    it("should give 0 points for incredibly wrong answers", () => {
      const result1 = calculateTeaNameScore("Té Pakistaní", "Chai ruta del desierto con dulces frutos del bosque");
      const result2 = calculateTeaNameScore("Té Pakistaní", "Infusión de hierbas");
      const result3 = calculateTeaNameScore("Té Pakistaní", "Blanco de la pradera");
      const result4 = calculateTeaNameScore("Té Pakistaní", "Chai Pu-Ehr");

      expect(result1).toBe(0);
      expect(result2).toBe(0);
      expect(result3).toBe(0);
      expect(result4).toBe(0);
    });

    it("should give partial points for close matches", () => {
      const result1 = calculateTeaNameScore("Té Oolong con hierbas", "Té oolong");
      const result2 = calculateTeaNameScore("Té Oolong con hierbas", "Infusión de hierbas");
      expect(result1).toBe(85);
      expect(result2).toBe(104);
    });
  });

  describe("TeaType scoring", () => {
    it("should give 200 points for correct type", () => {
      const result1 = calculateTeaTypeScore(TeaType.BLACK, TeaType.BLACK);
      const result2 = calculateTeaTypeScore(TeaType.GREEN, TeaType.GREEN);
      const result3 = calculateTeaTypeScore(TeaType.OOLONG, TeaType.OOLONG);
      expect(result1).toBe(200);
      expect(result2).toBe(200);
      expect(result3).toBe(200);
    });

    it("should give 0 points for incorrect type", () => {
      const result1 = calculateTeaTypeScore(TeaType.BLACK, TeaType.GREEN);
      const result2 = calculateTeaTypeScore(TeaType.GREEN, TeaType.BLACK);
      const result3 = calculateTeaTypeScore(TeaType.OOLONG, TeaType.BLACK);
      expect(result1).toBe(0);
      expect(result2).toBe(0);
      expect(result3).toBe(0);
    });
  });

  describe("Person Name scoring", () => {
    it("should give 200 points for exact match", () => {
      const result1 = calculatePersonNameScore("Carlos", "Carlos");
      const result2 = calculatePersonNameScore("Ana", "ana");
      const result3 = calculatePersonNameScore("Ana", "aNa");

      expect(result1).toBe(200);
      expect(result2).toBe(200);
      expect(result3).toBe(200);
    });

    it("should give 0 points for incredibly wrong answers", () => {
      const result1 = calculatePersonNameScore("Carlos", "Eve");
      const result2 = calculatePersonNameScore("Ana", "Carlos");
      const result3 = calculatePersonNameScore("Ana", "miko");

      expect(result1).toBe(0);
      expect(result2).toBe(0);
      expect(result3).toBe(0);
    });

    it("should give partial points for close matches", () => {
      const result1 = calculatePersonNameScore("Carlos", "Carlota");
      const result2 = calculatePersonNameScore("Ana", "anita");
      expect(result1).toBe(133);
      expect(result2).toBe(66);
    });
  });

  describe("Tea ingredients scoring", () => {
    const ingredients1: Array<string> = ["Manzana", "Jengibre", "Limón", "Azahar"];
    const ingredients2: Array<string> = ["Manzana", "Jengibre", "Limón"];

    it("should give 200 points to guess all ingredients", () => {
      const result1 = calculateIngredientsScore(ingredients1, ["Manzana", "Azahar", "Limón", "Jengibre"]);
      const result2 = calculateIngredientsScore(ingredients1, ["Manzana", "Jengibre", "Limón", "Azahar"]);

      expect(result1).toBe(200);
      expect(result2).toBe(200);
    });

    it("should give 0 points to don't guess any ingredient", () => {
      const result1 = calculateIngredientsScore(ingredients1, ["Melocotón"]);
      const result2 = calculateIngredientsScore(ingredients1, ["Melocotón", "Naranja", "Pétalos de Rosa"]);
      const result3 = calculateIngredientsScore(ingredients1, ["Melocotón", "Naranja", "Pétalos de Rosa", "Jugo"]);

      expect(result1).toBe(0);
      expect(result2).toBe(0);
      expect(result3).toBe(0);
    });

    it("should give around half points to guess half the ingredients", () => {
      const result1 = calculateIngredientsScore(ingredients1, ["Manzana", "Limón"]);
      const result2 = calculateIngredientsScore(ingredients1, [
        "Melocotón",
        "Naranja",
        "Pétalos de Rosa",
        "Manzana",
        "Limón",
      ]);
      const result3 = calculateIngredientsScore(ingredients1, ["Melocotón", "Jugo", "Manzana", "Limón"]);
      const result4 = calculateIngredientsScore(ingredients2, ["Manzana"]);
      const result5 = calculateIngredientsScore(ingredients2, [
        "Melocotón",
        "Naranja",
        "Pétalos de Rosa",
        "Jugo",
        "Limón",
      ]);
      const result6 = calculateIngredientsScore(ingredients2, ["Melocotón", "Naranja", "Limón"]);
      expect(result1).toBe(100);
      expect(result2).toBe(100);
      expect(result3).toBe(100);
      expect(result4).toBe(66);
      expect(result5).toBe(66);
      expect(result6).toBe(66);
    });

    it("should give 0 points if there is no ingredients", () => {
      const result1 = calculateIngredientsScore([], []);
      expect(result1).toBe(0);
    });
  });

  describe("Daily score", () => {
    const originalTea: TeaGuessFormData = {
      ingredients: ["i1-id", "i2-id", "i3-id"],
      personName: "user1-id",
      teaName: "tea-name",
      teaType: TeaType.GREEN,
    };
    it("should give 1000 if you answer correctly every field and before 10:00 h", () => {
      const guess: TeaGuessFormData = {
        ingredients: ["i1-id", "i3-id", "i2-id"],
        personName: "user1-id",
        teaName: "tea-name",
        teaType: TeaType.GREEN,
      };
      const timestamp = new Date("2026-12-03T09:58:00+01:00"); // Madrid wall-clock time
      const result1 = calculateDailyScore(originalTea, guess, timestamp);
      const result2 = calculateDailyScore(originalTea, guess, timestamp);

      expect(result1).toBe(1000);
      expect(result2).toBe(1000);
    });

    it("should give 0 points if you answer everything wrong and after 20:00 h", () => {
      const guess: TeaGuessFormData = {
        ingredients: ["i4-id", "i5-id", "i6-id"],
        personName: "zsr1awbxM125Aczsr1awbxM125Ac",
        teaName: "zsr1awbxM125Ac",
        teaType: TeaType.BLACK,
      };
      const timestamp = new Date("2026-12-03T20:08:00+01:00"); // Madrid wall-clock time
      const result = calculateDailyScore(originalTea, guess, timestamp);
      expect(result).toBe(0);
    });

    it("should give partial points if you have mixed answers", () => {
      const guess: TeaGuessFormData = {
        ingredients: ["i4-id", "i5-id", "i6-id"],
        personName: "user1-id",
        teaName: "tea-name",
        teaType: TeaType.BLACK,
      };
      const timestamp = new Date("2026-12-03T15:00:00+01:00"); // Madrid wall-clock time
      const result1 = calculateDailyScore(originalTea, guess, timestamp);
      const result2 = calculateDailyScore(originalTea, { ...guess, ingredients: ["i2-id", "i1-id"] }, timestamp);
      const result3 = calculateDailyScore(originalTea, { ...guess, teaType: TeaType.GREEN }, timestamp);

      expect(result1).toBe(500);
      expect(result2).toBe(633);
      expect(result3).toBe(700);
    });

    it("should give points with partial guesses", () => {
      const guess: TeaGuessFormData = {
        personName: "zsr1awbxM125Ac",
        teaName: "tea-name",
      };
      const timestamp = new Date("2026-12-03T15:00:00+01:00"); // Madrid wall-clock time
      const result1 = calculateDailyScore(originalTea, guess, timestamp);

      expect(result1).toBe(300);
    });

    it("should give points normally if some fields are missing in the original tea", () => {
      const incompleteTea: TeaGuessFormData = {
        personName: "user1-id",
        teaName: "tea-name",
      };
      const guess1: TeaGuessFormData = {
        personName: "zsr1awbxM125Ac",
        teaName: "tea-name",
      };
      const guess2: TeaGuessFormData = {
        ingredients: ["i1-id"],
        personName: "zsr1awbxM125Ac",
        teaName: "tea-name",
        teaType: TeaType.BLACK,
      };
      const timestamp = new Date("2026-12-03T15:00:00+01:00"); // Madrid wall-clock time
      const result1 = calculateDailyScore(incompleteTea, guess1, timestamp);
      const result2 = calculateDailyScore(incompleteTea, guess2, timestamp);

      expect(result1).toBe(300);
      expect(result2).toBe(300);
    });
  });

  // Madrid wall-clock hours in December (UTC+1). The full 200 until 10:59, 20 fewer each hour after, none from 20:00.
  describe("Time scoring", () => {
    function expectedTimeScore(hour: number): number {
      if (hour <= 10) {
        return 200;
      }
      if (hour >= 20) {
        return 0;
      }
      return 20 * (20 - hour);
    }
    function atMadrid(hour: number, minute: number): Date {
      const hh = String(hour).padStart(2, "0");
      const mm = String(minute).padStart(2, "0");
      return new Date(`2026-12-03T${hh}:${mm}:00+01:00`);
    }
    const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

    it.each(HOURS)("gives a whole number at %i:00 and at %i:59", (hour) => {
      for (const minute of [0, 59]) {
        const score = calculateTimeScore(atMadrid(hour, minute));
        expect(Number.isInteger(score), `${hour}:${minute} gave ${score}`).toBe(true);
        expect(score).toBe(expectedTimeScore(hour));
      }
    });

    it("gives exactly 60 at 17:00", () => {
      expect(calculateTimeScore(atMadrid(17, 0))).toBe(60);
    });
  });

  describe("Guess score by section", () => {
    const tea: TeaGuessFormData = {
      ingredients: ["i1-id", "i2-id", "i3-id"],
      personName: "Marisol",
      teaName: "Té Oolong con hierbas",
      teaType: TeaType.OOLONG,
    };
    const AT_15 = new Date("2026-12-03T15:00:00+01:00");
    const AT_17 = new Date("2026-12-03T17:00:00+01:00");

    it("scores each section as the single scorers do, and the total is their sum", () => {
      const guess: TeaGuessFormData = {
        ingredients: ["i2-id", "i1-id"],
        personName: "Marisa",
        teaName: "Té oolong",
        teaType: TeaType.BLACK,
      };

      const score = calculateGuessScore(tea, guess, AT_15);

      const expected = {
        ingredients: calculateIngredientsScore(tea.ingredients!, guess.ingredients!),
        person: calculatePersonNameScore(tea.personName!, guess.personName!),
        teaName: calculateTeaNameScore(tea.teaName!, guess.teaName!),
        teaType: 0,
        time: 100,
      };
      expect(score).toEqual({
        ...expected,
        total: expected.ingredients + expected.person + expected.teaName + expected.teaType + expected.time,
      });
      expect(score.teaName).toBe(85);
      expect(score.ingredients).toBe(133);
    });

    it("gives 200 in every section for a perfect guess before 11:00", () => {
      const score = calculateGuessScore(
        tea,
        { ...tea, ingredients: ["i3-id", "i1-id", "i2-id"] },
        new Date("2026-12-03T10:30:00+01:00"),
      );

      expect(score).toEqual({ ingredients: 200, person: 200, teaName: 200, teaType: 200, time: 200, total: 1000 });
    });

    it("gives whole-number time points, so the total is whole too", () => {
      const score = calculateGuessScore(tea, { teaType: TeaType.OOLONG }, AT_17);

      expect(score).toEqual({ ingredients: 0, person: 0, teaName: 0, teaType: 200, time: 60, total: 260 });
    });

    it.each([
      { guess: { teaName: "Algo" }, name: "a tea name" },
      { guess: { teaType: TeaType.GREEN }, name: "a tea type" },
      { guess: { ingredients: ["i9-id"] }, name: "ingredients" },
    ])("counts the time when the guess has $name", ({ guess }) => {
      expect(calculateGuessScore(tea, guess, AT_15).time).toBe(100);
    });

    it("gives no time points to a guess without a tea part", () => {
      const score = calculateGuessScore(tea, { personName: "Marisol" }, new Date("2026-12-03T09:00:00+01:00"));

      expect(score).toEqual({ ingredients: 0, person: 200, teaName: 0, teaType: 0, time: 0, total: 200 });
    });

    it("treats empty tea fields as no tea part", () => {
      const score = calculateGuessScore(
        tea,
        { ingredients: [], personName: "Marisol", teaName: "", teaType: "" as TeaType },
        new Date("2026-12-03T09:00:00+01:00"),
      );

      expect(score.time).toBe(0);
      expect(score.total).toBe(200);
    });

    it.each([
      { guess: { personName: "Marisol" }, name: "a person-only guess" },
      { guess: { personName: "Marisa", teaName: "Té oolong" }, name: "a partial guess" },
      {
        guess: { ingredients: ["i1-id"], personName: "Nadie", teaName: "Chai", teaType: TeaType.OOLONG },
        name: "a full guess",
      },
      { guess: { teaType: TeaType.OOLONG }, name: "a type-only guess" },
    ])("makes calculateDailyScore equal the total for $name", ({ guess }) => {
      for (const timestamp of [
        new Date("2026-12-03T09:00:00+01:00"),
        AT_15,
        AT_17,
        new Date("2026-12-03T21:00:00+01:00"),
      ]) {
        expect(calculateDailyScore(tea, guess, timestamp)).toBe(calculateGuessScore(tea, guess, timestamp).total);
      }
    });
  });
});
