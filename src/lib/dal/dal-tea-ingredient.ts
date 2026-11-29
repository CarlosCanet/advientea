import { TeaIngredient } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

export async function getAllIngredients(): Promise<Array<TeaIngredient> | null> {
  const result = await prisma.teaIngredient.findMany({
    orderBy: { name: "asc" },
  });
  return result;
}

export async function getExistingIngredientIds(ids: Array<string>): Promise<Array<string>> {
  const result = await prisma.teaIngredient.findMany({
    select: { id: true },
    where: { id: { in: ids } },
  });
  return result.map((ingredient) => ingredient.id);
}

/** The names of a tea's ingredients, alphabetical; the day page asks only once the tea is revealed. */
export async function getIngredientNamesOfTea(teaId: string): Promise<Array<string>> {
  const result = await prisma.teaIngredient.findMany({
    orderBy: { name: "asc" },
    select: { name: true },
    where: { teas: { some: { id: teaId } } },
  });
  return result.map((ingredient) => ingredient.name);
}
