import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { submitTeaGuess } from "@/app/actions/teaGuessActions";
import { Day, TeaIngredient, TeaType, User } from "@/generated/prisma/client";
import { requireSession } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import { getDailyRanking, getOverallRanking } from "@/lib/services/ranking-service";

// Only the session is faked: the checks, the merge, the scoring and the rows are the real ones.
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

// The seed's 2025 edition is active with five days: day 1 is Deinos's «Ruta del desierto», a rooibos with apple and
// lemon, and the names come out on 5 December at 20:00. Ñita takes part and does not hold day 1. Only Date is faked:
// the database driver keeps its real timers. Before 11:00 a guess earns the full 200 time points, after 20:00 none.
// Guessed ingredients score nothing today: the scoring compares the tea's ingredient names with the guessed ids.
// The ids are still stored. Known bug, left to the ingredients work; these cases expect it until then.
const INGREDIENT_POINTS = 0;

describe("submitTeaGuess keeps what the earlier guess already had", () => {
  let nita: User;
  let day1: Day;
  let apple: TeaIngredient;
  let lemon: TeaIngredient;
  let cinnamon: TeaIngredient;

  beforeEach(async () => {
    nita = await prisma.user.findFirstOrThrow({ where: { username: "Ñita" } });
    day1 = await prisma.day.findFirstOrThrow({ where: { dayNumber: 1, year: 2025 } });
    apple = await prisma.teaIngredient.findUniqueOrThrow({ where: { name: "Manzana" } });
    lemon = await prisma.teaIngredient.findUniqueOrThrow({ where: { name: "Limón" } });
    cinnamon = await prisma.teaIngredient.findUniqueOrThrow({ where: { name: "Canela" } });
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
  });

  async function guessAt(now: string, typed: Typed) {
    vi.setSystemTime(new Date(now));
    const result = await submitTeaGuess(day1.id, null, toForm(typed));
    expect(result.success, result.message).toBe(true);
  }

  async function storedRows() {
    const rows = await prisma.teaGuess.findMany({
      include: { guessedIngredients: true },
      orderBy: { createdAt: "asc" },
      where: { dayId: day1.id, userId: nita.id },
    });
    return rows.map((row) => ({
      ingredients: row.guessedIngredients.map(({ id }) => id).sort(),
      personName: row.guessedPersonName,
      points: row.points,
      teaName: row.guessedTeaName,
      teaType: row.guessedTeaType,
    }));
  }

  it("stores a first guess as it came", async () => {
    await guessAt("2025-12-01T21:00:00+01:00", { personName: "Deinos" });

    expect(await storedRows()).toEqual([
      { ingredients: [], personName: "Deinos", points: 200, teaName: null, teaType: null },
    ]);
  });

  it("keeps the morning's tea points when the person comes after 20:00, and adds the person's", async () => {
    await guessAt("2025-12-01T10:00:00+01:00", {
      ingredients: [apple.id, lemon.id],
      teaName: "Ruta del desierto",
      teaType: TeaType.ROOIBOS,
    });
    await guessAt("2025-12-01T21:00:00+01:00", { personName: "Deinos" });

    const morningTea = {
      ingredients: [apple.id, lemon.id].sort(),
      teaName: "Ruta del desierto",
      teaType: TeaType.ROOIBOS,
    };
    // A new row holds everything; the morning's row is left as it was.
    expect(await storedRows()).toEqual([
      { ...morningTea, personName: null, points: 600 + INGREDIENT_POINTS },
      { ...morningTea, personName: "Deinos", points: 800 + INGREDIENT_POINTS },
    ]);
  });

  it("replaces the tea part with a later tea guess and keeps the earlier person", async () => {
    await guessAt("2025-12-01T10:00:00+01:00", {
      ingredients: [cinnamon.id],
      personName: "Deinos",
      teaName: "Chai",
      teaType: TeaType.BLACK,
    });
    await guessAt("2025-12-01T10:30:00+01:00", {
      ingredients: [apple.id],
      teaName: "Ruta del desierto",
      teaType: TeaType.ROOIBOS,
    });

    const rows = await storedRows();
    expect(rows).toHaveLength(2);
    // 200 name + 200 type + ingredients (one of two) + 200 time + 200 person; cinnamon is not carried.
    expect(rows[1]).toEqual({
      ingredients: [apple.id],
      personName: "Deinos",
      points: 800 + INGREDIENT_POINTS,
      teaName: "Ruta del desierto",
      teaType: TeaType.ROOIBOS,
    });
  });

  it("shows the merged points in the rankings", async () => {
    await guessAt("2025-12-01T10:00:00+01:00", {
      ingredients: [apple.id, lemon.id],
      teaName: "Ruta del desierto",
      teaType: TeaType.ROOIBOS,
    });
    await guessAt("2025-12-01T21:00:00+01:00", { personName: "Deinos" });

    // After the names are out, so no points are held back.
    vi.setSystemTime(new Date("2025-12-06T12:00:00+01:00"));
    const daily = await getDailyRanking(day1.id);
    const overall = await getOverallRanking(2025);

    const points = 800 + INGREDIENT_POINTS;
    expect(daily!.find(({ userId }) => userId === nita.id)).toMatchObject({ points, rank: 1 });
    expect(overall!.find(({ userId }) => userId === nita.id)).toMatchObject({ points, rank: 1 });
  });
});
