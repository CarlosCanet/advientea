import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EditionStatus, Role, TeaType } from "@/generated/prisma/enums";
import { getDayForGuessing, getEditionInfo, hasParticipation } from "@/lib/dal";
import { MAX_GUESSED_INGREDIENTS, MAX_TEA_NAME_LENGTH } from "@/lib/guess-limits";
import { canUserGuessPerson, canUserGuessTea, toNextGuess, validateTeaGuess } from "@/lib/services/tea-guess-service";
import { TeaGuessFormData } from "@/lib/types";

vi.mock("@/lib/dal", () => ({
  getDayForGuessing: vi.fn(),
  getEditionInfo: vi.fn(),
  hasParticipation: vi.fn(),
}));

// A participant of the edition who does not hold the day, and the participant who does.
const player = { role: Role.USER, userId: "user-player" };
const owner = { role: Role.USER, userId: "user-owner" };

type Typed = { ingredientIds?: Array<string>; participationId?: string; teaName?: string; teaType?: string };

/** The form as the browser sends it: every ingredient in its own `ingredient…` field. */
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

type Validation = ReturnType<typeof validateTeaGuess>;

/** Every message in the refusal, wherever it sits: the field errors or the form's own. */
function messagesOf(validation: Validation): Array<string> {
  return (
    JSON.stringify(validation.error ?? {})
      .match(/"(?:[^"\\]|\\.)*"/g)
      ?.map((text) => JSON.parse(text)) ?? []
  );
}

/** As many distinct ids `ingredient-id-0`, `ingredient-id-1`, … as asked. */
function ingredientIdsUpTo(count: number): Array<string> {
  return Array.from({ length: count }, (_, index) => `ingredient-id-${index}`);
}

describe("Tea service", () => {
  describe("validateTeaGuess", () => {
    it.each([
      {
        name: "every field",
        typed: {
          ingredientIds: ["apple-id", "lemon-id"],
          participationId: "participation-id",
          teaName: "My tea",
          teaType: TeaType.BLACK,
        },
      },
      { name: "only the ingredients", typed: { ingredientIds: ["apple-id"] } },
      { name: "only the tea name", typed: { teaName: "My tea" } },
      { name: "only the person", typed: { participationId: "participation-id" } },
      { name: "only the tea type", typed: { teaType: TeaType.BLACK } },
      { name: "the new fruit type", typed: { teaType: TeaType.FRUIT } },
    ])("accepts $name", ({ typed }) => {
      expect(validateTeaGuess(toForm(typed)).success).toBe(true);
    });

    it("hands back the participation id, not a person's name", () => {
      const validation = validateTeaGuess(toForm({ participationId: "  participation-id  " }));

      expect(validation.success).toBe(true);
      expect(validation.data?.participationId).toBe("participation-id");
      expect(validation.data).not.toHaveProperty("personName");
    });

    it("trims the tea name", () => {
      const validation = validateTeaGuess(toForm({ teaName: "  Ruta del desierto  " }));

      expect(validation.data?.teaName).toBe("Ruta del desierto");
    });

    it.each([
      { field: "teaName", name: "a blank tea name", typed: { participationId: "participation-id", teaName: "   " } },
      { field: "teaType", name: "an empty tea type", typed: { participationId: "participation-id", teaType: "" } },
      {
        field: "participationId",
        name: "a blank participation id",
        typed: { participationId: "   ", teaName: "Ruta del desierto" },
      },
    ] as const)("leaves out $name when another field is given", ({ field, typed }) => {
      const validation = validateTeaGuess(toForm(typed));

      expect(validation.success).toBe(true);
      expect(validation.data?.[field]).toBeUndefined();
    });

    it("accepts a tea name of 100 characters, counted after trimming", () => {
      const validation = validateTeaGuess(toForm({ teaName: `  ${"a".repeat(100)}  ` }));

      expect(validation.success).toBe(true);
      expect(validation.data?.teaName).toBe("a".repeat(100));
    });

    it("refuses a tea name of 101 characters", () => {
      const validation = validateTeaGuess(toForm({ teaName: "a".repeat(101) }));

      expect(validation.success).toBe(false);
      expect(messagesOf(validation)).toContain("El nombre del té no puede pasar de 100 caracteres.");
    });

    it("refuses a tea type that does not exist", () => {
      expect(validateTeaGuess(toForm({ teaType: "COFFEE" })).success).toBe(false);
    });

    it("hands back the ingredient ids as ingredientIds", () => {
      const validation = validateTeaGuess(toForm({ ingredientIds: ["apple-id", "lemon-id"] }));

      expect(validation.data?.ingredientIds?.toSorted()).toEqual(["apple-id", "lemon-id"]);
      expect(validation.data).not.toHaveProperty("ingredients");
    });

    it("drops repeated ingredients silently", () => {
      const validation = validateTeaGuess(toForm({ ingredientIds: ["apple-id", "lemon-id", "apple-id"] }));

      expect(validation.success).toBe(true);
      expect(validation.data?.ingredientIds?.toSorted()).toEqual(["apple-id", "lemon-id"]);
    });

    it("accepts as many ingredients as the limit, twenty", () => {
      expect(MAX_GUESSED_INGREDIENTS).toBe(20);
      const validation = validateTeaGuess(toForm({ ingredientIds: ingredientIdsUpTo(MAX_GUESSED_INGREDIENTS) }));

      expect(validation.success).toBe(true);
      expect(validation.data?.ingredientIds).toHaveLength(20);
    });

    it("refuses twenty-one different ingredients with a message that names the limit", () => {
      const validation = validateTeaGuess(toForm({ ingredientIds: ingredientIdsUpTo(MAX_GUESSED_INGREDIENTS + 1) }));

      expect(validation.success).toBe(false);
      expect(messagesOf(validation)).toContain("Puedes elegir como mucho 20 ingredientes.");
      expect(messagesOf(validation)).toContain(`Puedes elegir como mucho ${MAX_GUESSED_INGREDIENTS} ingredientes.`);
    });

    it("no longer refuses eleven ingredients, the old limit", () => {
      const validation = validateTeaGuess(toForm({ ingredientIds: ingredientIdsUpTo(11) }));

      expect(validation.success).toBe(true);
      expect(validation.data?.ingredientIds).toHaveLength(11);
    });

    it("counts the ingredients once the repeated ones are gone", () => {
      const ids = ingredientIdsUpTo(MAX_GUESSED_INGREDIENTS);
      const validation = validateTeaGuess(toForm({ ingredientIds: [...ids, ids[0], ids[1]] }));

      expect(validation.success).toBe(true);
      expect(validation.data?.ingredientIds).toHaveLength(MAX_GUESSED_INGREDIENTS);
    });

    it("refuses a tea name one character longer than the shared limit", () => {
      const validation = validateTeaGuess(toForm({ teaName: "a".repeat(MAX_TEA_NAME_LENGTH + 1) }));

      expect(validation.success).toBe(false);
      expect(messagesOf(validation)).toContain(`El nombre del té no puede pasar de ${MAX_TEA_NAME_LENGTH} caracteres.`);
    });

    it.each([
      { name: "nothing at all", typed: {} },
      { name: "an empty tea name", typed: { teaName: "" } },
      { name: "a blank participation id", typed: { participationId: "   " } },
      { name: "an empty tea type", typed: { teaType: "" } },
      { name: "no ingredients", typed: { ingredientIds: [] } },
    ])("refuses $name: at least one field must be guessed", ({ typed }) => {
      const validation = validateTeaGuess(toForm(typed));

      expect(validation.success).toBe(false);
      expect(messagesOf(validation)).toContain("Debes intentar adivinar al menos una opción");
    });

    it("puts the at-least-one message under the root of the error tree, where the form reads it", () => {
      const validation = validateTeaGuess(toForm({}));

      expect(validation.success).toBe(false);
      const tree = validation.error as undefined | { properties?: { root?: { errors?: Array<string> } } };
      expect(tree?.properties?.root?.errors).toContain("Debes intentar adivinar al menos una opción");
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
          id: "participation-owner",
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

        it.each([
          { at: "2025-12-05T00:00:00+01:00", expected: false, name: "at midnight, when the day opens" },
          { at: "2025-12-05T06:59:00+01:00", expected: false, name: "at 06:59, before part 1" },
          { at: "2025-12-05T07:00:00+01:00", expected: true, name: "at 07:00, when part 1 comes out" },
          { at: "2025-12-05T19:59:00+01:00", expected: true, name: "at 19:59, before the tea reveal" },
          { at: "2025-12-05T20:00:00+01:00", expected: false, name: "at 20:00, when the tea is revealed" },
        ])("on the target day answers $expected $name", async ({ at, expected }) => {
          mockGuessInDB("user-owner", 5);
          vi.setSystemTime(new Date(at));

          expect(await canUserGuessTea("day-5", player)).toBe(expected);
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

        it.each([
          { at: "2025-12-05T00:00:00+01:00", expected: false, name: "at midnight, when the day opens" },
          { at: "2025-12-05T06:59:00+01:00", expected: false, name: "at 06:59, before part 1" },
          { at: "2025-12-05T07:00:00+01:00", expected: true, name: "at 07:00, when part 1 comes out" },
          { at: "2025-12-05T20:00:00+01:00", expected: true, name: "at 20:00, after the tea reveal" },
        ])("on the target day answers $expected $name", async ({ at, expected }) => {
          mockGuessInDB("user-owner", 5);
          vi.setSystemTime(new Date(at));

          expect(await canUserGuessPerson("day-5", player)).toBe(expected);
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
  });

  describe("toNextGuess", () => {
    type Previous = NonNullable<Parameters<typeof toNextGuess>[0]>;
    type Next = ReturnType<typeof toNextGuess>;

    const EARLIER = new Date("2025-12-01T08:00:00+01:00");
    const EARLIER_TYPE = new Date("2025-12-01T08:30:00+01:00");
    const EARLIER_INGREDIENTS = new Date("2025-12-01T09:00:00+01:00");
    const NOW = new Date("2025-12-01T15:00:00+01:00");

    /** The latest stored row, empty unless a case fills it. */
    function previousGuess(fields: Partial<Previous> = {}): Previous {
      return {
        guessedIngredients: [],
        guessedParticipationId: null,
        guessedTeaName: null,
        guessedTeaType: null,
        ingredientsAnsweredAt: null,
        teaNameAnsweredAt: null,
        teaTypeAnsweredAt: null,
        ...fields,
      } as Previous;
    }

    /** A row that answered every section, each at its own time. */
    const answeredEverything = () =>
      previousGuess({
        guessedIngredients: [{ id: "apple-id" }, { id: "lemon-id" }],
        guessedParticipationId: "participation-sony",
        guessedTeaName: "Chai",
        guessedTeaType: TeaType.BLACK,
        ingredientsAnsweredAt: EARLIER_INGREDIENTS,
        teaNameAnsweredAt: EARLIER,
        teaTypeAnsweredAt: EARLIER_TYPE,
      });

    /** The merged values, with an absent value read the same whether it is left out, null or an empty list. */
    function valuesOf(next: Next) {
      const { guess } = next;
      return {
        ingredientIds: [...(guess.ingredientIds ?? [])].toSorted(),
        ingredientsAnsweredAt: guess.ingredientsAnsweredAt ?? null,
        participationId: guess.participationId ?? null,
        teaName: guess.teaName ?? null,
        teaNameAnsweredAt: guess.teaNameAnsweredAt ?? null,
        teaType: guess.teaType ?? null,
        teaTypeAnsweredAt: guess.teaTypeAnsweredAt ?? null,
      };
    }

    describe.each([
      { name: "no previous guess", previous: null },
      { name: "an undefined previous guess", previous: undefined },
    ])("with $name", ({ previous }) => {
      it("takes every given field as a change, answered now", () => {
        const next = toNextGuess(
          previous,
          {
            ingredientIds: ["lemon-id", "apple-id"],
            participationId: "participation-deinos",
            teaName: "Ruta del desierto",
            teaType: TeaType.ROOIBOS,
          },
          NOW,
        );

        expect(next.changes).toEqual({ ingredientIds: true, participationId: true, teaName: true, teaType: true });
        expect(next.hasTeaChange).toBe(true);
        expect(next.hasChange).toBe(true);
        expect(valuesOf(next)).toEqual({
          ingredientIds: ["apple-id", "lemon-id"],
          ingredientsAnsweredAt: NOW,
          participationId: "participation-deinos",
          teaName: "Ruta del desierto",
          teaNameAnsweredAt: NOW,
          teaType: TeaType.ROOIBOS,
          teaTypeAnsweredAt: NOW,
        });
      });

      it("gives no answer time to the tea sections left out", () => {
        const next = toNextGuess(previous, { teaName: "Ruta del desierto" }, NOW);

        expect(next.changes).toEqual({ ingredientIds: false, participationId: false, teaName: true, teaType: false });
        expect(valuesOf(next)).toEqual({
          ingredientIds: [],
          ingredientsAnsweredAt: null,
          participationId: null,
          teaName: "Ruta del desierto",
          teaNameAnsweredAt: NOW,
          teaType: null,
          teaTypeAnsweredAt: null,
        });
      });

      it("answers a person-only guess with no tea change and no answer time at all", () => {
        const next = toNextGuess(previous, { participationId: "participation-deinos" }, NOW);

        expect(next.hasTeaChange).toBe(false);
        expect(next.hasChange).toBe(true);
        expect(valuesOf(next)).toMatchObject({
          ingredientsAnsweredAt: null,
          participationId: "participation-deinos",
          teaNameAnsweredAt: null,
          teaTypeAnsweredAt: null,
        });
      });
    });

    describe("with a previous guess", () => {
      it("keeps every field left out, with its own answer time", () => {
        const next = toNextGuess(answeredEverything(), { teaType: TeaType.ROOIBOS }, NOW);

        expect(valuesOf(next)).toEqual({
          ingredientIds: ["apple-id", "lemon-id"],
          ingredientsAnsweredAt: EARLIER_INGREDIENTS,
          participationId: "participation-sony",
          teaName: "Chai",
          teaNameAnsweredAt: EARLIER,
          teaType: TeaType.ROOIBOS,
          teaTypeAnsweredAt: NOW,
        });
      });

      it.each<{ field: "ingredientIds" | "teaName" | "teaType"; name: string; submitted: TeaGuessFormData }>([
        { field: "teaName", name: "the tea name", submitted: { teaName: "Ruta del desierto" } },
        { field: "teaType", name: "the tea type", submitted: { teaType: TeaType.ROOIBOS } },
        { field: "ingredientIds", name: "the ingredients", submitted: { ingredientIds: ["apple-id"] } },
      ])("changes only $name, a tea change answered now", ({ field, submitted }) => {
        const next = toNextGuess(answeredEverything(), submitted, NOW);

        expect(next.changes).toEqual({
          ingredientIds: field === "ingredientIds",
          participationId: false,
          teaName: field === "teaName",
          teaType: field === "teaType",
        });
        expect(next.hasTeaChange).toBe(true);
        expect(next.hasChange).toBe(true);
        expect(valuesOf(next)).toMatchObject({
          ingredientsAnsweredAt: field === "ingredientIds" ? NOW : EARLIER_INGREDIENTS,
          teaNameAnsweredAt: field === "teaName" ? NOW : EARLIER,
          teaTypeAnsweredAt: field === "teaType" ? NOW : EARLIER_TYPE,
        });
      });

      it("changes only the person, keeping every tea answer time", () => {
        const next = toNextGuess(answeredEverything(), { participationId: "participation-deinos" }, NOW);

        expect(next.changes).toEqual({ ingredientIds: false, participationId: true, teaName: false, teaType: false });
        expect(next.hasTeaChange).toBe(false);
        expect(next.hasChange).toBe(true);
        expect(valuesOf(next)).toEqual({
          ingredientIds: ["apple-id", "lemon-id"],
          ingredientsAnsweredAt: EARLIER_INGREDIENTS,
          participationId: "participation-deinos",
          teaName: "Chai",
          teaNameAnsweredAt: EARLIER,
          teaType: TeaType.BLACK,
          teaTypeAnsweredAt: EARLIER_TYPE,
        });
      });

      it("takes fields given with the same values as unchanged, ingredients in another order, keeping their times", () => {
        const next = toNextGuess(
          answeredEverything(),
          {
            ingredientIds: ["lemon-id", "apple-id"],
            participationId: "participation-sony",
            teaName: "Chai",
            teaType: TeaType.BLACK,
          },
          NOW,
        );

        expect(next.changes).toEqual({ ingredientIds: false, participationId: false, teaName: false, teaType: false });
        expect(next.hasTeaChange).toBe(false);
        expect(next.hasChange).toBe(false);
        expect(valuesOf(next)).toMatchObject({
          ingredientsAnsweredAt: EARLIER_INGREDIENTS,
          teaNameAnsweredAt: EARLIER,
          teaTypeAnsweredAt: EARLIER_TYPE,
        });
      });

      it("changes nothing when nothing is given", () => {
        const next = toNextGuess(answeredEverything(), {}, NOW);

        expect(next.hasChange).toBe(false);
        expect(valuesOf(next)).toMatchObject({ participationId: "participation-sony", teaName: "Chai" });
      });

      it.each([
        { name: "one ingredient fewer", submitted: ["apple-id"] },
        { name: "one ingredient more", submitted: ["apple-id", "lemon-id", "cinnamon-id"] },
        { name: "one ingredient swapped", submitted: ["apple-id", "cinnamon-id"] },
      ])("takes $name as a change of the ingredients", ({ submitted }) => {
        const next = toNextGuess(answeredEverything(), { ingredientIds: submitted }, NOW);

        expect(next.changes.ingredientIds).toBe(true);
        expect(valuesOf(next).ingredientIds).toEqual([...submitted].toSorted());
        expect(valuesOf(next).ingredientsAnsweredAt).toEqual(NOW);
      });

      it("answers now a carried section whose previous answer time is missing", () => {
        const legacy = previousGuess({
          guessedIngredients: [{ id: "apple-id" }],
          guessedParticipationId: "participation-sony",
          guessedTeaName: "Chai",
          guessedTeaType: TeaType.BLACK,
        });

        const next = toNextGuess(legacy, { participationId: "participation-deinos" }, NOW);

        expect(next.hasTeaChange).toBe(false);
        expect(valuesOf(next)).toMatchObject({
          ingredientsAnsweredAt: NOW,
          teaNameAnsweredAt: NOW,
          teaTypeAnsweredAt: NOW,
        });
      });

      it("answers now a section given unchanged whose previous answer time is missing", () => {
        const legacy = previousGuess({ guessedTeaName: "Chai" });

        const next = toNextGuess(legacy, { teaName: "Chai" }, NOW);

        expect(next.changes.teaName).toBe(false);
        expect(valuesOf(next).teaNameAnsweredAt).toEqual(NOW);
      });

      it("keeps no answer time for a tea section the previous guess never answered", () => {
        const next = toNextGuess(
          previousGuess({ guessedTeaName: "Chai", teaNameAnsweredAt: EARLIER }),
          { participationId: "participation-deinos" },
          NOW,
        );

        expect(valuesOf(next)).toMatchObject({
          ingredientIds: [],
          ingredientsAnsweredAt: null,
          teaNameAnsweredAt: EARLIER,
          teaType: null,
          teaTypeAnsweredAt: null,
        });
      });

      it("carries no person when the previous guess had none", () => {
        const next = toNextGuess(
          previousGuess({ guessedTeaName: "Chai", teaNameAnsweredAt: EARLIER }),
          {
            teaName: "Ruta del desierto",
          },
          NOW,
        );

        expect(valuesOf(next).participationId).toBeNull();
        expect(next.changes.participationId).toBe(false);
      });
    });
  });
});
