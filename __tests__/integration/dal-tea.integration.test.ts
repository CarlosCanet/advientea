import { describe, expect, it } from "vitest";

import { TeaType } from "@/generated/prisma/enums";
import {
  addTea,
  deleteTea,
  enrolGuest,
  getIngredientNamesOfTea,
  getTeaById,
  getUsernameAssignedToTea,
} from "@/lib/dal";
import { prisma } from "@/lib/prisma";

const teaData = {
  addMilk: false,
  canReinfuse: false,
  hasTheine: true,
  infusionTime: 3,
  name: "Integration Tea",
  teaType: TeaType.GREEN,
  temperature: 80,
};

// The seed gives day 1 of 2025 to the manager and day 2 to the guest "Anónimo", both with a tea;
// days 3, 4 and 5 go to ana, sony and miko, without one.
async function participationOfDay(dayNumber: number) {
  return prisma.participation.findFirstOrThrow({ where: { day: { dayNumber, year: 2025 } } });
}

describe("dal Tea", () => {
  describe("addTea", () => {
    it("creates the tea of a participation, with its ingredients, and reaches the day through it", async () => {
      const apple = await prisma.teaIngredient.findUniqueOrThrow({ where: { name: "Manzana" } });
      const lemon = await prisma.teaIngredient.findUniqueOrThrow({ where: { name: "Limón" } });
      const participation = await participationOfDay(3);

      const newTea = await addTea(teaData, [apple.id, lemon.id], participation.id);

      expect(newTea.participationId).toBe(participation.id);
      expect(newTea.participation.day?.dayNumber).toBe(3);
      expect(newTea.participation.year).toBe(2025);
      const savedInDb = await prisma.tea.findUniqueOrThrow({
        include: { ingredients: true },
        where: { id: newTea.id },
      });
      expect(savedInDb.name).toBe("Integration Tea");
      expect(savedInDb.ingredients.map((ingredient) => ingredient.name).toSorted()).toEqual(["Limón", "Manzana"]);
    });

    it("creates the tea of someone enrolled who has no day yet", async () => {
      const enrolled = await enrolGuest(2025, "Prima Lejana");

      const newTea = await addTea(teaData, [], enrolled.id);

      expect(newTea.participation.day).toBeNull();
      expect(newTea.participation.year).toBe(2025);
    });

    it("refuses a second tea for the same participation", async () => {
      const participation = await participationOfDay(3);
      await addTea(teaData, [], participation.id);

      await expect(addTea({ ...teaData, name: "Otro" }, [], participation.id)).rejects.toThrow(/already has a tea/);
      expect(await prisma.tea.count({ where: { participationId: participation.id } })).toBe(1);
    });

    it("refuses a participation that does not exist", async () => {
      await expect(addTea(teaData, [], "no-such-participation")).rejects.toThrow(/does not exist/);
    });

    it("never hands the guest token out with the tea", async () => {
      const enrolled = await enrolGuest(2025, "Prima Lejana");

      const newTea = await addTea(teaData, [], enrolled.id);
      const read = await getTeaById(newTea.id);

      expect(JSON.stringify([newTea, read])).not.toContain(enrolled.guestToken!);
    });
  });

  describe("getIngredientNamesOfTea", () => {
    async function ingredientIds(names: string[]) {
      const rows = await prisma.teaIngredient.findMany({ where: { name: { in: names } } });
      expect(rows).toHaveLength(names.length);
      // Linked in the order given, not in the order the catalogue returns them.
      return names.map((name) => rows.find((row) => row.name === name)!.id);
    }

    it("returns the names of the tea's ingredients sorted with Spanish collation", async () => {
      // A byte order would put "Arroz…" before "Arándano"; Spanish puts the accented letter with its base.
      const names = ["Zanahoria", "Arroz tostado (Genmaicha)", "Nuez", "Arándano", "Nata"];
      const tea = await addTea(teaData, await ingredientIds(names), (await participationOfDay(3)).id);

      const result = await getIngredientNamesOfTea(tea.id);

      expect(result).toEqual(["Arándano", "Arroz tostado (Genmaicha)", "Nata", "Nuez", "Zanahoria"]);
      expect(result).toEqual(names.toSorted((a, b) => a.localeCompare(b, "es")));
    });

    it("puts «Té negro» before «Tomillo», which a byte order would swap", async () => {
      // Byte order compares "é" (0xC3…) after "o" and "i"; Spanish order compares it as "e".
      const names = ["Tomillo", "Turrón", "Té verde", "Tila", "Té negro", "Toffee"];
      const tea = await addTea(teaData, await ingredientIds(names), (await participationOfDay(3)).id);

      const result = await getIngredientNamesOfTea(tea.id);

      expect(result).toEqual(["Té negro", "Té verde", "Tila", "Toffee", "Tomillo", "Turrón"]);
      expect(result).not.toEqual(names.toSorted());
    });

    it("returns only the ingredients of that tea, not those of other teas", async () => {
      const seeded = await prisma.tea.findUniqueOrThrow({
        include: { ingredients: true },
        where: { participationId: (await participationOfDay(1)).id },
      });
      const tea = await addTea(teaData, await ingredientIds(["Canela"]), (await participationOfDay(3)).id);

      expect(await getIngredientNamesOfTea(tea.id)).toEqual(["Canela"]);
      expect((await getIngredientNamesOfTea(seeded.id)).toSorted()).toEqual(
        seeded.ingredients.map((ingredient) => ingredient.name).toSorted(),
      );
    });

    it("returns an empty list for a tea without ingredients", async () => {
      const tea = await addTea(teaData, [], (await participationOfDay(3)).id);

      expect(await getIngredientNamesOfTea(tea.id)).toEqual([]);
    });

    it("returns an empty list for an unknown tea", async () => {
      expect(await getIngredientNamesOfTea("no-such-tea")).toEqual([]);
    });
  });

  describe("getTeaById", () => {
    it("returns the tea with its ingredients, its story and the day of its participation", async () => {
      const participation = await participationOfDay(1);
      const seeded = await prisma.tea.findUniqueOrThrow({ where: { participationId: participation.id } });

      const tea = await getTeaById(seeded.id);

      expect(tea?.name).toBe("Ruta del desierto");
      expect(tea?.ingredients).toHaveLength(2);
      expect(tea?.story?.images).toHaveLength(3);
      expect(tea?.participation).toMatchObject({ id: participation.id, userId: participation.userId, year: 2025 });
      expect(tea?.participation.day?.dayNumber).toBe(1);
    });

    it("returns null for a tea that does not exist", async () => {
      expect(await getTeaById("no-such-tea")).toBeNull();
    });
  });

  describe("getUsernameAssignedToTea", () => {
    it("returns the username when the tea belongs to an account", async () => {
      const tea = await prisma.tea.findFirstOrThrow({
        where: { participation: { day: { dayNumber: 1, year: 2025 } } },
      });

      expect(await getUsernameAssignedToTea(tea.id)).toBe("Deinos");
    });

    it("returns the guest name when the tea belongs to a guest", async () => {
      const tea = await prisma.tea.findFirstOrThrow({
        where: { participation: { day: { dayNumber: 2, year: 2025 } } },
      });

      expect(await getUsernameAssignedToTea(tea.id)).toBe("Anónimo");
    });

    it("returns null for a tea that does not exist", async () => {
      expect(await getUsernameAssignedToTea("no-such-tea")).toBeNull();
    });
  });

  describe("deleteTea", () => {
    it("deletes the tea with its story and leaves the participation and its day", async () => {
      const participation = await participationOfDay(1);
      const tea = await prisma.tea.findUniqueOrThrow({ where: { participationId: participation.id } });

      await deleteTea(tea.id);

      expect(await prisma.tea.findUnique({ where: { id: tea.id } })).toBeNull();
      expect(await prisma.storyTea.count({ where: { teaId: tea.id } })).toBe(0);
      const after = await prisma.participation.findUniqueOrThrow({ where: { id: participation.id } });
      expect(after.dayId).toBe(participation.dayId);
    });
  });
});
