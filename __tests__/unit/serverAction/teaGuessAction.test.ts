// @vitest-environment node
import { revalidatePath } from "next/cache";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { submitTeaGuess } from "@/app/actions/teaGuessActions";
import { EditionStatus, Role, TeaType } from "@/generated/prisma/enums";
import { createTeaGuess, getDayForGuessing, getLastGuess, requireSession } from "@/lib/dal";
import { ConflictError, UnauthenticatedError } from "@/lib/errors";
import { canUserGuessPerson, canUserGuessTea } from "@/lib/services/tea-guess-service";
import { calculateGuessScore, GuessAnswers, TeaAnswer } from "@/lib/tea-guess-scoring";

/**
 * The action's plumbing: session, validation, which parts are checked, the checks against the catalogue and the
 * edition, and what reaches the DAL. The scoring runs for real against a mocked day. The DAL's reads of the
 * catalogue and the participations run for real against a small in-memory database (`fakePrisma` below), so the
 * checks are judged by what they answer, whichever query asks; the guess rows themselves are mocked in the DAL.
 */

const { fakePrisma } = vi.hoisted(() => {
  type Row = Record<string, unknown>;
  type Where = Record<string, unknown> | undefined;

  const OPERATORS = new Set([
    "equals",
    "every",
    "gt",
    "gte",
    "in",
    "is",
    "isNot",
    "lt",
    "lte",
    "mode",
    "none",
    "not",
    "notIn",
    "some",
  ]);

  const isPlainObject = (value: unknown): value is Row =>
    typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Date);
  const toArray = (value: unknown): Array<Row> => (Array.isArray(value) ? value : [value as Row]);

  function matches(row: Row, where: Where): boolean {
    if (!where) {
      return true;
    }
    return Object.entries(where).every(([key, condition]) => {
      if (condition === undefined) {
        return true;
      }
      if (key === "AND") {
        return toArray(condition).every((part) => matches(row, part));
      }
      if (key === "OR") {
        return toArray(condition).some((part) => matches(row, part));
      }
      if (key === "NOT") {
        return !toArray(condition).some((part) => matches(row, part));
      }
      // A compound unique key such as `userId_year: { userId, year }`.
      if (!(key in row) && key.includes("_") && isPlainObject(condition)) {
        return matches(row, condition);
      }
      return matchesCondition(row[key], condition);
    });
  }

  function matchesCondition(value: unknown, condition: unknown): boolean {
    if (condition === null) {
      return value === null || value === undefined;
    }
    if (condition instanceof Date) {
      return value instanceof Date && value.getTime() === condition.getTime();
    }
    if (!isPlainObject(condition)) {
      return value === condition;
    }
    const keys = Object.keys(condition);
    if (keys.length > 0 && keys.every((key) => OPERATORS.has(key))) {
      return keys.every((key) => applyOperator(key, value, condition[key]));
    }
    // A relation filter written without `is`.
    if (!isPlainObject(value)) {
      return false;
    }
    return matches(value, condition);
  }

  function applyOperator(operator: string, value: unknown, argument: unknown): boolean {
    switch (operator) {
      case "equals":
        return matchesCondition(value, argument);
      case "every":
        return (value as Array<Row>).every((item) => matches(item, argument as Row));
      case "gt":
        return (value as number) > (argument as number);
      case "gte":
        return (value as number) >= (argument as number);
      case "in":
        return (argument as Array<unknown>).includes(value);
      case "is":
        return argument === null ? value == null : isPlainObject(value) && matches(value, argument as Row);
      case "isNot":
        return argument === null ? value != null : !(isPlainObject(value) && matches(value, argument as Row));
      case "lt":
        return (value as number) < (argument as number);
      case "lte":
        return (value as number) <= (argument as number);
      case "mode":
        return true;
      case "none":
        return !(value as Array<Row>).some((item) => matches(item, argument as Row));
      case "not":
        return !matchesCondition(value, argument);
      case "notIn":
        return !(argument as Array<unknown>).includes(value);
      case "some":
        return (value as Array<Row>).some((item) => matches(item, argument as Row));
      default:
        throw new Error(`fakePrisma does not know the operator ${operator}`);
    }
  }

  type Query = { take?: number; where?: Where };

  function delegate(rows: () => Array<Row>) {
    const found = ({ take, where }: Query = {}) => {
      const hits = rows().filter((row) => matches(row, where));
      return take === undefined ? hits : hits.slice(0, take);
    };
    const one = (query?: Query) => found(query)[0] ?? null;
    const oneOrThrow = (query?: Query) => {
      const hit = one(query);
      if (!hit) {
        throw Object.assign(new Error("No record found"), { code: "P2025" });
      }
      return hit;
    };
    return {
      count: async (query?: Query) => found(query).length,
      findFirst: async (query?: Query) => one(query),
      findFirstOrThrow: async (query?: Query) => oneOrThrow(query),
      findMany: async (query?: Query) => found(query),
      findUnique: async (query?: Query) => one(query),
      findUniqueOrThrow: async (query?: Query) => oneOrThrow(query),
    };
  }

  const tables: Record<"day" | "edition" | "participation" | "teaIngredient" | "user", Array<Row>> = {
    day: [],
    edition: [],
    participation: [],
    teaIngredient: [],
    user: [],
  };
  const models = Object.fromEntries(
    (Object.keys(tables) as Array<keyof typeof tables>).map((name) => [name, delegate(() => tables[name])]),
  );

  return {
    fakePrisma: {
      client: new Proxy(
        {},
        {
          get: (_target, model) => {
            if (typeof model === "string" && model in models) {
              return models[model];
            }
            // The guess rows are mocked in the DAL: nothing else should be read or written here.
            throw new Error(`fakePrisma has no prisma.${String(model)}`);
          },
        },
      ),
      tables,
    },
  };
});

vi.mock("@/lib/prisma", () => ({ prisma: fakePrisma.client }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: vi.fn().mockResolvedValue(null) } } }));
vi.mock("next/headers", () => ({ headers: vi.fn().mockResolvedValue(new Headers()) }));
vi.mock("@/lib/dal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/dal")>()),
  createTeaGuess: vi.fn(),
  getDayForGuessing: vi.fn(),
  getEditionInfo: vi.fn(),
  getLastGuess: vi.fn(),
  hasParticipation: vi.fn(),
  requireSession: vi.fn(),
}));
vi.mock("@/lib/services/tea-guess-service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/services/tea-guess-service")>()),
  canUserGuessPerson: vi.fn(),
  canUserGuessTea: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const DAY_ID = "day-2026-1";
const USER_ID = "nita-id";
const YEAR = 2026;
const GENERIC_ERROR = "No se pudo guardar tu respuesta. Inténtalo de nuevo.";
const SAVED = "Respuesta guardada";
const STALE = "Algún dato de tu respuesta ya no existe. Recarga la página.";
const NOT_IN_CATALOGUE = "Algún ingrediente no está en el catálogo.";
const NOT_IN_EDITION = "Esa persona no participa en esta edición.";
const NOT_YOURSELF = "No puedes elegirte a ti.";
const PERSON_CLOSED = "No puedes adivinar la persona de este día";
const TEA_CLOSED = "No puedes adivinar el té de este día";

const apple = { createdAt: new Date(), id: "apple-id", name: "Manzana", updatedAt: new Date() };
const lemon = { createdAt: new Date(), id: "lemon-id", name: "Limón", updatedAt: new Date() };
const cinnamon = { createdAt: new Date(), id: "cinnamon-id", name: "Canela", updatedAt: new Date() };
const CATALOGUE = [apple, lemon, cinnamon];

// The 2026 edition: Deinos holds day 1, a guest day 2, Ñita (the guesser) day 3 and Sony day 4. Sony also took part
// in 2025, under another participation.
const DEINOS = "participation-deinos";
const GUEST = "participation-guest";
const NITA = "participation-nita";
const SONY = "participation-sony";
const SONY_2025 = "participation-sony-2025";

/** Fills the in-memory database; relations are plain references, so a relation filter sees the related rows. */
function seedFakeDatabase() {
  type Row = Record<string, unknown>;
  const editions: Array<Row> = [
    { createdAt: new Date(), name: "Advienté 2025", status: EditionStatus.ARCHIVED, updatedAt: new Date(), year: 2025 },
    { createdAt: new Date(), name: "Advienté 2026", status: EditionStatus.ACTIVE, updatedAt: new Date(), year: YEAR },
  ];
  const users: Array<Row> = [
    { email: "deinos@example.com", id: "deinos-id", role: Role.EXECUTEAVE, username: "Deinos" },
    { email: "nita@example.com", id: USER_ID, role: Role.USER, username: "Ñita" },
    { email: "sony@example.com", id: "sony-id", role: Role.USER, username: "Sony" },
  ];
  const day = (dayNumber: number, year: number): Row => ({
    createdAt: new Date(),
    dayNumber,
    id: `day-${year}-${dayNumber}`,
    updatedAt: new Date(),
    year,
  });
  const days = [day(1, YEAR), day(2, YEAR), day(3, YEAR), day(4, YEAR), day(4, 2025)];
  const participation = (id: string, year: number, dayNumber: number, userId: null | string): Row => ({
    createdAt: new Date(),
    dayId: `day-${year}-${dayNumber}`,
    guestName: userId ? null : "Anónimo",
    guestToken: null,
    id,
    updatedAt: new Date(),
    userId,
    year,
  });
  const participations = [
    participation(DEINOS, YEAR, 1, "deinos-id"),
    participation(GUEST, YEAR, 2, null),
    participation(NITA, YEAR, 3, USER_ID),
    participation(SONY, YEAR, 4, "sony-id"),
    participation(SONY_2025, 2025, 4, "sony-id"),
  ];

  for (const edition of editions) {
    edition.days = days.filter((item) => item.year === edition.year);
    edition.participations = participations.filter((item) => item.year === edition.year);
  }
  for (const item of days) {
    item.edition = editions.find((edition) => edition.year === item.year);
    item.participation = participations.find((held) => held.dayId === item.id) ?? null;
    item.guesses = [];
  }
  for (const item of participations) {
    item.day = days.find((held) => held.id === item.dayId) ?? null;
    item.edition = editions.find((edition) => edition.year === item.year);
    item.user = users.find((user) => user.id === item.userId) ?? null;
    item.tea = null;
    item.guessedBy = [];
  }
  for (const user of users) {
    user.participations = participations.filter((item) => item.userId === user.id);
  }

  fakePrisma.tables.day = days;
  fakePrisma.tables.edition = editions;
  fakePrisma.tables.participation = participations;
  fakePrisma.tables.teaIngredient = CATALOGUE.map((ingredient) => ({ ...ingredient, guesses: [], teas: [] }));
  fakePrisma.tables.user = users;
}

type DayForGuessing = NonNullable<Awaited<ReturnType<typeof getDayForGuessing>>>;

// Day 1 of 2026 belongs to Deinos: «Ruta del desierto», a rooibos with apple and lemon.
const deinosDay: DayForGuessing = {
  dayNumber: 1,
  participation: {
    guestName: null,
    id: DEINOS,
    tea: { ingredients: [{ id: apple.id }, { id: lemon.id }], name: "Ruta del desierto", teaType: TeaType.ROOIBOS },
    user: { id: "deinos-id", username: "Deinos" },
  },
  year: YEAR,
};

// What the guesses are scored against, as phase 1 defines it.
const deinosAnswer: TeaAnswer = {
  authorParticipationId: DEINOS,
  ingredientIds: [apple.id, lemon.id],
  teaName: "Ruta del desierto",
  teaType: TeaType.ROOIBOS,
};

// Madrid is UTC+1 in December. Before 13:00 a tea section earns its full time weight, 140 from 13:00.
const EARLIER = new Date("2026-12-01T08:00:00+01:00");
const MORNING = new Date("2026-12-01T09:00:00+01:00");
const AFTERNOON = new Date("2026-12-01T15:00:00+01:00");
const NIGHT = new Date("2026-12-01T21:00:00+01:00");

type Typed = { ingredientIds?: string[]; participationId?: string; teaName?: string; teaType?: string };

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

const fullGuess = {
  ingredientIds: [apple.id, lemon.id],
  participationId: DEINOS,
  teaName: "Ruta del desierto",
  teaType: TeaType.ROOIBOS,
};

type StoredFields = Partial<{
  ingredientIds: Array<string>;
  ingredientsAnsweredAt: Date | null;
  participationId: null | string;
  teaName: null | string;
  teaNameAnsweredAt: Date | null;
  teaType: null | TeaType;
  teaTypeAnsweredAt: Date | null;
}>;

/** The user's latest stored guess, with odd section points no scorer would give these guesses. */
function previousGuess(fields: StoredFields = {}) {
  return {
    createdAt: EARLIER,
    dayId: DAY_ID,
    guessedIngredients: (fields.ingredientIds ?? []).map(
      (id) => CATALOGUE.find((ingredient) => ingredient.id === id) ?? { ...apple, id, name: id },
    ),
    guessedParticipationId: fields.participationId ?? null,
    guessedPersonName: null,
    guessedTeaName: fields.teaName ?? null,
    guessedTeaType: fields.teaType ?? null,
    id: "guess-previous",
    ingredientsAnsweredAt: fields.ingredientsAnsweredAt ?? null,
    ingredientsPoints: 7,
    personPoints: 11,
    points: 7 + 11 + 13 + 17 + 19,
    teaNameAnsweredAt: fields.teaNameAnsweredAt ?? null,
    teaNamePoints: 13,
    teaTypeAnsweredAt: fields.teaTypeAnsweredAt ?? null,
    teaTypePoints: 17,
    timePoints: 19,
    updatedAt: EARLIER,
    userId: USER_ID,
  };
}

function storePrevious(fields: StoredFields) {
  vi.mocked(getLastGuess).mockResolvedValue(previousGuess(fields) as never);
}

/** A previous guess with the whole tea answered at EARLIER and Deinos as the author. */
const answeredEverything: StoredFields = {
  ingredientIds: [lemon.id, apple.id],
  ingredientsAnsweredAt: EARLIER,
  participationId: DEINOS,
  teaName: "Ruta del desierto",
  teaNameAnsweredAt: EARLIER,
  teaType: TeaType.ROOIBOS,
  teaTypeAnsweredAt: EARLIER,
};

function sessionOf(role: Role) {
  return {
    isAuth: true as const,
    role,
    user: {
      createdAt: new Date(),
      email: "nita@example.com",
      emailVerified: true,
      id: USER_ID,
      name: "Ñita",
      role,
      updatedAt: new Date(),
      username: "Ñita",
    },
    userId: USER_ID,
  };
}

async function submit(typed: Typed) {
  return submitTeaGuess(DAY_ID, null, toForm(typed));
}

async function submitAt(now: Date, typed: Typed) {
  vi.setSystemTime(now);
  return submit(typed);
}

/** What the action handed to `createTeaGuess`, with an absent value read the same whether left out or null. */
function stored() {
  expect(createTeaGuess).toHaveBeenCalledTimes(1);
  const [userId, dayId, guess, score] = vi.mocked(createTeaGuess).mock.calls[0];
  const answers = guess as GuessAnswers;
  return {
    dayId,
    guess: answers,
    score,
    userId,
    values: {
      ingredientIds: [...(answers.ingredientIds ?? [])].toSorted(),
      ingredientsAnsweredAt: answers.ingredientsAnsweredAt ?? null,
      participationId: answers.participationId ?? null,
      teaName: answers.teaName ?? null,
      teaNameAnsweredAt: answers.teaNameAnsweredAt ?? null,
      teaType: answers.teaType ?? null,
      teaTypeAnsweredAt: answers.teaTypeAnsweredAt ?? null,
    },
  };
}

function expectNothingStored() {
  expect(createTeaGuess).not.toHaveBeenCalled();
  expect(revalidatePath).not.toHaveBeenCalled();
}

describe("submitTeaGuess", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seedFakeDatabase();
    vi.stubEnv("ADVIENTEA_FAKE_NOW", "");
    vi.useFakeTimers({ now: MORNING, toFake: ["Date"] });
    vi.mocked(requireSession).mockResolvedValue(sessionOf(Role.USER));
    vi.mocked(canUserGuessPerson).mockResolvedValue(true);
    vi.mocked(canUserGuessTea).mockResolvedValue(true);
    vi.mocked(getDayForGuessing).mockResolvedValue(deinosDay);
    vi.mocked(getLastGuess).mockResolvedValue(null);
    vi.mocked(createTeaGuess).mockImplementation(async () => previousGuess() as never);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe("a first guess", () => {
    it("is stored with its fields, each tea section answered now", async () => {
      const result = await submit(fullGuess);

      expect(result.success, result.message).toBe(true);
      expect(result.message).toBe(SAVED);
      const { dayId, userId, values } = stored();
      expect({ dayId, userId }).toEqual({ dayId: DAY_ID, userId: USER_ID });
      expect(values).toEqual({
        ingredientIds: [apple.id, lemon.id].toSorted(),
        ingredientsAnsweredAt: MORNING,
        participationId: DEINOS,
        teaName: "Ruta del desierto",
        teaNameAnsweredAt: MORNING,
        teaType: TeaType.ROOIBOS,
        teaTypeAnsweredAt: MORNING,
      });
      expect(revalidatePath).toHaveBeenCalledTimes(1);
      expect(revalidatePath).toHaveBeenCalledWith(`/teaDay/${DAY_ID}`);
    });

    it("revalidates the page of the day it was sent for, never the list", async () => {
      const otherDayId = "day-2026-7";

      const result = await submitTeaGuess(otherDayId, null, toForm(fullGuess));

      expect(result.success, result.message).toBe(true);
      expect(revalidatePath).toHaveBeenCalledTimes(1);
      expect(revalidatePath).toHaveBeenCalledWith(`/teaDay/${otherDayId}`);
      expect(revalidatePath).not.toHaveBeenCalledWith("/teaDay");
    });

    it("scores a full right guess in the morning with every point", async () => {
      await submit(fullGuess);

      expect(stored().score).toEqual({
        ingredients: 250,
        person: 200,
        teaName: 250,
        teaType: 100,
        time: 200,
        total: 1000,
      });
    });

    it("stores the score of the stored guess against the day's answer", async () => {
      await submitAt(AFTERNOON, { ingredientIds: [apple.id], teaName: "Rooibos del desierto", teaType: "BLACK" });

      const { guess, score } = stored();
      expect(score).toEqual(calculateGuessScore(deinosAnswer, guess));
    });

    it("gives a tea section left out no answer time", async () => {
      await submit({ teaName: "Ruta del desierto" });

      expect(stored().values).toEqual({
        ingredientIds: [],
        ingredientsAnsweredAt: null,
        participationId: null,
        teaName: "Ruta del desierto",
        teaNameAnsweredAt: MORNING,
        teaType: null,
        teaTypeAnsweredAt: null,
      });
    });

    it("gives no time points to a person-only guess, even in the morning", async () => {
      await submit({ participationId: DEINOS });

      expect(stored().score).toEqual({ ingredients: 0, person: 200, teaName: 0, teaType: 0, time: 0, total: 200 });
    });

    it.each([
      { name: "a guest", participationId: GUEST },
      { name: "another participant", participationId: SONY },
    ])("accepts $name of the edition as the author", async ({ participationId }) => {
      const result = await submit({ participationId });

      expect(result.success, result.message).toBe(true);
      expect(stored().values.participationId).toBe(participationId);
    });

    it("reads the user's latest guess of that day", async () => {
      await submit(fullGuess);

      expect(getLastGuess).toHaveBeenCalledWith(USER_ID, DAY_ID);
    });

    it.each([Role.USER, Role.EXECUTEAVE, Role.ADMIN])("gives both checks the day and a %s viewer", async (role) => {
      vi.mocked(requireSession).mockResolvedValue(sessionOf(role));

      await submit(fullGuess);

      const viewer = expect.objectContaining({ role, userId: USER_ID });
      expect(canUserGuessPerson).toHaveBeenCalledWith(DAY_ID, viewer);
      expect(canUserGuessTea).toHaveBeenCalledWith(DAY_ID, viewer);
    });
  });

  describe("a later attempt starts from the latest one", () => {
    it("keeps the answer time of every tea section it does not change", async () => {
      storePrevious({
        participationId: SONY,
        teaName: "Ruta del desierto",
        teaNameAnsweredAt: EARLIER,
        teaType: TeaType.BLACK,
        teaTypeAnsweredAt: EARLIER,
      });

      const result = await submitAt(AFTERNOON, { teaType: TeaType.ROOIBOS });

      expect(result.success, result.message).toBe(true);
      expect(stored().values).toEqual({
        ingredientIds: [],
        ingredientsAnsweredAt: null,
        participationId: SONY,
        teaName: "Ruta del desierto",
        teaNameAnsweredAt: EARLIER,
        teaType: TeaType.ROOIBOS,
        teaTypeAnsweredAt: AFTERNOON,
      });
    });

    it("scores the kept sections by their own answer times", async () => {
      storePrevious({
        participationId: SONY,
        teaName: "Ruta del desierto",
        teaNameAnsweredAt: EARLIER,
        teaType: TeaType.BLACK,
        teaTypeAnsweredAt: EARLIER,
      });

      await submitAt(AFTERNOON, { teaType: TeaType.ROOIBOS });

      const { guess, score } = stored();
      // The name at 08:00 weighs 200, the type at 15:00 weighs 140: floor((250 × 200 + 100 × 140) / 600) = 106.
      expect(score).toEqual({ ingredients: 0, person: 0, teaName: 250, teaType: 100, time: 106, total: 456 });
      expect(score).toEqual(calculateGuessScore(deinosAnswer, guess));
    });

    it("scores a carried tea at its old time when only the person changes after the tea reveal", async () => {
      storePrevious({ participationId: SONY, teaName: "Ruta del desierto", teaNameAnsweredAt: EARLIER });
      vi.mocked(canUserGuessTea).mockResolvedValue(false);

      const result = await submitAt(NIGHT, { participationId: DEINOS });

      expect(result.success, result.message).toBe(true);
      const { guess, score, values } = stored();
      expect(values).toMatchObject({ participationId: DEINOS, teaNameAnsweredAt: EARLIER });
      // floor(250 × 200 / 600) = 83.
      expect(score).toEqual({ ingredients: 0, person: 200, teaName: 250, teaType: 0, time: 83, total: 533 });
      expect(score).toEqual(calculateGuessScore(deinosAnswer, guess));
    });

    it("answers now a carried tea section whose row has no answer time", async () => {
      storePrevious({ participationId: SONY, teaName: "Ruta del desierto" });

      await submitAt(AFTERNOON, { participationId: DEINOS });

      const { score, values } = stored();
      expect(values.teaNameAnsweredAt).toEqual(AFTERNOON);
      // floor(250 × 140 / 600) = 58.
      expect(score).toEqual({ ingredients: 0, person: 200, teaName: 250, teaType: 0, time: 58, total: 508 });
    });

    it("treats tea fields resent as they were like fields left out, ingredients in any order", async () => {
      storePrevious({ ...answeredEverything, participationId: SONY });

      await submitAt(AFTERNOON, { ...fullGuess, ingredientIds: [lemon.id, apple.id] });

      const { guess, score, values } = stored();
      expect(values).toMatchObject({
        ingredientsAnsweredAt: EARLIER,
        participationId: DEINOS,
        teaNameAnsweredAt: EARLIER,
        teaTypeAnsweredAt: EARLIER,
      });
      expect(score).toEqual(calculateGuessScore(deinosAnswer, guess));
      expect(score.total).toBe(1000);
    });

    it("answers changed ingredients now, compared as a set", async () => {
      storePrevious(answeredEverything);

      await submitAt(AFTERNOON, { ingredientIds: [apple.id, cinnamon.id] });

      const { guess, score, values } = stored();
      expect(values).toMatchObject({
        ingredientIds: [apple.id, cinnamon.id].toSorted(),
        ingredientsAnsweredAt: AFTERNOON,
        teaNameAnsweredAt: EARLIER,
      });
      expect(score).toEqual(calculateGuessScore(deinosAnswer, guess));
    });
  });

  describe("only the fields that change are checked", () => {
    it("lets a new tea through when the person may no longer be guessed but is resent unchanged", async () => {
      storePrevious({ participationId: DEINOS, teaName: "Chai", teaNameAnsweredAt: EARLIER });
      vi.mocked(canUserGuessPerson).mockResolvedValue(false);

      const result = await submit({ participationId: DEINOS, teaName: "Ruta del desierto" });

      expect(result.success, result.message).toBe(true);
      expect(createTeaGuess).toHaveBeenCalledTimes(1);
    });

    it("lets a new person through when the tea may no longer be guessed but is resent unchanged", async () => {
      storePrevious({ ...answeredEverything, participationId: SONY });
      vi.mocked(canUserGuessTea).mockResolvedValue(false);

      const result = await submit(fullGuess);

      expect(result.success, result.message).toBe(true);
      expect(createTeaGuess).toHaveBeenCalledTimes(1);
    });

    it("lets a new person through when the tea fields are left empty", async () => {
      storePrevious({ participationId: SONY, teaName: "Ruta del desierto", teaNameAnsweredAt: EARLIER });
      vi.mocked(canUserGuessTea).mockResolvedValue(false);

      const result = await submit({ participationId: DEINOS });

      expect(result.success, result.message).toBe(true);
      expect(createTeaGuess).toHaveBeenCalledTimes(1);
    });

    it("refuses a changed person with today's message, keeping what was typed", async () => {
      storePrevious({ participationId: SONY, teaName: "Ruta del desierto", teaNameAnsweredAt: EARLIER });
      vi.mocked(canUserGuessPerson).mockResolvedValue(false);

      const result = await submit({ participationId: DEINOS, teaName: "Ruta del desierto" });

      expect(result.success).toBe(false);
      expect(result.message).toBe(PERSON_CLOSED);
      expect(result.inputs).toMatchObject({ participationId: DEINOS, teaName: "Ruta del desierto" });
      expectNothingStored();
    });

    it.each([
      { name: "the name", typed: { participationId: DEINOS, teaName: "Chai" } },
      { name: "the type", typed: { participationId: DEINOS, teaType: TeaType.BLACK } },
      { name: "the ingredients", typed: { ingredientIds: [apple.id], participationId: DEINOS } },
    ])("refuses a changed tea ($name) with today's message, keeping what was typed", async ({ typed }) => {
      storePrevious(answeredEverything);
      vi.mocked(canUserGuessTea).mockResolvedValue(false);

      const result = await submit(typed);

      expect(result.success).toBe(false);
      expect(result.message).toBe(TEA_CLOSED);
      expect(result.inputs).toMatchObject({ participationId: DEINOS });
      expectNothingStored();
    });

    it("refuses an outsider's first guess with the person's message", async () => {
      vi.mocked(canUserGuessPerson).mockResolvedValue(false);
      vi.mocked(canUserGuessTea).mockResolvedValue(false);

      const result = await submit(fullGuess);

      expect(result.success).toBe(false);
      expect(result.message).toBe(PERSON_CLOSED);
      expectNothingStored();
    });

    it("refuses an outsider's tea-only first guess with the tea's message", async () => {
      vi.mocked(canUserGuessPerson).mockResolvedValue(false);
      vi.mocked(canUserGuessTea).mockResolvedValue(false);

      const result = await submit({ teaName: "Ruta del desierto" });

      expect(result.success).toBe(false);
      expect(result.message).toBe(TEA_CLOSED);
      expectNothingStored();
    });
  });

  describe("an attempt that changes nothing", () => {
    it.each([
      { name: "every field resent as it was, ingredients in another order", typed: fullGuess },
      { name: "only the person resent", typed: { participationId: DEINOS } },
      { name: "only the ingredients resent", typed: { ingredientIds: [apple.id, lemon.id] } },
      { name: "the name and the type resent", typed: { teaName: "Ruta del desierto", teaType: TeaType.ROOIBOS } },
    ])("is refused and stores nothing: $name", async ({ typed }) => {
      storePrevious(answeredEverything);
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      const result = await submit(typed);

      expect(result.success).toBe(false);
      expect(result.message).toBe("No has cambiado nada.");
      expect(result.inputs).toBeDefined();
      expect(result.inputs).toMatchObject(
        Object.fromEntries(Object.entries(typed).filter(([key]) => key !== "ingredientIds")),
      );
      expect(warn).toHaveBeenCalledWith("[submitTeaGuess] rejected: nothing changed");
      expectNothingStored();
    });

    it("is refused even when nothing it resends may be guessed any more", async () => {
      storePrevious(answeredEverything);
      vi.mocked(canUserGuessPerson).mockResolvedValue(false);
      vi.mocked(canUserGuessTea).mockResolvedValue(false);
      vi.spyOn(console, "warn").mockImplementation(() => {});

      const result = await submit(fullGuess);

      expect(result.success).toBe(false);
      expect(result.message).toBe("No has cambiado nada.");
      expect(result.inputs).toMatchObject({
        participationId: DEINOS,
        teaName: "Ruta del desierto",
        teaType: "ROOIBOS",
      });
      expectNothingStored();
    });

    it("is refused before the catalogue and the edition are checked", async () => {
      storePrevious({ ingredientIds: ["ghost-id"], participationId: SONY_2025 });
      vi.spyOn(console, "warn").mockImplementation(() => {});

      const result = await submit({ ingredientIds: ["ghost-id"], participationId: SONY_2025 });

      expect(result.message).toBe("No has cambiado nada.");
      expectNothingStored();
    });

    it("is stored when one ingredient differs", async () => {
      storePrevious(answeredEverything);

      const result = await submit({ ...fullGuess, ingredientIds: [apple.id] });

      expect(result.success, result.message).toBe(true);
      expect(createTeaGuess).toHaveBeenCalledTimes(1);
    });
  });

  describe("the checks against the database", () => {
    it("refuses an ingredient that is not in the catalogue", async () => {
      const result = await submit({ ingredientIds: [apple.id, "ghost-id"], teaName: "Ruta del desierto" });

      expect(result.success).toBe(false);
      expect(result.message).toBe(NOT_IN_CATALOGUE);
      expect(result.inputs).toMatchObject({ teaName: "Ruta del desierto" });
      expectNothingStored();
    });

    it.each([
      { name: "a participation of another edition", participationId: SONY_2025 },
      { name: "a participation that does not exist", participationId: "participation-ghost" },
    ])("refuses $name as the author", async ({ participationId }) => {
      const result = await submit({ participationId, teaName: "Ruta del desierto" });

      expect(result.success).toBe(false);
      expect(result.message).toBe(NOT_IN_EDITION);
      expect(result.inputs).toMatchObject({ participationId, teaName: "Ruta del desierto" });
      expectNothingStored();
    });

    it("refuses the guesser's own participation as the author", async () => {
      const result = await submit({ participationId: NITA });

      expect(result.success).toBe(false);
      expect(result.message).toBe(NOT_YOURSELF);
      expect(result.inputs).toMatchObject({ participationId: NITA });
      expectNothingStored();
    });

    it("refuses a changed author of another edition even when the previous one was valid", async () => {
      storePrevious({ participationId: DEINOS, teaName: "Ruta del desierto", teaNameAnsweredAt: EARLIER });

      const result = await submit({ participationId: SONY_2025 });

      expect(result.message).toBe(NOT_IN_EDITION);
      expectNothingStored();
    });

    it("does not check again an author carried unchanged from the previous guess", async () => {
      storePrevious({ participationId: SONY_2025, teaName: "Chai", teaNameAnsweredAt: EARLIER });

      const result = await submit({ teaName: "Ruta del desierto" });

      expect(result.success, result.message).toBe(true);
      expect(stored().values.participationId).toBe(SONY_2025);
    });

    it("does not check again an author resent unchanged", async () => {
      storePrevious({ participationId: SONY_2025, teaName: "Chai", teaNameAnsweredAt: EARLIER });

      const result = await submit({ participationId: SONY_2025, teaName: "Ruta del desierto" });

      expect(result.success, result.message).toBe(true);
      expect(stored().values.participationId).toBe(SONY_2025);
    });

    it("checks the windows first: a closed person window answers before the edition check", async () => {
      vi.mocked(canUserGuessPerson).mockResolvedValue(false);

      const result = await submit({ participationId: SONY_2025 });

      expect(result.message).toBe(PERSON_CLOSED);
      expectNothingStored();
    });

    it("checks the windows first: a closed tea window answers before the catalogue check", async () => {
      vi.mocked(canUserGuessTea).mockResolvedValue(false);

      const result = await submit({ ingredientIds: ["ghost-id"] });

      expect(result.message).toBe(TEA_CLOSED);
      expectNothingStored();
    });
  });

  describe("storing", () => {
    it("shows a conflict from the DAL as it is, keeping what was typed", async () => {
      vi.mocked(createTeaGuess).mockRejectedValue(new ConflictError(STALE));

      const result = await submit(fullGuess);

      expect(result.success).toBe(false);
      expect(result.message).toBe(STALE);
      expect(result.inputs).toMatchObject({ participationId: DEINOS, teaName: "Ruta del desierto" });
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it("never answers «Respuesta guardada» nor revalidates when saving fails unexpectedly", async () => {
      vi.mocked(createTeaGuess).mockRejectedValue(new Error("db down"));
      vi.spyOn(console, "error").mockImplementation(() => {});

      const result = await submit(fullGuess);

      expect(result.success).toBe(false);
      expect(result.message).toBe(GENERIC_ERROR);
      expect(revalidatePath).not.toHaveBeenCalled();
    });
  });

  describe("a failed answer keeps what was typed", () => {
    it("without a session, read before the session is asked for", async () => {
      vi.mocked(requireSession).mockRejectedValue(new UnauthenticatedError());

      const result = await submit(fullGuess);

      expect(result.success).toBe(false);
      expect(result.message).toBe("Debes iniciar sesión");
      expect(result.inputs).toMatchObject({
        ingredientIds: [apple.id, lemon.id],
        participationId: DEINOS,
        teaName: "Ruta del desierto",
        teaType: "ROOIBOS",
      });
      expect(getLastGuess).not.toHaveBeenCalled();
      expectNothingStored();
    });

    it("on a validation error, before the latest guess is read", async () => {
      const result = await submit({ participationId: "", teaName: "   " });

      expect(result.success).toBe(false);
      expect(result.errors).toBeDefined();
      expect(result.inputs).toMatchObject({ participationId: "", teaName: "   " });
      expect(getLastGuess).not.toHaveBeenCalled();
      expectNothingStored();
    });

    it.each([
      {
        message: "El nombre del té no puede pasar de 100 caracteres.",
        name: "a tea name over 100 characters",
        typed: { teaName: "a".repeat(101) },
      },
      {
        message: "Puedes elegir como mucho 10 ingredientes.",
        name: "more than 10 ingredients",
        typed: { ingredientIds: Array.from({ length: 11 }, (_, index) => `ingredient-${index}`) },
      },
    ])("on $name, with the field's message", async ({ message, typed }) => {
      const result = await submit(typed);

      expect(result.success).toBe(false);
      expect(JSON.stringify(result.errors)).toContain(message);
      expectNothingStored();
    });

    it.each([
      { day: null, name: "the day does not exist" },
      { day: { dayNumber: 1, participation: null, year: YEAR }, name: "nobody holds the day" },
      {
        day: { ...deinosDay, participation: { ...deinosDay.participation!, tea: null } },
        name: "the day has no tea",
      },
    ])("answers «Ese día no existe» when $name", async ({ day }) => {
      vi.mocked(getDayForGuessing).mockResolvedValue(day);

      const result = await submit({ teaName: "Ruta del desierto" });

      expect(result.success).toBe(false);
      expect(result.message).toBe("Ese día no existe");
      expect(result.inputs).toMatchObject({ teaName: "Ruta del desierto" });
      expectNothingStored();
    });

    it.each([
      {
        name: "reading the latest guess",
        step: () => vi.mocked(getLastGuess).mockRejectedValue(new Error("db down")),
      },
      { name: "saving the guess", step: () => vi.mocked(createTeaGuess).mockRejectedValue(new Error("db down")) },
    ])("when $name fails unexpectedly", async ({ step }) => {
      step();
      vi.spyOn(console, "error").mockImplementation(() => {});

      const result = await submit(fullGuess);

      expect(result.success).toBe(false);
      expect(result.message).toBe(GENERIC_ERROR);
      expect(result.inputs).toMatchObject({ participationId: DEINOS, teaName: "Ruta del desierto" });
    });
  });
});
