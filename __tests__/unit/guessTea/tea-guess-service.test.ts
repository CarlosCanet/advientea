import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TeaIngredient } from "@/generated/prisma/client";
import { EditionStatus, Role, TeaType } from "@/generated/prisma/enums";
import { DayForGuessing, getDayForGuessing, getEditionInfo, hasParticipation } from "@/lib/dal";
import {
  calculatePointsFromGuess,
  canUserGuessPerson,
  canUserGuessTea,
  validateTeaGuess,
} from "@/lib/services/tea-guess-service";
import { TeaGuessFormData } from "@/lib/types";

vi.mock("@/lib/dal", () => ({
  getDayForGuessing: vi.fn(),
  getEditionInfo: vi.fn(),
  hasParticipation: vi.fn(),
}));

// A participant of the edition who does not hold the day, and the participant who does.
const player = { role: Role.USER, userId: "user-player" };
const owner = { role: Role.USER, userId: "user-owner" };

function createMockFormData(data: TeaGuessFormData): FormData {
  const formData = new FormData();
  if (data.teaName) formData.append("teaName", data.teaName);
  if (data.personName) formData.append("personName", data.personName);
  if (data.teaType) formData.append("teaType", data.teaType);
  if (Array.isArray(data.ingredients)) {
    data.ingredients.forEach((ingredient, index) => formData.append(`ingredient-${index}`, ingredient));
  }
  return formData;
}

describe("Tea service", () => {
  describe("validateTeaGuess (Form validation)", () => {
    it.each([
      {
        data: {
          ingredients: ["Ingre1", "Ingredient2"],
          personName: "Person",
          teaName: "My tea",
          teaType: TeaType.BLACK,
        },
        name: "Full data",
      },
      { data: { ingredients: ["Ingre1", "Ingredient2"] }, name: "Only ingredients" },
      { data: { teaName: "My tea" }, name: "Only Tea Name" },
      { data: { personName: "Person" }, name: "Only Person Name" },
      { data: { teaType: TeaType.BLACK }, name: "Only Tea Type" },
    ])("should return true for valid data", ({ data }) => {
      const formData = createMockFormData(data);
      expect(validateTeaGuess(formData).success).toBe(true);
    });

    it.each([
      { data: { teaName: "" }, name: "Only one empty field" },
      { data: { personName: "   " }, name: "Only blank spaces" },
      { data: { ingredients: [] }, name: "Empty array" },
    ])("should return false for empty string or empty arrays", ({ data }) => {
      const formData = createMockFormData(data);
      expect(validateTeaGuess(formData).success).toBe(false);
    });
  });

  describe("Business logic rules", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      // The cases below expect the names on day 21 at 20:00, so the edition ends on day 21.
      vi.mocked(getEditionInfo).mockResolvedValue({ lastDayNumber: 21, status: EditionStatus.ACTIVE, year: 2025 });
      // Everyone below takes part in the edition unless a case says otherwise.
      vi.mocked(hasParticipation).mockResolvedValue(true);
    });
    afterEach(() => {
      vi.resetAllMocks();
    });
    afterAll(() => {
      vi.useRealTimers();
    });

    const mockGuessInDB = (
      userId: null | string,
      dayNumber: number,
      year: number = 2025,
      teaExists: boolean = true,
    ) => {
      vi.mocked(getDayForGuessing).mockResolvedValue({
        dayNumber,
        participation: {
          guestName: userId ? "" : "Anónimo",
          tea: teaExists
            ? {
                ingredients: [],
                name: "",
                teaType: TeaType.BLACK,
              }
            : null,
          user: userId
            ? {
                id: userId,
                username: "",
              }
            : null,
        },
        year,
      });
    };

    describe("canUserGuessTea", () => {
      describe("Data integrity", () => {
        it("should return false if the tea doesn't exist for that day", async () => {
          mockGuessInDB("user-owner", 5, 2025, false);
          const simulatedNow = new Date("2025-12-05T11:00:00+01:00");
          vi.setSystemTime(simulatedNow);
          const result = await canUserGuessTea("day-5", player);
          expect(result).toBe(false);
        });

        it("should return false if the day doesn't exist yet", async () => {
          vi.mocked(getDayForGuessing).mockResolvedValue(null);
          const simulatedNow = new Date("2025-12-05T11:00:00+01:00");
          vi.setSystemTime(simulatedNow);
          const result = await canUserGuessTea("day-999", player);
          expect(result).toBe(false);
        });
      });

      describe("Identity constraints. Who can guess? (at the right time)", () => {
        it("should return true if the user is not the owner", async () => {
          mockGuessInDB("user-owner", 5);
          const simulatedNow = new Date("2025-12-05T11:00:00+01:00");
          vi.setSystemTime(simulatedNow);
          const result = await canUserGuessTea("day-5", player);
          expect(result).toBe(true);
        });

        it("should return true if the assignment is anonymous", async () => {
          mockGuessInDB(null, 5);
          const simulatedNow = new Date("2025-12-05T11:00:00+01:00");
          vi.setSystemTime(simulatedNow);
          const result = await canUserGuessTea("day-5", player);
          expect(result).toBe(true);
        });

        it("should return false if the user is the owner", async () => {
          mockGuessInDB("user-owner", 5);
          const simulatedNow = new Date("2025-12-05T11:00:00+01:00");
          vi.setSystemTime(simulatedNow);
          const result = await canUserGuessTea("day-5", owner);
          expect(result).toBe(false);
        });
      });

      describe("Time constraints. When can they guess? (with the right user)", () => {
        it("should return true if today is the target day and BEFORE tea revelation time", async () => {
          mockGuessInDB("user-owner", 5);
          const simulatedNow = new Date("2025-12-05T11:00:00+01:00");
          vi.setSystemTime(simulatedNow);
          const result = await canUserGuessTea("day-5", player);
          expect(result).toBe(true);
        });

        it("should return false if today is the target day and AFTER tea revelation time", async () => {
          mockGuessInDB("user-owner", 5);
          const simulatedNow = new Date("2025-12-05T20:01:00+01:00");
          vi.setSystemTime(simulatedNow);
          const result = await canUserGuessTea("day-5", player);
          expect(result).toBe(false);
        });

        it("should return false if the target day is in the past", async () => {
          mockGuessInDB("user-owner", 5);
          const simulatedNow = new Date("2025-12-06T02:00:00+01:00");
          vi.setSystemTime(simulatedNow);
          const result = await canUserGuessTea("day-5", player);
          expect(result).toBe(false);
        });

        it("should return false when the target day is in the future", async () => {
          mockGuessInDB("user-owner", 5);
          const simulatedNow = new Date("2025-12-01T11:00:00+01:00");
          vi.setSystemTime(simulatedNow);
          const result = await canUserGuessTea("day-5", player);
          expect(result).toBe(false);
        });
      });
    });

    describe("canUserGuessPerson", () => {
      describe("Data integrity", () => {
        it("should return false if the user is not the owner but the tea doesn't exist", async () => {
          mockGuessInDB("user-owner", 5, 2025, false);
          const simulatedNow = new Date("2025-12-05T11:00:00+01:00");
          vi.setSystemTime(simulatedNow);
          const result = await canUserGuessPerson("day-5", owner);
          expect(result).toBe(false);
        });

        it("should return false if the day doesn't exist", async () => {
          vi.mocked(getDayForGuessing).mockResolvedValue(null);
          const simulatedNow = new Date("2025-12-05T11:00:00+01:00");
          vi.setSystemTime(simulatedNow);
          const result = await canUserGuessPerson("day-5", owner);
          expect(result).toBe(false);
        });
      });

      describe("Identity constraints. Who can guess? (at the right time)", () => {
        it("should return true if the user is not the owner", async () => {
          mockGuessInDB("user-owner", 5);
          const simulatedNow = new Date("2025-12-05T11:00:00+01:00");
          vi.setSystemTime(simulatedNow);
          const result = await canUserGuessPerson("day-5", player);
          expect(result).toBe(true);
        });

        it("should return true if the assignment is anonymous", async () => {
          mockGuessInDB(null, 5);
          const simulatedNow = new Date("2025-12-05T11:00:00+01:00");
          vi.setSystemTime(simulatedNow);
          const result = await canUserGuessPerson("day-5", player);
          expect(result).toBe(true);
        });

        it("should return false if the user is the owner", async () => {
          mockGuessInDB("user-owner", 5);
          const simulatedNow = new Date("2025-12-05T11:00:00+01:00");
          vi.setSystemTime(simulatedNow);
          const result = await canUserGuessPerson("day-5", owner);
          expect(result).toBe(false);
        });
      });

      describe("Time constraints. When can they guess? (with the right user)", () => {
        it("should return true if today is the target day and current time is BEFORE the revelation deadline", async () => {
          mockGuessInDB("user-owner", 5);
          const simulatedNow = new Date("2025-12-05T11:00:00+01:00");
          vi.setSystemTime(simulatedNow);
          const result = await canUserGuessPerson("day-5", player);
          expect(result).toBe(true);
        });

        it("should return false if today is the target day but current time is AFTER the revelation deadline", async () => {
          mockGuessInDB("user-owner", 21);
          const simulatedNow = new Date("2025-12-21T20:01:00+01:00");
          vi.setSystemTime(simulatedNow);
          const result = await canUserGuessPerson("day-21", player);
          expect(result).toBe(false);
        });

        it("should return true if the target day is in the past but current time is still BEFORE the revelation deadline", async () => {
          mockGuessInDB("user-owner", 5);
          const simulatedNow = new Date("2025-12-06T02:00:00+01:00");
          vi.setSystemTime(simulatedNow);
          const result = await canUserGuessPerson("day-5", player);
          expect(result).toBe(true);
        });

        it("should return false if the target day is in the past and current time is AFTER the revelation deadline", async () => {
          mockGuessInDB("user-owner", 5);
          const simulatedNow = new Date("2025-12-21T20:01:00+01:00");
          vi.setSystemTime(simulatedNow);
          const result = await canUserGuessPerson("day-5", player);
          expect(result).toBe(false);
        });

        it("should return false when the target day is in the future", async () => {
          mockGuessInDB("user-owner", 5);
          const simulatedNow = new Date("2025-12-01T11:00:00+01:00");
          vi.setSystemTime(simulatedNow);
          const result = await canUserGuessPerson("day-5", player);
          expect(result).toBe(false);
        });
      });
    });

    describe("Guess window: guessing opens with part 1 at 07:00", () => {
      // Day 3 of an active 2026 edition whose last day is 24, so day 3's names are not revealed at 20:00.
      beforeEach(() => {
        vi.mocked(getEditionInfo).mockResolvedValue({ lastDayNumber: 24, status: EditionStatus.ACTIVE, year: 2026 });
        mockGuessInDB("user-owner", 3, 2026);
      });

      it.each([
        { expectedPerson: false, expectedTea: false, moment: "2026-12-03T06:59:00+01:00", name: "3 Dec at 06:59" },
        { expectedPerson: true, expectedTea: true, moment: "2026-12-03T07:00:00+01:00", name: "3 Dec at 07:00" },
        { expectedPerson: true, expectedTea: true, moment: "2026-12-03T19:59:00+01:00", name: "3 Dec at 19:59" },
        { expectedPerson: true, expectedTea: false, moment: "2026-12-03T20:00:00+01:00", name: "3 Dec at 20:00" },
        { expectedPerson: false, expectedTea: false, moment: "2026-12-02T12:00:00+01:00", name: "2 Dec" },
      ])("$name: tea $expectedTea, person $expectedPerson", async ({ expectedPerson, expectedTea, moment }) => {
        vi.setSystemTime(new Date(moment));
        expect(await canUserGuessTea("day-3", player)).toBe(expectedTea);
        expect(await canUserGuessPerson("day-3", player)).toBe(expectedPerson);
      });

      it.each([
        { moment: "2026-12-03T00:00:00+01:00", name: "at midnight, when the day opens" },
        { moment: "2026-12-03T06:00:00+01:00", name: "at 06:00" },
      ])("should refuse both guesses on the day itself $name", async ({ moment }) => {
        vi.setSystemTime(new Date(moment));
        expect(await canUserGuessTea("day-3", player)).toBe(false);
        expect(await canUserGuessPerson("day-3", player)).toBe(false);
      });

      it("should refuse both guesses on a day that has not opened yet", async () => {
        vi.setSystemTime(new Date("2026-11-29T12:00:00+01:00"));
        expect(await canUserGuessTea("day-3", player)).toBe(false);
        expect(await canUserGuessPerson("day-3", player)).toBe(false);
      });

      it("should keep the person guess open on a past day, early in the morning, until the names are revealed", async () => {
        vi.setSystemTime(new Date("2026-12-04T03:00:00+01:00"));
        expect(await canUserGuessTea("day-3", player)).toBe(false);
        expect(await canUserGuessPerson("day-3", player)).toBe(true);
      });

      describe("existing rules still hold inside the window", () => {
        beforeEach(() => {
          vi.setSystemTime(new Date("2026-12-03T07:00:00+01:00"));
        });

        it("should refuse both guesses without a tea", async () => {
          mockGuessInDB("user-owner", 3, 2026, false);
          expect(await canUserGuessTea("day-3", player)).toBe(false);
          expect(await canUserGuessPerson("day-3", player)).toBe(false);
        });

        it("should refuse both guesses to the tea's bringer", async () => {
          expect(await canUserGuessTea("day-3", owner)).toBe(false);
          expect(await canUserGuessPerson("day-3", owner)).toBe(false);
        });

        it("should allow both guesses on an anonymous (guest) day", async () => {
          mockGuessInDB(null, 3, 2026);
          expect(await canUserGuessTea("day-3", player)).toBe(true);
          expect(await canUserGuessPerson("day-3", player)).toBe(true);
        });
      });

      describe("on the edition's last day", () => {
        beforeEach(() => {
          vi.mocked(getEditionInfo).mockResolvedValue({ lastDayNumber: 3, status: EditionStatus.ACTIVE, year: 2026 });
        });

        it("should refuse both guesses before 07:00", async () => {
          vi.setSystemTime(new Date("2026-12-03T06:59:00+01:00"));
          expect(await canUserGuessTea("day-3", player)).toBe(false);
          expect(await canUserGuessPerson("day-3", player)).toBe(false);
        });

        it("should allow both guesses at 19:59", async () => {
          vi.setSystemTime(new Date("2026-12-03T19:59:00+01:00"));
          expect(await canUserGuessTea("day-3", player)).toBe(true);
          expect(await canUserGuessPerson("day-3", player)).toBe(true);
        });

        it("should refuse both guesses at 20:00, when the tea and the names are revealed", async () => {
          vi.setSystemTime(new Date("2026-12-03T20:00:00+01:00"));
          expect(await canUserGuessTea("day-3", player)).toBe(false);
          expect(await canUserGuessPerson("day-3", player)).toBe(false);
        });
      });
    });

    describe.each([
      { canUserGuess: canUserGuessTea, name: "canUserGuessTea" },
      { canUserGuess: canUserGuessPerson, name: "canUserGuessPerson" },
    ])("$name: only insiders of the day's edition guess", ({ canUserGuess }) => {
      // Day 5 at 11:00 on 5 December: both the tea and the person can be guessed by whoever may play.
      beforeEach(() => {
        mockGuessInDB("user-owner", 5);
        vi.setSystemTime(new Date("2025-12-05T11:00:00+01:00"));
      });

      it("refuses a USER who does not take part in the edition", async () => {
        vi.mocked(hasParticipation).mockResolvedValue(false);

        expect(await canUserGuess("day-5", player)).toBe(false);
      });

      it("asks whether the USER takes part in the edition of that day", async () => {
        mockGuessInDB("user-owner", 5, 2026);
        vi.mocked(getEditionInfo).mockResolvedValue({ lastDayNumber: 21, status: EditionStatus.ACTIVE, year: 2026 });
        vi.setSystemTime(new Date("2026-12-05T11:00:00+01:00"));

        expect(await canUserGuess("day-5", player)).toBe(true);
        expect(hasParticipation).toHaveBeenCalledWith("user-player", 2026);
      });

      it("lets a USER who takes part in the edition guess", async () => {
        expect(await canUserGuess("day-5", player)).toBe(true);
      });

      it.each([Role.ADMIN, Role.EXECUTEAVE])("lets a %s guess without taking part in the edition", async (role) => {
        vi.mocked(hasParticipation).mockResolvedValue(false);

        expect(await canUserGuess("day-5", { role, userId: "manager-id" })).toBe(true);
      });

      it.each([Role.ADMIN, Role.EXECUTEAVE])("still refuses a %s who holds the day", async (role) => {
        expect(await canUserGuess("day-5", { role, userId: "user-owner" })).toBe(false);
      });

      it.each([Role.ADMIN, Role.EXECUTEAVE])("still refuses a %s before the day opens", async (role) => {
        vi.setSystemTime(new Date("2025-12-01T11:00:00+01:00"));

        expect(await canUserGuess("day-5", { role, userId: "manager-id" })).toBe(false);
      });

      it("refuses an outsider on a day that does not exist", async () => {
        vi.mocked(getDayForGuessing).mockResolvedValue(null);
        vi.mocked(hasParticipation).mockResolvedValue(false);

        expect(await canUserGuess("day-999", player)).toBe(false);
      });
    });

    describe("calculatePointsFromGuess", () => {
      const TEST_DATE = new Date("2025-12-05T10:00:00Z");
      beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(TEST_DATE);
      });
      afterEach(() => {
        vi.resetAllMocks();
        vi.useRealTimers();
      });

      const mockIngredient1: TeaIngredient = {
        createdAt: new Date(),
        id: "i1-id",
        name: "ingredient1",
        updatedAt: new Date(),
      };

      const mockDayData: DayForGuessing = {
        dayNumber: 1,
        participation: {
          guestName: null,
          tea: {
            ingredients: [mockIngredient1],
            name: "Earl Grey",
            teaType: TeaType.BLACK,
          },
          user: { id: "user-id", username: "userName" },
        },
        year: 2025,
      };

      const mockUserGuess = {
        ingredients: ["i1-id"],
        personName: "user1-id",
        personType: "userId" as const,
        teaName: "Earl Grey",
        teaType: TeaType.BLACK,
      };

      it("should return null if the day or tea does not exist", async () => {
        vi.mocked(getDayForGuessing).mockResolvedValue(null);
        const result1 = await calculatePointsFromGuess("day999-id", mockUserGuess);
        vi.mocked(getDayForGuessing).mockResolvedValue({ dayNumber: 2, participation: null, year: 2025 });
        const result2 = await calculatePointsFromGuess("day2-id", mockUserGuess);
        expect(result1).toBeNull();
        expect(result2).toBeNull();
      });

      it("should calculate points when day and tea exist", async () => {
        vi.mocked(getDayForGuessing).mockResolvedValue(mockDayData);
        const result = await calculatePointsFromGuess("day1-id", mockUserGuess);
        expect(result).toBeTypeOf("number");
        expect(result).toBeGreaterThan(0);
        expect(getDayForGuessing).toHaveBeenCalledWith("day1-id");
      });
    });
  });
});
