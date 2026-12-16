// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BadgeAward, BadgeSnapshot } from "@/lib/badge-awards";
import type { BadgeCatalogueEntry } from "@/lib/badge-catalogue";
import type { Viewer } from "@/lib/services/edition-access-service";

import { EditionStatus, Role } from "@/generated/prisma/enums";
import { toEditionBadgeCatalogue } from "@/lib/badge-catalogue";
import {
  getAllEditions,
  getBadges,
  getEditionBadgeSnapshot,
  getEditionInfo,
  getParticipationByUserId,
  getUserBadges,
  hasParticipation,
  markBadgeSeen as markBadgeSeenInDal,
  saveBadgeAwards,
} from "@/lib/dal";
import { ConflictError } from "@/lib/errors";
import { getBadgePage, markBadgeSeen, recalculateEditionBadges } from "@/lib/services/badge-service";

vi.mock("@/lib/dal", () => ({
  getAllEditions: vi.fn(),
  getBadges: vi.fn(),
  getEditionBadgeSnapshot: vi.fn(),
  getEditionInfo: vi.fn(),
  getParticipationByUserId: vi.fn(),
  getUserBadges: vi.fn(),
  hasParticipation: vi.fn(),
  markBadgeSeen: vi.fn(),
  saveBadgeAwards: vi.fn(),
}));

// The real catalogue unless a test gives more editions one, to see several sections; only 2026 has one in the code.
vi.mock("@/lib/badge-catalogue", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/badge-catalogue")>();
  return { ...actual, toEditionBadgeCatalogue: vi.fn(actual.toEditionBadgeCatalogue) };
});

const { toEditionBadgeCatalogue: toCodeCatalogue } =
  await vi.importActual<typeof import("@/lib/badge-catalogue")>("@/lib/badge-catalogue");

type LoadedBadge = Awaited<ReturnType<typeof getBadges>>[number];
type LoadedEdition = Awaited<ReturnType<typeof getAllEditions>>[number];
type LoadedParticipation = NonNullable<Awaited<ReturnType<typeof getParticipationByUserId>>>;
type LoadedUserBadge = Awaited<ReturnType<typeof getUserBadges>>[number];

const NOT_ACTIVE_2026 = "La edición 2026 no está activa: los logros solo se conceden con la edición en marcha.";

const CATALOGUE_2026: ReadonlyArray<BadgeCatalogueEntry> = toCodeCatalogue(2026) ?? [];
const CATALOGUE_KEYS = CATALOGUE_2026.map((badge) => badge.key);

/** What the DAL gives: the edition's keys in the database, ordered by key, not in page order. */
function badgeRows(keys: ReadonlyArray<string> = CATALOGUE_KEYS): Array<LoadedBadge> {
  return keys.toSorted().map((key) => ({ key }));
}

/** Gives these editions the 2026 catalogue in the code, and the rest none. */
function codeHasCatalogue(years: ReadonlyArray<number>) {
  vi.mocked(toEditionBadgeCatalogue).mockImplementation((year) => (years.includes(year) ? CATALOGUE_2026 : null));
}

function editionRow(year: number, status: EditionStatus): LoadedEdition {
  return {
    createdAt: new Date(`${year}-10-01T00:00:00Z`),
    name: `Advienté ${year}`,
    status,
    updatedAt: new Date(`${year}-10-01T00:00:00Z`),
    year,
  };
}

/** A stored row; a single date stands for every tier the row has reached, and the tiers above it have none. */
function userBadgeRow(
  userId: string,
  year: number,
  badgeKey: string,
  values: { progress: number; seenTier?: number; tier: number; tierReachedAt: Date | ReadonlyArray<Date | null> },
): LoadedUserBadge {
  const dates =
    values.tierReachedAt instanceof Date
      ? [1, 2, 3].map((tier) => (tier <= values.tier ? (values.tierReachedAt as Date) : null))
      : values.tierReachedAt;
  return {
    awardedAt: new Date(`${year}-12-01T19:00:00Z`),
    badgeKey,
    createdAt: new Date(`${year}-12-01T19:00:00Z`),
    progress: values.progress,
    seenTier: values.seenTier ?? 0,
    tier: values.tier,
    tier1ReachedAt: dates[0] ?? null,
    tier2ReachedAt: dates[1] ?? null,
    tier3ReachedAt: dates[2] ?? null,
    updatedAt: new Date(`${year}-12-01T19:00:00Z`),
    userId,
    year,
  };
}

function participationOf(userId: string, year: number, dayNumber: null | number): LoadedParticipation {
  const day = dayNumber === null ? null : { dayNumber, id: `day-${year}-${dayNumber}`, year };
  return {
    day,
    dayId: day?.id ?? null,
    guestName: null,
    id: `participation-${userId}-${year}`,
    tea: null,
    userId,
    year,
  } as unknown as LoadedParticipation;
}

/**
 * The editions in the database; every one with `catalogued` has Badge rows, the 2026 keys unless `keys` says
 * otherwise. Whether the code has a catalogue for it is up to `codeHasCatalogue` (by default, only 2026).
 */
function databaseHas(
  editions: Array<{
    catalogued: boolean;
    keys?: ReadonlyArray<string>;
    lastDayNumber?: number;
    status: EditionStatus;
    year: number;
  }>,
) {
  vi.mocked(getAllEditions).mockResolvedValue(
    [...editions].sort((a, b) => b.year - a.year).map(({ status, year }) => editionRow(year, status)),
  );
  vi.mocked(getBadges).mockImplementation(async (year) => {
    const edition = editions.find((candidate) => candidate.year === year && candidate.catalogued);
    return edition ? badgeRows(edition.keys) : [];
  });
  vi.mocked(getEditionInfo).mockImplementation(async (year) => {
    const edition = editions.find((candidate) => candidate.year === year);
    if (!edition) {
      throw new Error(`The edition ${year} does not exist.`);
    }
    return { lastDayNumber: edition.lastDayNumber ?? 25, status: edition.status, year };
  });
}

/** The viewer's enrolments, by year, kept consistent between `hasParticipation` and `getParticipationByUserId`. */
function viewerEnrolled(enrolments: Record<number, { dayNumber: null | number; userId: string }>) {
  vi.mocked(hasParticipation).mockImplementation(
    async (userId, year) => enrolments[year] !== undefined && enrolments[year].userId === userId,
  );
  vi.mocked(getParticipationByUserId).mockImplementation(async (userId, year) => {
    const enrolment = enrolments[year];
    return enrolment && enrolment.userId === userId ? participationOf(userId, year, enrolment.dayNumber) : null;
  });
}

function badgeOf<Badge extends { key: string }>(section: { badges: Array<Badge> }, key: string): Badge {
  const badge = section.badges.find((candidate) => candidate.key === key);
  if (!badge) {
    throw new Error(`No badge ${key} in the section`);
  }
  return badge;
}

const ana: Viewer = { role: Role.USER, userId: "ana-id" };
const manager: Viewer = { role: Role.EXECUTEAVE, userId: "manager-id" };
const admin: Viewer = { role: Role.ADMIN, userId: "admin-id" };

/**
 * Three days, so G = 2 for someone with a day and the thirds are 1, 2 and 3. Ana holds day 1, Bea day 2 and a
 * guest day 3. Ana guessed day 2 with the type right at 10:00 Madrid and nothing else.
 */
const ENROLLED_AT = new Date("2026-11-20T12:00:00+01:00");

function smallSnapshot(status: EditionStatus = EditionStatus.ACTIVE): BadgeSnapshot {
  const answeredAt = new Date("2026-12-02T09:00:00Z");
  return {
    days: [
      { dayNumber: 1, id: "day-1" },
      { dayNumber: 2, id: "day-2" },
      { dayNumber: 3, id: "day-3" },
    ],
    edition: { lastDayNumber: 3, status, year: 2026 },
    guesses: [
      {
        createdAt: answeredAt,
        dayId: "day-2",
        id: "guess-1",
        ingredientsAnsweredAt: answeredAt,
        ingredientsPoints: 0,
        personPoints: 0,
        points: 100,
        teaNameAnsweredAt: answeredAt,
        teaNamePoints: 0,
        teaTypeAnsweredAt: answeredAt,
        teaTypePoints: 100,
        userId: "ana-id",
      },
    ],
    participations: [
      { createdAt: ENROLLED_AT, dayId: "day-1", id: "participation-ana", story: null, userId: "ana-id" },
      { createdAt: ENROLLED_AT, dayId: "day-2", id: "participation-bea", story: null, userId: "bea-id" },
      { createdAt: ENROLLED_AT, dayId: "day-3", id: "participation-guest", story: null, userId: null },
    ],
    users: [
      { id: "ana-id", role: Role.USER, username: "Ana" },
      { id: "bea-id", role: Role.USER, username: "Bea" },
    ],
  };
}

// The tea reveals of days 1 and 2: 20:00 Madrid.
const DAY_1_REVEAL = new Date("2026-12-01T20:00:00+01:00");
const DAY_2_REVEAL = new Date("2026-12-02T20:00:00+01:00");
const BEFORE_FIRST_REVEAL = new Date("2026-12-01T19:59:00+01:00");

/**
 * What `smallSnapshot` earns once day 2 has been revealed and before the names are out: the enrolments are dated at
 * day 1's reveal, Ana's guess of day 2 at day 2's.
 */
const SMALL_SNAPSHOT_AWARDS_AFTER_DAY_2: Array<BadgeAward> = [
  { badgeKey: "participant", progress: 1, tier: 1, tierReachedAt: [DAY_1_REVEAL], userId: "ana-id" },
  { badgeKey: "guess-days", progress: 1, tier: 1, tierReachedAt: [DAY_2_REVEAL], userId: "ana-id" },
  { badgeKey: "tea-type", progress: 1, tier: 1, tierReachedAt: [DAY_2_REVEAL], userId: "ana-id" },
  { badgeKey: "early-guess", progress: 1, tier: 1, tierReachedAt: [DAY_2_REVEAL], userId: "ana-id" },
  { badgeKey: "whole-tea", progress: 100, tier: 1, tierReachedAt: [DAY_2_REVEAL], userId: "ana-id" },
  { badgeKey: "daily-leader", progress: 1, tier: 1, tierReachedAt: [DAY_2_REVEAL], userId: "ana-id" },
  { badgeKey: "participant", progress: 1, tier: 1, tierReachedAt: [DAY_1_REVEAL], userId: "bea-id" },
];

/** What `smallSnapshot` earns before any tea has been revealed: only the enrolments, dated at now for want of a reveal. */
const SMALL_SNAPSHOT_AWARDS_BEFORE_REVEALS: Array<BadgeAward> = [
  { badgeKey: "participant", progress: 1, tier: 1, tierReachedAt: [BEFORE_FIRST_REVEAL], userId: "ana-id" },
  { badgeKey: "participant", progress: 1, tier: 1, tierReachedAt: [BEFORE_FIRST_REVEAL], userId: "bea-id" },
];

const SAVED = { created: 6, raised: 0, updated: 0 };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(toEditionBadgeCatalogue).mockImplementation(toCodeCatalogue);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("recalculateEditionBadges", () => {
  function expectNoDalCall() {
    for (const dalFunction of [
      getAllEditions,
      getBadges,
      getEditionBadgeSnapshot,
      getEditionInfo,
      getParticipationByUserId,
      getUserBadges,
      hasParticipation,
      markBadgeSeenInDal,
      saveBadgeAwards,
    ]) {
      expect(dalFunction).not.toHaveBeenCalled();
    }
  }

  it.each([2025, 2027])("rejects %i, which has no catalogue, without calling the DAL", async (year) => {
    const attempt = recalculateEditionBadges(year, new Date("2026-12-02T21:00:00+01:00"));

    await expect(attempt).rejects.toBeInstanceOf(ConflictError);
    await expect(attempt).rejects.toThrow(`La edición ${year} no tiene logros.`);
    expectNoDalCall();
  });

  it("rejects an edition that does not exist without saving anything", async () => {
    vi.mocked(getEditionBadgeSnapshot).mockResolvedValue(null);

    const attempt = recalculateEditionBadges(2026, new Date("2026-12-02T21:00:00+01:00"));

    await expect(attempt).rejects.toBeInstanceOf(ConflictError);
    await expect(attempt).rejects.toThrow("La edición 2026 no existe.");
    expect(getEditionBadgeSnapshot).toHaveBeenCalledWith(2026);
    expect(saveBadgeAwards).not.toHaveBeenCalled();
  });

  it.each([EditionStatus.PREPARING, EditionStatus.ARCHIVED])(
    "rejects an edition in %s without saving anything",
    async (status) => {
      vi.mocked(getEditionBadgeSnapshot).mockResolvedValue(smallSnapshot(status));

      const attempt = recalculateEditionBadges(2026, new Date("2026-12-02T21:00:00+01:00"));

      await expect(attempt).rejects.toBeInstanceOf(ConflictError);
      await expect(attempt).rejects.toThrow(NOT_ACTIVE_2026);
      expect(getEditionBadgeSnapshot).toHaveBeenCalledWith(2026);
      expect(saveBadgeAwards).not.toHaveBeenCalled();
    },
  );

  it("saves the awards of an active edition with the year and the same now, and returns what was saved", async () => {
    const now = new Date("2026-12-02T21:00:00+01:00");
    vi.mocked(getEditionBadgeSnapshot).mockResolvedValue(smallSnapshot());
    vi.mocked(saveBadgeAwards).mockResolvedValue(SAVED);

    const result = await recalculateEditionBadges(2026, now);

    expect(result).toEqual(SAVED);
    expect(getEditionBadgeSnapshot).toHaveBeenCalledWith(2026);
    expect(saveBadgeAwards).toHaveBeenCalledOnce();
    const [year, awards, savedNow] = vi.mocked(saveBadgeAwards).mock.calls[0];
    expect(year).toBe(2026);
    expect(awards).toEqual(SMALL_SNAPSHOT_AWARDS_AFTER_DAY_2);
    expect(savedNow).toBe(now);
  });

  it("computes the awards at the now it is given: before the first reveal only the enrolments count", async () => {
    const now = BEFORE_FIRST_REVEAL;
    vi.mocked(getEditionBadgeSnapshot).mockResolvedValue(smallSnapshot());
    vi.mocked(saveBadgeAwards).mockResolvedValue({ created: 2, raised: 0, updated: 0 });

    await recalculateEditionBadges(2026, now);

    const [, awards, savedNow] = vi.mocked(saveBadgeAwards).mock.calls[0];
    expect(awards).toEqual(SMALL_SNAPSHOT_AWARDS_BEFORE_REVEALS);
    expect(savedNow).toBe(now);
  });

  it("lets a ConflictError from the DAL through as it is", async () => {
    const busy = new ConflictError(
      "Ya hay un recálculo de logros en marcha. Espera unos segundos y vuelve a intentarlo.",
    );
    vi.mocked(getEditionBadgeSnapshot).mockResolvedValue(smallSnapshot());
    vi.mocked(saveBadgeAwards).mockRejectedValue(busy);

    await expect(recalculateEditionBadges(2026, new Date("2026-12-02T21:00:00+01:00"))).rejects.toBe(busy);
  });

  it("uses getNow() when no now is given, for the awards and for the save", async () => {
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("ADVIENTEA_FAKE_NOW", "2026-12-02T21:00:00+01:00");
    vi.mocked(getEditionBadgeSnapshot).mockResolvedValue(smallSnapshot());
    vi.mocked(saveBadgeAwards).mockResolvedValue(SAVED);

    await recalculateEditionBadges(2026);

    const [year, awards, savedNow] = vi.mocked(saveBadgeAwards).mock.calls[0];
    expect(year).toBe(2026);
    expect(savedNow).toEqual(new Date("2026-12-02T21:00:00+01:00"));
    expect(awards).toEqual(SMALL_SNAPSHOT_AWARDS_AFTER_DAY_2);
  });

  it("uses the faked clock even when it falls before the first reveal", async () => {
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("ADVIENTEA_FAKE_NOW", "2026-12-01T19:59:00+01:00");
    vi.mocked(getEditionBadgeSnapshot).mockResolvedValue(smallSnapshot());
    vi.mocked(saveBadgeAwards).mockResolvedValue({ created: 2, raised: 0, updated: 0 });

    await recalculateEditionBadges(2026);

    const [, awards, savedNow] = vi.mocked(saveBadgeAwards).mock.calls[0];
    expect(savedNow).toEqual(new Date("2026-12-01T19:59:00+01:00"));
    expect(awards).toEqual(SMALL_SNAPSHOT_AWARDS_BEFORE_REVEALS);
  });
});

describe("getBadgePage", () => {
  it("is an empty list without editions", async () => {
    databaseHas([]);
    viewerEnrolled({});

    expect(await getBadgePage(ana)).toEqual([]);
  });

  it("is an empty list when no edition has rows in Badge, even with a catalogue in the code", async () => {
    codeHasCatalogue([2025, 2026]);
    databaseHas([
      { catalogued: false, status: EditionStatus.ACTIVE, year: 2026 },
      { catalogued: false, status: EditionStatus.ARCHIVED, year: 2025 },
    ]);
    viewerEnrolled({ 2025: { dayNumber: 3, userId: "ana-id" }, 2026: { dayNumber: 3, userId: "ana-id" } });

    expect(await getBadgePage(ana)).toEqual([]);
  });

  it("leaves out an edition with rows in Badge but no catalogue in the code", async () => {
    databaseHas([
      { catalogued: true, status: EditionStatus.ACTIVE, year: 2026 },
      { catalogued: true, status: EditionStatus.ARCHIVED, year: 2025 },
    ]);
    viewerEnrolled({ 2025: { dayNumber: 3, userId: "ana-id" }, 2026: { dayNumber: 3, userId: "ana-id" } });
    vi.mocked(getUserBadges).mockResolvedValue([]);

    const sections = await getBadgePage(ana);

    expect(sections.map((section) => section.year)).toEqual([2026]);
  });

  it("is an empty list when the only edition with rows in Badge has no catalogue in the code", async () => {
    codeHasCatalogue([]);
    databaseHas([{ catalogued: true, status: EditionStatus.ACTIVE, year: 2026 }]);
    viewerEnrolled({ 2026: { dayNumber: 3, userId: "ana-id" } });
    vi.mocked(getUserBadges).mockResolvedValue([]);

    expect(await getBadgePage(ana)).toEqual([]);
  });

  it("leaves out an edition in preparation even when it has a catalogue", async () => {
    codeHasCatalogue([2026, 2027]);
    databaseHas([
      { catalogued: true, status: EditionStatus.PREPARING, year: 2027 },
      { catalogued: true, status: EditionStatus.ACTIVE, year: 2026 },
    ]);
    viewerEnrolled({ 2026: { dayNumber: 3, userId: "ana-id" } });
    vi.mocked(getUserBadges).mockResolvedValue([]);

    const sections = await getBadgePage(ana);

    expect(sections.map((section) => section.year)).toEqual([2026]);
  });

  it("gives one section per catalogued edition, the latest first, active only for the running one", async () => {
    codeHasCatalogue([2024, 2025, 2026]);
    databaseHas([
      { catalogued: true, status: EditionStatus.ARCHIVED, year: 2025 },
      { catalogued: true, status: EditionStatus.ACTIVE, year: 2026 },
      { catalogued: false, status: EditionStatus.ARCHIVED, year: 2024 },
    ]);
    viewerEnrolled({ 2025: { dayNumber: 2, userId: "ana-id" }, 2026: { dayNumber: 3, userId: "ana-id" } });
    vi.mocked(getUserBadges).mockResolvedValue([]);

    const sections = await getBadgePage(ana);

    expect(sections.map((section) => section.year)).toEqual([2026, 2025]);
    expect(sections.map((section) => section.isActive)).toEqual([true, false]);
  });

  it("reads each insider edition's rows with the viewer's id and that year", async () => {
    codeHasCatalogue([2025, 2026]);
    databaseHas([
      { catalogued: true, status: EditionStatus.ARCHIVED, year: 2025 },
      { catalogued: true, status: EditionStatus.ACTIVE, year: 2026 },
    ]);
    viewerEnrolled({ 2025: { dayNumber: 2, userId: "ana-id" }, 2026: { dayNumber: 3, userId: "ana-id" } });
    vi.mocked(getUserBadges).mockImplementation(async (userId, year) =>
      year === 2025
        ? [
            userBadgeRow(userId, 2025, "participant", {
              progress: 1,
              tier: 1,
              tierReachedAt: new Date("2025-12-01T19:00:00Z"),
            }),
          ]
        : [],
    );

    const sections = await getBadgePage(ana);

    expect(vi.mocked(getUserBadges).mock.calls).toEqual(
      expect.arrayContaining([
        ["ana-id", 2025],
        ["ana-id", 2026],
      ]),
    );
    expect(getUserBadges).toHaveBeenCalledTimes(2);
    expect(sections.map((section) => section.earnedCount)).toEqual([0, 1]);
  });

  it("shows a USER who does not play the edition every badge at tier 0, without reading any of their rows", async () => {
    databaseHas([{ catalogued: true, lastDayNumber: 25, status: EditionStatus.ACTIVE, year: 2026 }]);
    viewerEnrolled({});
    vi.mocked(getUserBadges).mockResolvedValue([
      userBadgeRow("ana-id", 2026, "participant", { progress: 1, tier: 1, tierReachedAt: new Date() }),
    ]);

    const [section] = await getBadgePage(ana);

    expect(section.isInsider).toBe(false);
    expect(section.year).toBe(2026);
    expect(section.earnedCount).toBe(0);
    expect(section.badges.map((badge) => badge.key)).toEqual(CATALOGUE_KEYS);
    for (const badge of section.badges) {
      expect(badge).toMatchObject({ progress: 0, tier: 0 });
      expect(badge.tierReachedAt).toEqual(badge.thresholds.map(() => null));
    }
    expect(getUserBadges).not.toHaveBeenCalled();
    expect(getParticipationByUserId).not.toHaveBeenCalled();
  });

  it("gives someone who does not play the thresholds of N - 1 days", async () => {
    databaseHas([{ catalogued: true, lastDayNumber: 25, status: EditionStatus.ACTIVE, year: 2026 }]);
    viewerEnrolled({});

    const [section] = await getBadgePage(ana);

    expect(badgeOf(section, "tea-type").thresholds).toEqual([1, 8, 16]);
  });

  it.each([
    { name: "EXECUTEAVE", viewer: manager },
    { name: "ADMIN", viewer: admin },
  ])("counts a $name without an enrolment as an insider with the thresholds of N days", async ({ viewer }) => {
    databaseHas([{ catalogued: true, lastDayNumber: 25, status: EditionStatus.ACTIVE, year: 2026 }]);
    viewerEnrolled({});
    vi.mocked(getUserBadges).mockResolvedValue([
      userBadgeRow(viewer.userId, 2026, "guess-days", {
        progress: 9,
        tier: 2,
        tierReachedAt: new Date("2026-12-09T19:00:00Z"),
      }),
    ]);

    const [section] = await getBadgePage(viewer);

    expect(section.isInsider).toBe(true);
    expect(getUserBadges).toHaveBeenCalledWith(viewer.userId, 2026);
    expect(badgeOf(section, "tea-type").thresholds).toEqual([1, 9, 17]);
    expect(badgeOf(section, "guess-days")).toMatchObject({
      progress: 9,
      thresholds: [1, 9, 17],
      tier: 2,
      tierReachedAt: [new Date("2026-12-09T19:00:00Z"), new Date("2026-12-09T19:00:00Z"), null],
    });
    expect(section.earnedCount).toBe(1);
  });

  it("gives an enrolled USER with a day the thresholds of N - 1 days", async () => {
    databaseHas([{ catalogued: true, lastDayNumber: 25, status: EditionStatus.ACTIVE, year: 2026 }]);
    viewerEnrolled({ 2026: { dayNumber: 7, userId: "ana-id" } });
    vi.mocked(getUserBadges).mockResolvedValue([]);

    const [section] = await getBadgePage(ana);

    expect(section.isInsider).toBe(true);
    expect(getParticipationByUserId).toHaveBeenCalledWith("ana-id", 2026);
    expect(getUserBadges).toHaveBeenCalledWith("ana-id", 2026);
    expect(badgeOf(section, "tea-type").thresholds).toEqual([1, 8, 16]);
  });

  it("gives a manager enrolled with a day the thresholds of N - 1 days", async () => {
    databaseHas([{ catalogued: true, lastDayNumber: 26, status: EditionStatus.ACTIVE, year: 2026 }]);
    viewerEnrolled({ 2026: { dayNumber: 1, userId: "manager-id" } });
    vi.mocked(getUserBadges).mockResolvedValue([]);

    const [section] = await getBadgePage(manager);

    expect(section.isInsider).toBe(true);
    expect(badgeOf(section, "tea-type").thresholds).toEqual([1, 9, 17]);
  });

  it.each([
    { dayNumber: null, name: "without a day" },
    { dayNumber: 30, name: "with a day above the last one" },
  ])("gives an enrolled USER $name the thresholds of N days", async ({ dayNumber }) => {
    databaseHas([{ catalogued: true, lastDayNumber: 25, status: EditionStatus.ACTIVE, year: 2026 }]);
    viewerEnrolled({ 2026: { dayNumber, userId: "ana-id" } });
    vi.mocked(getUserBadges).mockResolvedValue([]);

    const [section] = await getBadgePage(ana);

    expect(section.isInsider).toBe(true);
    expect(badgeOf(section, "tea-type").thresholds).toEqual([1, 9, 17]);
  });

  it("counts as earned only the badges with tier 1 or more", async () => {
    databaseHas([{ catalogued: true, lastDayNumber: 25, status: EditionStatus.ACTIVE, year: 2026 }]);
    viewerEnrolled({ 2026: { dayNumber: 7, userId: "ana-id" } });
    vi.mocked(getUserBadges).mockResolvedValue([
      userBadgeRow("ana-id", 2026, "participant", {
        progress: 1,
        tier: 1,
        tierReachedAt: new Date("2026-12-01T19:00:00Z"),
      }),
      userBadgeRow("ana-id", 2026, "tea-type", {
        progress: 9,
        tier: 2,
        tierReachedAt: new Date("2026-12-10T19:00:00Z"),
      }),
      userBadgeRow("ana-id", 2026, "daily-leader", {
        progress: 3,
        tier: 3,
        tierReachedAt: new Date("2026-12-11T19:00:00Z"),
      }),
    ]);

    const [section] = await getBadgePage(ana);

    expect(section.badges).toHaveLength(12);
    expect(section.earnedCount).toBe(3);
    expect(section.badges.filter((badge) => badge.tier === 0)).toHaveLength(9);
  });

  it("lists the twelve badges in the code's order, with the code's names and descriptions and the viewer's row", async () => {
    databaseHas([{ catalogued: true, lastDayNumber: 25, status: EditionStatus.ACTIVE, year: 2026 }]);
    viewerEnrolled({ 2026: { dayNumber: 7, userId: "ana-id" } });
    const participantReached = new Date("2026-12-01T19:00:00Z");
    const teaTypeReached = new Date("2026-12-10T19:00:00Z");
    const authorReached = new Date("2026-12-25T19:00:00Z");
    vi.mocked(getUserBadges).mockResolvedValue([
      userBadgeRow("ana-id", 2026, "author", { progress: 17, tier: 3, tierReachedAt: authorReached }),
      userBadgeRow("ana-id", 2026, "participant", { progress: 1, tier: 1, tierReachedAt: participantReached }),
      userBadgeRow("ana-id", 2026, "tea-type", { progress: 10, tier: 2, tierReachedAt: teaTypeReached }),
    ]);

    const [section] = await getBadgePage(ana);

    expect(CATALOGUE_2026).toHaveLength(12);
    expect(section.badges.map(({ description, key, name }) => ({ description, key, name }))).toEqual(CATALOGUE_2026);
    expect(badgeOf(section, "participant")).toMatchObject({
      progress: 1,
      thresholds: [1],
      tier: 1,
      tierReachedAt: [participantReached],
    });
    expect(badgeOf(section, "tea-type")).toMatchObject({
      progress: 10,
      tier: 2,
      tierReachedAt: [teaTypeReached, teaTypeReached, null],
    });
    expect(badgeOf(section, "author")).toMatchObject({
      progress: 17,
      tier: 3,
      tierReachedAt: [authorReached, authorReached, authorReached],
    });
    expect(badgeOf(section, "tea-name")).toMatchObject({ progress: 0, tier: 0, tierReachedAt: [null, null, null] });
  });

  it("follows the code's order, not the key order the database gives", async () => {
    databaseHas([{ catalogued: true, lastDayNumber: 25, status: EditionStatus.ACTIVE, year: 2026 }]);
    viewerEnrolled({});

    const [section] = await getBadgePage(ana);

    expect(section.badges.map((badge) => badge.key)).toEqual(CATALOGUE_KEYS);
    expect(section.badges.map((badge) => badge.key)).not.toEqual(CATALOGUE_KEYS.toSorted());
  });

  it("takes the new InTéligenTé description from the code", async () => {
    databaseHas([{ catalogued: true, lastDayNumber: 25, status: EditionStatus.ACTIVE, year: 2026 }]);
    viewerEnrolled({});

    const [section] = await getBadgePage(ana);

    expect(badgeOf(section, "whole-tea")).toMatchObject({
      description: "Tu mejor día en puntos del Té",
      name: "InTéligenTé",
    });
  });

  it("leaves out a key the database has and the code does not", async () => {
    databaseHas([
      {
        catalogued: true,
        keys: [...CATALOGUE_KEYS, "retired-badge"],
        lastDayNumber: 25,
        status: EditionStatus.ACTIVE,
        year: 2026,
      },
    ]);
    viewerEnrolled({ 2026: { dayNumber: 7, userId: "ana-id" } });
    vi.mocked(getUserBadges).mockResolvedValue([
      userBadgeRow("ana-id", 2026, "retired-badge", {
        progress: 1,
        tier: 1,
        tierReachedAt: new Date("2026-12-01T19:00:00Z"),
      }),
    ]);

    const [section] = await getBadgePage(ana);

    expect(section.badges.map((badge) => badge.key)).toEqual(CATALOGUE_KEYS);
    expect(section.earnedCount).toBe(0);
  });

  it("leaves out a code entry the database has no row for, keeping the rest in the code's order", async () => {
    databaseHas([
      {
        catalogued: true,
        keys: CATALOGUE_KEYS.filter((key) => key !== "author" && key !== "late-guess"),
        lastDayNumber: 25,
        status: EditionStatus.ACTIVE,
        year: 2026,
      },
    ]);
    viewerEnrolled({ 2026: { dayNumber: 7, userId: "ana-id" } });
    vi.mocked(getUserBadges).mockResolvedValue([
      userBadgeRow("ana-id", 2026, "author", {
        progress: 17,
        tier: 3,
        tierReachedAt: new Date("2026-12-25T19:00:00Z"),
      }),
      userBadgeRow("ana-id", 2026, "tea-type", {
        progress: 9,
        tier: 2,
        tierReachedAt: new Date("2026-12-10T19:00:00Z"),
      }),
    ]);

    const [section] = await getBadgePage(ana);

    expect(section.badges.map((badge) => badge.key)).toEqual(
      CATALOGUE_KEYS.filter((key) => key !== "author" && key !== "late-guess"),
    );
    expect(section.earnedCount).toBe(1);
  });

  it("marks as unseen the viewer's badges whose current tier has not been opened", async () => {
    databaseHas([{ catalogued: true, lastDayNumber: 25, status: EditionStatus.ACTIVE, year: 2026 }]);
    viewerEnrolled({ 2026: { dayNumber: 7, userId: "ana-id" } });
    const reachedAt = new Date("2026-12-10T19:00:00Z");
    vi.mocked(getUserBadges).mockResolvedValue([
      userBadgeRow("ana-id", 2026, "participant", { progress: 1, seenTier: 1, tier: 1, tierReachedAt: reachedAt }),
      userBadgeRow("ana-id", 2026, "tea-type", { progress: 9, seenTier: 1, tier: 2, tierReachedAt: reachedAt }),
      userBadgeRow("ana-id", 2026, "guess-days", { progress: 1, seenTier: 0, tier: 1, tierReachedAt: reachedAt }),
    ]);

    const [section] = await getBadgePage(ana);

    expect(badgeOf(section, "participant").isUnseen).toBe(false);
    expect(badgeOf(section, "tea-type").isUnseen).toBe(true);
    expect(badgeOf(section, "guess-days").isUnseen).toBe(true);
    expect(badgeOf(section, "author").isUnseen).toBe(false);
  });

  it("marks nothing as unseen for someone who does not play the edition", async () => {
    databaseHas([{ catalogued: true, lastDayNumber: 25, status: EditionStatus.ACTIVE, year: 2026 }]);
    viewerEnrolled({});

    const [section] = await getBadgePage(ana);

    expect(section.badges.every((badge) => badge.isUnseen === false)).toBe(true);
  });

  it("hands over each tier's own date", async () => {
    databaseHas([{ catalogued: true, lastDayNumber: 25, status: EditionStatus.ACTIVE, year: 2026 }]);
    viewerEnrolled({ 2026: { dayNumber: 7, userId: "ana-id" } });
    const first = new Date("2026-12-02T19:00:00Z");
    const second = new Date("2026-12-08T19:00:00Z");
    const third = new Date("2026-12-15T19:00:00Z");
    vi.mocked(getUserBadges).mockResolvedValue([
      userBadgeRow("ana-id", 2026, "whole-tea", { progress: 800, tier: 3, tierReachedAt: [first, second, third] }),
      userBadgeRow("ana-id", 2026, "tea-type", { progress: 9, tier: 2, tierReachedAt: [first, third, null] }),
    ]);

    const [section] = await getBadgePage(ana);

    expect(badgeOf(section, "whole-tea").tierReachedAt).toEqual([first, second, third]);
    expect(badgeOf(section, "tea-type").tierReachedAt).toEqual([first, third, null]);
  });

  describe("the state of each edition", () => {
    function fakeNow(iso: string) {
      vi.stubEnv("VERCEL_ENV", "");
      vi.stubEnv("ADVIENTEA_FAKE_NOW", iso);
    }

    it("is neither finished nor with the names out before the last day's names reveal", async () => {
      fakeNow("2026-12-25T19:59:00+01:00");
      databaseHas([{ catalogued: true, lastDayNumber: 25, status: EditionStatus.ACTIVE, year: 2026 }]);
      viewerEnrolled({ 2026: { dayNumber: 7, userId: "ana-id" } });
      vi.mocked(getUserBadges).mockResolvedValue([]);

      const [section] = await getBadgePage(ana);

      expect(section).toMatchObject({
        isFinished: false,
        isNameReleased: false,
        lastRevealAt: new Date("2026-12-25T20:00:00+01:00"),
      });
    });

    it("is finished and has the names out from the last day's names reveal on, though still active", async () => {
      fakeNow("2026-12-25T20:00:00+01:00");
      databaseHas([{ catalogued: true, lastDayNumber: 25, status: EditionStatus.ACTIVE, year: 2026 }]);
      viewerEnrolled({ 2026: { dayNumber: 7, userId: "ana-id" } });
      vi.mocked(getUserBadges).mockResolvedValue([]);

      const [section] = await getBadgePage(ana);

      expect(section).toMatchObject({
        isActive: true,
        isFinished: true,
        isNameReleased: true,
        lastRevealAt: new Date("2026-12-25T20:00:00+01:00"),
      });
    });

    it("takes the names reveal from the edition's own last day, into January when it runs that long", async () => {
      fakeNow("2026-12-10T12:00:00+01:00");
      databaseHas([{ catalogued: true, lastDayNumber: 33, status: EditionStatus.ACTIVE, year: 2026 }]);
      viewerEnrolled({ 2026: { dayNumber: 7, userId: "ana-id" } });
      vi.mocked(getUserBadges).mockResolvedValue([]);

      const [section] = await getBadgePage(ana);

      expect(section.lastRevealAt).toEqual(new Date("2027-01-02T20:00:00+01:00"));
      expect(section.isFinished).toBe(false);
    });

    it("treats an archived edition as finished with the names out, whatever the clock says", async () => {
      fakeNow("2026-12-10T12:00:00+01:00");
      codeHasCatalogue([2025, 2026]);
      databaseHas([
        { catalogued: true, lastDayNumber: 24, status: EditionStatus.ARCHIVED, year: 2025 },
        { catalogued: true, lastDayNumber: 26, status: EditionStatus.ARCHIVED, year: 2026 },
      ]);
      viewerEnrolled({ 2025: { dayNumber: 2, userId: "ana-id" }, 2026: { dayNumber: 3, userId: "ana-id" } });
      vi.mocked(getUserBadges).mockResolvedValue([]);

      const sections = await getBadgePage(ana);

      expect(
        sections.map(({ isFinished, isNameReleased, lastRevealAt, year }) => ({
          isFinished,
          isNameReleased,
          lastRevealAt,
          year,
        })),
      ).toEqual([
        { isFinished: true, isNameReleased: true, lastRevealAt: new Date("2026-12-26T20:00:00+01:00"), year: 2026 },
        { isFinished: true, isNameReleased: true, lastRevealAt: new Date("2025-12-24T20:00:00+01:00"), year: 2025 },
      ]);
    });

    it("gives the same state to someone who does not play the edition", async () => {
      fakeNow("2026-12-26T09:00:00+01:00");
      databaseHas([{ catalogued: true, lastDayNumber: 25, status: EditionStatus.ACTIVE, year: 2026 }]);
      viewerEnrolled({});

      const [section] = await getBadgePage(ana);

      expect(section).toMatchObject({
        isFinished: true,
        isInsider: false,
        isNameReleased: true,
        lastRevealAt: new Date("2026-12-25T20:00:00+01:00"),
      });
    });
  });
});

describe("markBadgeSeen", () => {
  it("marks the badge seen for the viewer's own id, that year and that key", async () => {
    vi.mocked(markBadgeSeenInDal).mockResolvedValue(undefined);

    await markBadgeSeen(ana, 2026, "tea-type");

    expect(markBadgeSeenInDal).toHaveBeenCalledOnce();
    expect(markBadgeSeenInDal).toHaveBeenCalledWith("ana-id", 2026, "tea-type");
  });

  it.each([
    { name: "EXECUTEAVE", viewer: manager },
    { name: "ADMIN", viewer: admin },
  ])("passes a $name's own id too, never anyone else's", async ({ viewer }) => {
    vi.mocked(markBadgeSeenInDal).mockResolvedValue(undefined);

    await markBadgeSeen(viewer, 2026, "author");

    expect(markBadgeSeenInDal).toHaveBeenCalledWith(viewer.userId, 2026, "author");
  });

  it("passes only the id, never the viewer or its role", async () => {
    vi.mocked(markBadgeSeenInDal).mockResolvedValue(undefined);

    await markBadgeSeen(admin, 2026, "participant");

    const [userId] = vi.mocked(markBadgeSeenInDal).mock.calls[0];
    expect(userId).toBe("admin-id");
    expect(vi.mocked(markBadgeSeenInDal).mock.calls[0]).toHaveLength(3);
  });

  it("resolves to nothing and writes nothing else", async () => {
    vi.mocked(markBadgeSeenInDal).mockResolvedValue(undefined);

    await expect(markBadgeSeen(ana, 2026, "tea-type")).resolves.toBeUndefined();

    expect(saveBadgeAwards).not.toHaveBeenCalled();
  });

  it("lets an error from the DAL through as it is", async () => {
    const failure = new Error("connection refused");
    vi.mocked(markBadgeSeenInDal).mockRejectedValue(failure);

    await expect(markBadgeSeen(ana, 2026, "tea-type")).rejects.toBe(failure);
  });
});
