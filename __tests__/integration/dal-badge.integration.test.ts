import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Day, Prisma, User, UserBadge } from "@/generated/prisma/client";
import { EditionStatus, Role, TeaType } from "@/generated/prisma/enums";
import { BadgeAward } from "@/lib/badge-awards";
import { BADGE_KEYS, BadgeKey, BadgeTier } from "@/lib/badge-rules";
import {
  BADGE_LOCK_NAMESPACE,
  getBadges,
  getEditionBadgeSnapshot,
  getUserBadges,
  markBadgeSeen,
  saveBadgeAwards,
  upsertEdition,
} from "@/lib/dal";
import { ConflictError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { resetDatabase } from "@/lib/tests/test-utils";

import { seedDatabase } from "../../prisma/seed-data";

// The shared setup seeds 2025; these tests need 2026, the only edition with a badge catalogue. The 2026 seed leaves
// that edition active with five participations: day 1 Deinos (EXECUTEAVE), day 2 the guest «Anónimo», days 3, 4
// and 5 Ñita, Sony and mikoalilla (USER); CarlosC (ADMIN) is not enrolled. Guesses go straight to the database.

const LOCK_BUSY = "Ya hay un recálculo de logros en marcha. Espera unos segundos y vuelve a intentarlo.";
const DATA_CHANGED = "Los datos han cambiado durante el recálculo. Vuelve a intentarlo.";

function notActive(year: number): string {
  return `La edición ${year} no está activa: los logros solo se conceden con la edición en marcha.`;
}

const FIRST_RUN = new Date("2026-12-03T20:30:00+01:00");
const SECOND_RUN = new Date("2026-12-04T20:30:00+01:00");
const THIRD_RUN = new Date("2026-12-05T20:30:00+01:00");

// The tea reveals of days 1 to 3, the dates awards carry for their tiers unless a test gives others.
const REVEAL_1 = new Date("2026-12-01T20:00:00+01:00");
const REVEAL_2 = new Date("2026-12-02T20:00:00+01:00");
const REVEAL_3 = new Date("2026-12-03T20:00:00+01:00");
const REVEALS = [REVEAL_1, REVEAL_2, REVEAL_3];

class Rollback extends Error {}

describe("dal Badge", () => {
  let admin: User;
  let manager: User;
  let nita: User;
  let sony: User;
  let miko: User;
  let days: Array<Day>;

  beforeEach(async () => {
    await resetDatabase();
    await seedDatabase({ accounts: false, year: 2026 });
    admin = await prisma.user.findUniqueOrThrow({ where: { username: "CarlosC" } });
    manager = await prisma.user.findUniqueOrThrow({ where: { username: "Deinos" } });
    nita = await prisma.user.findUniqueOrThrow({ where: { username: "Ñita" } });
    sony = await prisma.user.findUniqueOrThrow({ where: { username: "Sony" } });
    miko = await prisma.user.findUniqueOrThrow({ where: { username: "mikoalilla" } });
    days = await prisma.day.findMany({ orderBy: { dayNumber: "asc" }, where: { year: 2026 } });
  });

  function day(dayNumber: number): Day {
    return days.find((candidate) => candidate.dayNumber === dayNumber)!;
  }

  /** A guess row with every section present (a 2026 row) unless the fields say otherwise. */
  async function storeGuess(user: User, dayId: string, fields: Partial<Prisma.TeaGuessUncheckedCreateInput> = {}) {
    return prisma.teaGuess.create({
      data: {
        dayId,
        ingredientsPoints: 0,
        personPoints: 0,
        points: 0,
        teaNamePoints: 0,
        teaTypePoints: 0,
        timePoints: 0,
        userId: user.id,
        ...fields,
      },
    });
  }

  async function createAccount(username: string, role: Role = Role.USER): Promise<User> {
    return prisma.user.create({
      data: { email: `${encodeURIComponent(username).toLowerCase()}@example.com`, role, username },
    });
  }

  function award(
    user: string | User,
    badgeKey: BadgeKey,
    tier: BadgeTier,
    progress: number,
    tierReachedAt: ReadonlyArray<Date> = REVEALS.slice(0, tier),
  ): BadgeAward {
    return { badgeKey, progress, tier, tierReachedAt, userId: typeof user === "string" ? user : user.id };
  }

  async function grant(user: User, badgeKey: string, year = 2026, at = FIRST_RUN) {
    return prisma.userBadge.create({
      data: { awardedAt: at, badgeKey, progress: 1, tier: 1, tier1ReachedAt: at, userId: user.id, year },
    });
  }

  async function datesOf(user: User, badgeKey: BadgeKey): Promise<Array<Date | null>> {
    const row = await storedBadge(user, badgeKey);
    return [row.tier1ReachedAt, row.tier2ReachedAt, row.tier3ReachedAt];
  }

  async function storedBadge(user: User, badgeKey: BadgeKey, year = 2026): Promise<UserBadge> {
    return prisma.userBadge.findUniqueOrThrow({ where: { userId_year_badgeKey: { badgeKey, userId: user.id, year } } });
  }

  async function allStoredBadges(): Promise<Array<UserBadge>> {
    return prisma.userBadge.findMany({ orderBy: [{ userId: "asc" }, { year: "asc" }, { badgeKey: "asc" }] });
  }

  async function caught(promise: Promise<unknown>): Promise<unknown> {
    return promise.then(
      () => undefined,
      (reason: unknown) => reason,
    );
  }

  describe("getBadges", () => {
    it("returns the twelve keys of 2026, and only the keys, ordered by key", async () => {
      const badges = await getBadges(2026);

      expect(badges).toEqual(BADGE_KEYS.toSorted().map((key) => ({ key })));
    });

    it("returns an empty list for a year without a catalogue", async () => {
      expect(await getBadges(2025)).toEqual([]);
      expect(await getBadges(2031)).toEqual([]);
    });
  });

  describe("getUserBadges", () => {
    // A grant in another year needs that year's catalogue row; the reset never deletes Badge, so the test removes it.
    afterEach(async () => {
      await prisma.userBadge.deleteMany({ where: { year: 2025 } });
      await prisma.badge.deleteMany({ where: { year: 2025 } });
    });

    it("returns the user's rows of that edition and nobody else's", async () => {
      await grant(nita, "participant");
      await grant(nita, "guess-days");
      await grant(sony, "participant");

      const badges = await getUserBadges(nita.id, 2026);

      expect(badges.map((badge) => badge.badgeKey).sort()).toEqual(["guess-days", "participant"]);
      expect(badges.every((badge) => badge.userId === nita.id && badge.year === 2026)).toBe(true);
    });

    it("leaves out the user's rows of another edition", async () => {
      await upsertEdition(2025, EditionStatus.ARCHIVED);
      await prisma.badge.create({
        data: { key: "participant", year: 2025 },
      });
      await grant(nita, "participant", 2025);
      await grant(nita, "tea-type");

      const badges = await getUserBadges(nita.id, 2026);

      expect(badges.map(({ badgeKey, year }) => ({ badgeKey, year }))).toEqual([{ badgeKey: "tea-type", year: 2026 }]);
      expect(await getUserBadges(nita.id, 2025)).toHaveLength(1);
    });

    it("returns an empty list for a user with no rows", async () => {
      await grant(nita, "participant");

      expect(await getUserBadges(miko.id, 2026)).toEqual([]);
      expect(await getUserBadges(nita.id, 2031)).toEqual([]);
    });
  });

  describe("getEditionBadgeSnapshot", () => {
    it("returns null for a year with no edition", async () => {
      expect(await getEditionBadgeSnapshot(2031)).toBeNull();
    });

    it("gives the edition its status and as many days as participations", async () => {
      const snapshot = await getEditionBadgeSnapshot(2026);

      expect(snapshot?.edition).toMatchObject({ lastDayNumber: 5, status: EditionStatus.ACTIVE, year: 2026 });
    });

    it("counts participations, not days, for the last day number", async () => {
      // A row above the last day is a leftover: it does not raise N, but the snapshot still carries it.
      const leftover = await prisma.day.create({ data: { dayNumber: 6, year: 2026 } });
      const newcomer = await createAccount("Recién");
      await prisma.participation.create({ data: { userId: newcomer.id, year: 2026 } });

      const snapshot = await getEditionBadgeSnapshot(2026);

      expect(snapshot?.edition.lastDayNumber).toBe(6);
      expect(snapshot?.days.map((row) => row.dayNumber).sort()).toEqual([1, 2, 3, 4, 5, 6]);
      expect(snapshot?.days.find((row) => row.dayNumber === 6)?.id).toBe(leftover.id);
    });

    it("carries every day row of the edition with its id and number", async () => {
      const snapshot = await getEditionBadgeSnapshot(2026);

      expect(
        snapshot?.days.map(({ dayNumber, id }) => ({ dayNumber, id })).sort((a, b) => a.dayNumber - b.dayNumber),
      ).toEqual(days.map(({ dayNumber, id }) => ({ dayNumber, id })));
    });

    it("carries every participation, the guest's with no user", async () => {
      const snapshot = await getEditionBadgeSnapshot(2026);
      const stored = await prisma.participation.findMany({ where: { year: 2026 } });

      const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);
      expect(snapshot?.participations.map(({ dayId, id, userId }) => ({ dayId, id, userId })).sort(byId)).toEqual(
        stored.map(({ dayId, id, userId }) => ({ dayId, id, userId })).sort(byId),
      );
      expect(snapshot?.participations.find((participation) => participation.dayId === day(2).id)?.userId).toBeNull();
    });

    it("carries when each participation was created", async () => {
      const snapshot = await getEditionBadgeSnapshot(2026);
      const stored = await prisma.participation.findMany({ where: { year: 2026 } });

      expect(snapshot?.participations).toHaveLength(stored.length);
      for (const participation of stored) {
        expect(snapshot?.participations.find((candidate) => candidate.id === participation.id)?.createdAt).toEqual(
          participation.createdAt,
        );
      }
    });

    it("carries both attempts of the same user on the same day, with their sections and answer times", async () => {
      const first = await storeGuess(nita, day(1).id, {
        createdAt: new Date("2026-12-01T09:00:00+01:00"),
        points: 100,
        teaNameAnsweredAt: new Date("2026-12-01T09:00:00+01:00"),
        teaTypeAnsweredAt: new Date("2026-12-01T09:00:00+01:00"),
        teaTypePoints: 100,
      });
      const second = await storeGuess(nita, day(1).id, {
        createdAt: new Date("2026-12-01T15:00:00+01:00"),
        ingredientsAnsweredAt: new Date("2026-12-01T15:00:00+01:00"),
        ingredientsPoints: 125,
        personPoints: 200,
        points: 525,
        teaNameAnsweredAt: new Date("2026-12-01T09:00:00+01:00"),
        teaNamePoints: 100,
        teaTypeAnsweredAt: new Date("2026-12-01T09:00:00+01:00"),
        teaTypePoints: 100,
      });

      const snapshot = await getEditionBadgeSnapshot(2026);

      expect(snapshot?.guesses).toHaveLength(2);
      for (const stored of [first, second]) {
        expect(snapshot?.guesses.find((guess) => guess.id === stored.id)).toMatchObject({
          createdAt: stored.createdAt,
          dayId: day(1).id,
          id: stored.id,
          ingredientsAnsweredAt: stored.ingredientsAnsweredAt,
          ingredientsPoints: stored.ingredientsPoints,
          personPoints: stored.personPoints,
          points: stored.points,
          teaNameAnsweredAt: stored.teaNameAnsweredAt,
          teaNamePoints: stored.teaNamePoints,
          teaTypeAnsweredAt: stored.teaTypeAnsweredAt,
          teaTypePoints: stored.teaTypePoints,
          userId: nita.id,
        });
      }
    });

    it("carries rows without sections as they are, nulls included", async () => {
      const legacy = await prisma.teaGuess.create({ data: { dayId: day(3).id, points: 300, userId: sony.id } });

      const snapshot = await getEditionBadgeSnapshot(2026);

      expect(snapshot?.guesses.find((guess) => guess.id === legacy.id)).toMatchObject({
        ingredientsAnsweredAt: null,
        ingredientsPoints: null,
        personPoints: null,
        points: 300,
        teaNameAnsweredAt: null,
        teaNamePoints: null,
        teaTypeAnsweredAt: null,
        teaTypePoints: null,
      });
    });

    it("leaves out the days and guesses of another edition", async () => {
      await upsertEdition(2025, EditionStatus.ARCHIVED);
      const otherDay = await prisma.day.create({ data: { dayNumber: 1, year: 2025 } });
      const otherGuess = await storeGuess(nita, otherDay.id, { points: 250, teaNamePoints: 250 });
      const ownGuess = await storeGuess(nita, day(1).id);

      const snapshot = await getEditionBadgeSnapshot(2026);

      expect(snapshot?.days.map((row) => row.id)).not.toContain(otherDay.id);
      expect(snapshot?.guesses.map((guess) => guess.id)).toEqual([ownGuess.id]);
      expect(snapshot?.guesses.map((guess) => guess.id)).not.toContain(otherGuess.id);
    });

    it("lists the enrolled accounts and whoever guessed in the edition, once each, with id, role and username", async () => {
      const outsider = await createAccount("Extraño");
      const otherEditionPlayer = await createAccount("Ajeno");
      await upsertEdition(2025, EditionStatus.ARCHIVED);
      const otherDay = await prisma.day.create({ data: { dayNumber: 1, year: 2025 } });
      await storeGuess(otherEditionPlayer, otherDay.id);
      await storeGuess(admin, day(3).id);
      await storeGuess(nita, day(1).id);
      await storeGuess(nita, day(4).id);

      const snapshot = await getEditionBadgeSnapshot(2026);
      const users = (snapshot?.users ?? []).map(({ id, role, username }) => ({ id, role, username }));
      const ids = users.map((user) => user.id);

      expect(new Set(ids).size).toBe(ids.length);
      expect(users.sort((a, b) => a.username.localeCompare(b.username))).toEqual(
        [admin, manager, nita, sony, miko]
          .map(({ id, role, username }) => ({ id, role, username }))
          .sort((a, b) => a.username.localeCompare(b.username)),
      );
      expect(ids).not.toContain(outsider.id);
      expect(ids).not.toContain(otherEditionPlayer.id);
    });

    it("lists an enrolled account that has no day yet", async () => {
      const newcomer = await createAccount("Recién");
      const participation = await prisma.participation.create({ data: { userId: newcomer.id, year: 2026 } });

      const snapshot = await getEditionBadgeSnapshot(2026);

      expect(snapshot?.users.map((user) => user.id)).toContain(newcomer.id);
      expect(snapshot?.participations.find((row) => row.id === participation.id)).toMatchObject({
        dayId: null,
        userId: newcomer.id,
      });
    });

    describe("stories", () => {
      // The 2026 seed gives Deinos (day 1) a tea with a full story and three images, and the guest (day 2) a tea with
      // a full story and one image; Ñita, Sony and mikoalilla have no tea.
      async function participationOf(user: User) {
        return prisma.participation.findFirstOrThrow({ where: { userId: user.id, year: 2026 } });
      }

      async function storeTea(user: User) {
        const participation = await participationOf(user);
        return prisma.tea.create({
          data: {
            canReinfuse: false,
            hasTheine: true,
            infusionTime: 3,
            name: "Té de prueba",
            participationId: participation.id,
            teaType: TeaType.GREEN,
            temperature: 80,
          },
        });
      }

      async function storyOf(participationId: string) {
        const snapshot = await getEditionBadgeSnapshot(2026);
        const participation = snapshot?.participations.find((row) => row.id === participationId);
        expect(participation).toBeDefined();
        return participation?.story;
      }

      it("carries the parts, the video and the number of images of each story", async () => {
        const managerParticipation = await participationOf(manager);
        const guestParticipation = await prisma.participation.findFirstOrThrow({ where: { dayId: day(2).id } });

        expect(await storyOf(managerParticipation.id)).toEqual({
          imageCount: 3,
          parts: ["Todo pasó hace tiempo", "Tienes pistas en el nombre", "Cuanto más avanzas, más te pierdes"],
          youtubeURL: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
        });
        expect(await storyOf(guestParticipation.id)).toEqual({
          imageCount: 1,
          parts: ["Jamás", "Me", "pillarás"],
          youtubeURL: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
        });
      });

      it("gives null to a participation without a tea", async () => {
        const participation = await participationOf(nita);

        expect(await storyOf(participation.id)).toBeNull();
      });

      it("gives null to a tea without a story", async () => {
        await storeTea(sony);
        const participation = await participationOf(sony);

        expect(await storyOf(participation.id)).toBeNull();
      });

      it("carries missing parts and video as null and no images as 0, whatever onlyMusic says", async () => {
        const tea = await storeTea(miko);
        await prisma.storyTea.create({ data: { onlyMusic: true, storyPart2: "Solo la segunda", teaId: tea.id } });
        const participation = await participationOf(miko);

        expect(await storyOf(participation.id)).toEqual({
          imageCount: 0,
          parts: [null, "Solo la segunda", null],
          youtubeURL: null,
        });
      });

      it("counts the images of each story on its own", async () => {
        const tea = await storeTea(miko);
        const story = await prisma.storyTea.create({
          data: { storyPart1: "Uno", storyPart2: "Dos", storyPart3: "Tres", teaId: tea.id },
        });
        await prisma.storyImage.createMany({
          data: [
            { order: 0, publicId: "advientea-local/2026/teaDay/a", storyTeaId: story.id },
            { order: 1, publicId: "advientea-local/2026/teaDay/b", storyTeaId: story.id },
          ],
        });
        const participation = await participationOf(miko);

        expect(await storyOf(participation.id)).toEqual({
          imageCount: 2,
          parts: ["Uno", "Dos", "Tres"],
          youtubeURL: null,
        });
        expect((await storyOf((await participationOf(manager)).id))?.imageCount).toBe(3);
      });

      it("gives every participation a story field, null or not", async () => {
        const snapshot = await getEditionBadgeSnapshot(2026);

        expect(snapshot?.participations).toHaveLength(5);
        for (const participation of snapshot?.participations ?? []) {
          expect(participation).toHaveProperty("story");
        }
        expect(snapshot?.participations.filter((participation) => participation.story === null)).toHaveLength(3);
      });
    });

    it("gives as many days as the participations it carries, guests and enrolments without a day included", async () => {
      const newcomer = await createAccount("Recién");
      await prisma.participation.create({ data: { userId: newcomer.id, year: 2026 } });
      await prisma.participation.create({ data: { guestName: "Visita", year: 2026 } });

      const snapshot = await getEditionBadgeSnapshot(2026);

      expect(snapshot?.participations).toHaveLength(7);
      expect(snapshot?.edition.lastDayNumber).toBe(snapshot?.participations.length);
    });

    describe("one consistent read", () => {
      afterEach(() => {
        vi.restoreAllMocks();
      });

      type Work = (client: Prisma.TransactionClient) => Promise<unknown>;
      type TransactionOptions = { isolationLevel?: Prisma.TransactionIsolationLevel };

      /**
       * Lets `$transaction` run for real, recording each call's options, and hands the work a client that, once its
       * first query has answered, waits for `afterFirstQuery` (run on another connection) before going on.
       */
      function spyOnTransactions(afterFirstQuery: () => Promise<void> = async () => undefined) {
        const calls: Array<{ interactive: boolean; options: TransactionOptions | undefined }> = [];
        let interrupted = false;
        const runTransaction = prisma.$transaction.bind(prisma) as unknown as (
          work: unknown,
          options?: TransactionOptions,
        ) => Promise<unknown>;

        function interrupting<T extends (...args: Array<unknown>) => unknown>(method: T, owner: object): T {
          return ((...args: Array<unknown>) => {
            const result = method.apply(owner, args);
            if (!(result instanceof Object) || typeof (result as Promise<unknown>).then !== "function") {
              return result;
            }
            return (result as Promise<unknown>).then(async (value) => {
              if (!interrupted) {
                interrupted = true;
                await afterFirstQuery();
              }
              return value;
            });
          }) as T;
        }

        vi.spyOn(prisma, "$transaction").mockImplementation(((work: unknown, options?: TransactionOptions) => {
          calls.push({ interactive: typeof work === "function", options });
          if (typeof work !== "function") {
            return runTransaction(work, options);
          }
          return runTransaction((client: Prisma.TransactionClient) => {
            const wrapped = new Proxy(client, {
              get(target, property) {
                const value: unknown = Reflect.get(target, property);
                if (typeof value === "function") {
                  return interrupting(value as (...args: Array<unknown>) => unknown, target);
                }
                if (value === null || typeof value !== "object") {
                  return value;
                }
                return new Proxy(value, {
                  get(delegate, method) {
                    const member: unknown = Reflect.get(delegate, method);
                    return typeof member === "function"
                      ? interrupting(member as (...args: Array<unknown>) => unknown, delegate)
                      : member;
                  },
                });
              },
            });
            return (work as Work)(wrapped);
          }, options);
        }) as never);

        return { calls, wasInterrupted: () => interrupted };
      }

      it("reads inside one interactive transaction at repeatable read, with the same result", async () => {
        const expected = await getEditionBadgeSnapshot(2026);
        const { calls } = spyOnTransactions();

        const snapshot = await getEditionBadgeSnapshot(2026);

        expect(calls).toEqual([
          {
            interactive: true,
            options: expect.objectContaining({ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }),
          },
        ]);
        expect(snapshot).toEqual(expected);
      });

      it("still returns null for a year with no edition", async () => {
        spyOnTransactions();

        expect(await getEditionBadgeSnapshot(2031)).toBeNull();
      });

      it("does not see an enrolment committed while it reads: the day count and the participations agree", async () => {
        const newcomer = await createAccount("Recién");
        const late = await createAccount("Tardío");
        const { wasInterrupted } = spyOnTransactions(async () => {
          await prisma.participation.create({ data: { userId: newcomer.id, year: 2026 } });
          await storeGuess(late, day(3).id);
        });

        const snapshot = await getEditionBadgeSnapshot(2026);

        // Without the interruption nothing would be proved.
        expect(wasInterrupted()).toBe(true);
        expect(snapshot?.edition.lastDayNumber).toBe(5);
        expect(snapshot?.participations).toHaveLength(5);
        expect(snapshot?.users.map((user) => user.id)).not.toContain(newcomer.id);
        expect(snapshot?.users.map((user) => user.id)).not.toContain(late.id);
        expect(snapshot?.guesses).toEqual([]);
        expect(await prisma.participation.count({ where: { year: 2026 } })).toBe(6);
      });
    });
  });

  describe("saveBadgeAwards", () => {
    it("exports the advisory lock namespace", () => {
      expect(BADGE_LOCK_NAMESPACE).toBe(7001);
    });

    it("creates the new rows with awardedAt at now and each reached tier at its own date", async () => {
      const saved = await saveBadgeAwards(
        2026,
        [
          award(nita, "participant", 1, 1),
          award(nita, "guess-days", 2, 4),
          award(admin, "whole-tea", 3, 800, [REVEAL_1, REVEAL_3, REVEAL_3]),
        ],
        FIRST_RUN,
      );

      expect(saved).toEqual({ created: 3, raised: 0, updated: 0 });
      expect(await storedBadge(nita, "guess-days")).toMatchObject({
        awardedAt: FIRST_RUN,
        progress: 4,
        tier: 2,
        tier1ReachedAt: REVEAL_1,
        tier2ReachedAt: REVEAL_2,
        tier3ReachedAt: null,
      });
      expect(await datesOf(nita, "participant")).toEqual([REVEAL_1, null, null]);
      expect(await datesOf(admin, "whole-tea")).toEqual([REVEAL_1, REVEAL_3, REVEAL_3]);
      expect(await prisma.userBadge.count()).toBe(3);
    });

    it("returns zeros and changes no row, updatedAt included, when called again with the same awards", async () => {
      const awards = [award(nita, "participant", 1, 1), award(sony, "guess-days", 1, 2)];
      await saveBadgeAwards(2026, awards, FIRST_RUN);
      const before = await allStoredBadges();

      const again = await saveBadgeAwards(2026, awards, SECOND_RUN);

      expect(again).toEqual({ created: 0, raised: 0, updated: 0 });
      expect(await allStoredBadges()).toEqual(before);
    });

    it("raises tier and progress, adds the new tier's date, keeps the earlier ones and awardedAt", async () => {
      await saveBadgeAwards(2026, [award(nita, "tea-type", 1, 1)], FIRST_RUN);

      const saved = await saveBadgeAwards(2026, [award(nita, "tea-type", 2, 2)], SECOND_RUN);

      expect(saved).toEqual({ created: 0, raised: 1, updated: 1 });
      expect(await storedBadge(nita, "tea-type")).toMatchObject({
        awardedAt: FIRST_RUN,
        progress: 2,
        tier: 2,
        tier1ReachedAt: REVEAL_1,
        tier2ReachedAt: REVEAL_2,
        tier3ReachedAt: null,
      });
    });

    it("raises only the progress and keeps the dates", async () => {
      await saveBadgeAwards(2026, [award(nita, "guess-days", 2, 2)], FIRST_RUN);

      const saved = await saveBadgeAwards(2026, [award(nita, "guess-days", 2, 3)], SECOND_RUN);

      expect(saved).toEqual({ created: 0, raised: 0, updated: 1 });
      expect(await storedBadge(nita, "guess-days")).toMatchObject({
        awardedAt: FIRST_RUN,
        progress: 3,
        tier: 2,
      });
      expect(await datesOf(nita, "guess-days")).toEqual([REVEAL_1, REVEAL_2, null]);
    });

    it("moves a stored date earlier when the computation finds an earlier one, even if nothing else changes", async () => {
      await saveBadgeAwards(2026, [award(nita, "guess-days", 2, 3, [REVEAL_2, REVEAL_3])], FIRST_RUN);

      const saved = await saveBadgeAwards(2026, [award(nita, "guess-days", 2, 3, [REVEAL_1, REVEAL_3])], SECOND_RUN);

      expect(saved).toEqual({ created: 0, raised: 0, updated: 1 });
      expect(await storedBadge(nita, "guess-days")).toMatchObject({ awardedAt: FIRST_RUN, progress: 3, tier: 2 });
      expect(await datesOf(nita, "guess-days")).toEqual([REVEAL_1, REVEAL_3, null]);
    });

    it("moves a stored date later too when the computation says so", async () => {
      await saveBadgeAwards(2026, [award(nita, "guess-days", 2, 3, [REVEAL_1, SECOND_RUN])], FIRST_RUN);

      const saved = await saveBadgeAwards(2026, [award(nita, "guess-days", 2, 3, [REVEAL_1, THIRD_RUN])], SECOND_RUN);

      expect(saved).toEqual({ created: 0, raised: 0, updated: 1 });
      expect(await storedBadge(nita, "guess-days")).toMatchObject({ awardedAt: FIRST_RUN, progress: 3, tier: 2 });
      expect(await datesOf(nita, "guess-days")).toEqual([REVEAL_1, THIRD_RUN, null]);
    });

    it("updates about 300 rows in one call and leaves every one right", { timeout: 60_000 }, async () => {
      const players = [nita, sony, miko, admin, manager];
      for (let index = 0; index < 20; index += 1) {
        players.push(await createAccount(`Jugadora ${String(index).padStart(2, "0")}`));
      }
      const keys = [...BADGE_KEYS];
      const first = players.flatMap((player) => keys.map((key) => award(player, key, 1, 1)));
      await saveBadgeAwards(2026, first, FIRST_RUN);

      const second = players.flatMap((player) => keys.map((key) => award(player, key, 2, 4)));
      const saved = await saveBadgeAwards(2026, second, SECOND_RUN);

      expect(second).toHaveLength(300);
      expect(saved).toEqual({ created: 0, raised: 300, updated: 300 });
      const rows = await allStoredBadges();
      expect(rows).toHaveLength(300);
      for (const row of rows) {
        expect(row).toMatchObject({
          awardedAt: FIRST_RUN,
          progress: 4,
          tier: 2,
          tier1ReachedAt: REVEAL_1,
          tier2ReachedAt: REVEAL_2,
          tier3ReachedAt: null,
        });
      }
    });

    it("keeps the dates of tiers the new computation no longer reaches", async () => {
      await saveBadgeAwards(2026, [award(nita, "guess-days", 3, 3)], FIRST_RUN);

      const saved = await saveBadgeAwards(2026, [award(nita, "guess-days", 1, 5, [REVEAL_1])], SECOND_RUN);

      expect(saved).toEqual({ created: 0, raised: 0, updated: 1 });
      expect(await storedBadge(nita, "guess-days")).toMatchObject({ progress: 5, tier: 3 });
      expect(await datesOf(nita, "guess-days")).toEqual([REVEAL_1, REVEAL_2, REVEAL_3]);
    });

    it("changes nothing when the award is below what is stored", async () => {
      await saveBadgeAwards(2026, [award(nita, "guess-days", 2, 3)], FIRST_RUN);
      const before = await allStoredBadges();

      const saved = await saveBadgeAwards(2026, [award(nita, "guess-days", 1, 1)], SECOND_RUN);

      expect(saved).toEqual({ created: 0, raised: 0, updated: 0 });
      expect(await allStoredBadges()).toEqual(before);
    });

    it("keeps the higher of each when only one of tier and progress is higher", async () => {
      await saveBadgeAwards(2026, [award(nita, "guess-days", 2, 3)], FIRST_RUN);

      const saved = await saveBadgeAwards(2026, [award(nita, "guess-days", 1, 5)], SECOND_RUN);

      expect(saved).toEqual({ created: 0, raised: 0, updated: 1 });
      expect(await storedBadge(nita, "guess-days")).toMatchObject({
        awardedAt: FIRST_RUN,
        progress: 5,
        tier: 2,
        tier1ReachedAt: REVEAL_1,
        tier2ReachedAt: REVEAL_2,
        tier3ReachedAt: null,
      });
    });

    it("leaves a stored row that no longer comes in the awards", async () => {
      await saveBadgeAwards(2026, [award(nita, "participant", 1, 1), award(sony, "participant", 1, 1)], FIRST_RUN);
      const sonyBefore = await storedBadge(sony, "participant");

      const saved = await saveBadgeAwards(2026, [award(nita, "participant", 1, 1)], SECOND_RUN);

      expect(saved).toEqual({ created: 0, raised: 0, updated: 0 });
      expect(await storedBadge(sony, "participant")).toEqual(sonyBefore);
    });

    it("counts creations, updates and raised tiers separately in one call", async () => {
      await saveBadgeAwards(
        2026,
        [
          award(nita, "tea-type", 1, 1),
          award(nita, "guess-days", 1, 1),
          award(sony, "participant", 1, 1),
          award(miko, "ingredients", 2, 3),
        ],
        FIRST_RUN,
      );

      const saved = await saveBadgeAwards(
        2026,
        [
          award(nita, "tea-type", 2, 2),
          award(nita, "guess-days", 1, 2),
          award(sony, "participant", 1, 1),
          award(miko, "ingredients", 1, 1),
          award(manager, "author", 1, 1),
        ],
        THIRD_RUN,
      );

      expect(saved).toEqual({ created: 1, raised: 1, updated: 2 });
      expect(await storedBadge(manager, "author")).toMatchObject({ awardedAt: THIRD_RUN, tier1ReachedAt: REVEAL_1 });
      expect(await storedBadge(nita, "tea-type")).toMatchObject({ awardedAt: FIRST_RUN, tier: 2 });
      expect(await datesOf(nita, "tea-type")).toEqual([REVEAL_1, REVEAL_2, null]);
      expect(await storedBadge(nita, "guess-days")).toMatchObject({ progress: 2, tier1ReachedAt: REVEAL_1 });
      expect(await storedBadge(miko, "ingredients")).toMatchObject({ progress: 3, tier: 2 });
    });

    it("writes nothing and returns zeros with no awards", async () => {
      await saveBadgeAwards(2026, [award(nita, "participant", 1, 1)], FIRST_RUN);
      const before = await allStoredBadges();

      expect(await saveBadgeAwards(2026, [], SECOND_RUN)).toEqual({ created: 0, raised: 0, updated: 0 });
      expect(await allStoredBadges()).toEqual(before);
    });

    it("writes nothing when one award names a key outside the year's catalogue", async () => {
      const error = await caught(
        saveBadgeAwards(
          2026,
          [
            award(nita, "participant", 1, 1),
            award(sony, "participant", 1, 1),
            award(miko, "made-up-badge" as BadgeKey, 1, 1),
          ],
          FIRST_RUN,
        ),
      );

      expect(error).toBeInstanceOf(ConflictError);
      expect((error as ConflictError).message).toBe(DATA_CHANGED);
      expect(await prisma.userBadge.count()).toBe(0);
    });

    it("writes nothing when one award belongs to an account that no longer exists", async () => {
      const gone = await createAccount("Pasajero");
      await prisma.user.delete({ where: { id: gone.id } });

      const error = await caught(
        saveBadgeAwards(2026, [award(nita, "participant", 1, 1), award(gone.id, "participant", 1, 1)], FIRST_RUN),
      );

      expect(error).toBeInstanceOf(ConflictError);
      expect((error as ConflictError).message).toBe(DATA_CHANGED);
      expect(await prisma.userBadge.count()).toBe(0);
    });

    describe("only on an active edition", () => {
      async function setStatus(status: EditionStatus) {
        await prisma.edition.update({ data: { status }, where: { year: 2026 } });
      }

      it("refuses a year with no edition and writes nothing", async () => {
        const error = await caught(saveBadgeAwards(2031, [award(nita, "participant", 1, 1)], FIRST_RUN));

        expect(error).toBeInstanceOf(ConflictError);
        expect((error as ConflictError).message).toBe(notActive(2031));
        expect(await prisma.userBadge.count()).toBe(0);
      });

      it.each([EditionStatus.PREPARING, EditionStatus.ARCHIVED])(
        "refuses the edition while %s and writes nothing, new rows or raises",
        async (status) => {
          await saveBadgeAwards(2026, [award(nita, "tea-type", 1, 1)], FIRST_RUN);
          const before = await allStoredBadges();
          await setStatus(status);

          const error = await caught(
            saveBadgeAwards(2026, [award(nita, "tea-type", 2, 9), award(sony, "participant", 1, 1)], SECOND_RUN),
          );

          expect(error).toBeInstanceOf(ConflictError);
          expect((error as ConflictError).message).toBe(notActive(2026));
          expect(await allStoredBadges()).toEqual(before);
        },
      );

      it("writes again once the edition is active", async () => {
        await setStatus(EditionStatus.PREPARING);
        await caught(saveBadgeAwards(2026, [award(nita, "participant", 1, 1)], FIRST_RUN));
        await setStatus(EditionStatus.ACTIVE);

        const saved = await saveBadgeAwards(2026, [award(nita, "participant", 1, 1)], SECOND_RUN);

        expect(saved).toEqual({ created: 1, raised: 0, updated: 0 });
        expect(await storedBadge(nita, "participant")).toMatchObject({ awardedAt: SECOND_RUN, tier: 1 });
      });

      it("sees a status change that commits while it waits for the edition row, and writes nothing", async () => {
        let release!: () => void;
        const released = new Promise<void>((resolve) => {
          release = resolve;
        });
        let reportArchived!: () => void;
        const archived = new Promise<void>((resolve) => {
          reportArchived = resolve;
        });
        // Archives the edition in a transaction of its own, on another connection, and holds it open: the edition
        // row stays locked until it commits.
        const holder = prisma.$transaction(
          async (tx) => {
            await tx.edition.update({ data: { status: EditionStatus.ARCHIVED }, where: { year: 2026 } });
            reportArchived();
            await released;
          },
          { maxWait: 5_000, timeout: 20_000 },
        );
        let error: unknown;
        try {
          await Promise.race([archived, holder]);
          const pending = caught(saveBadgeAwards(2026, [award(nita, "participant", 1, 1)], FIRST_RUN));
          await new Promise((resolve) => setTimeout(resolve, 500));
          release();
          await holder;
          error = await pending;
        } finally {
          release();
          await holder.catch(() => undefined);
        }

        expect(error).toBeInstanceOf(ConflictError);
        expect((error as ConflictError).message).toBe(notActive(2026));
        expect(await prisma.userBadge.count()).toBe(0);
      });
    });

    describe("seenTier", () => {
      async function setSeenTier(user: User, badgeKey: BadgeKey, seenTier: number) {
        await prisma.userBadge.update({
          data: { seenTier },
          where: { userId_year_badgeKey: { badgeKey, userId: user.id, year: 2026 } },
        });
      }

      it("creates the new rows unseen, whatever their tier", async () => {
        await saveBadgeAwards(
          2026,
          [award(nita, "participant", 1, 1), award(nita, "guess-days", 3, 17), award(sony, "tea-type", 2, 9)],
          FIRST_RUN,
        );

        expect((await allStoredBadges()).map((row) => row.seenTier)).toEqual([0, 0, 0]);
      });

      it("leaves seenTier as it was when the tier goes up", async () => {
        await saveBadgeAwards(2026, [award(nita, "tea-type", 1, 1)], FIRST_RUN);
        await setSeenTier(nita, "tea-type", 1);

        const saved = await saveBadgeAwards(2026, [award(nita, "tea-type", 3, 17)], SECOND_RUN);

        expect(saved).toEqual({ created: 0, raised: 1, updated: 1 });
        expect(await storedBadge(nita, "tea-type")).toMatchObject({ seenTier: 1, tier: 3 });
      });

      it("leaves seenTier as it was when only the progress goes up", async () => {
        await saveBadgeAwards(2026, [award(nita, "guess-days", 2, 9)], FIRST_RUN);
        await setSeenTier(nita, "guess-days", 2);

        await saveBadgeAwards(2026, [award(nita, "guess-days", 2, 12)], SECOND_RUN);

        expect(await storedBadge(nita, "guess-days")).toMatchObject({ progress: 12, seenTier: 2, tier: 2 });
      });

      it("leaves an unseen row unseen when the tier goes up", async () => {
        await saveBadgeAwards(2026, [award(nita, "tea-type", 1, 1)], FIRST_RUN);

        await saveBadgeAwards(2026, [award(nita, "tea-type", 2, 9)], SECOND_RUN);

        expect(await storedBadge(nita, "tea-type")).toMatchObject({ seenTier: 0, tier: 2 });
      });

      it("leaves seenTier as it was when the award is below what is stored", async () => {
        await saveBadgeAwards(2026, [award(nita, "guess-days", 3, 17)], FIRST_RUN);
        await setSeenTier(nita, "guess-days", 3);

        await saveBadgeAwards(2026, [award(nita, "guess-days", 1, 1)], SECOND_RUN);

        expect(await storedBadge(nita, "guess-days")).toMatchObject({ seenTier: 3, tier: 3 });
      });
    });

    describe("advisory lock", () => {
      /**
       * Takes the badge lock of `year` in a transaction of its own, on another connection, runs `body` while it is
       * held and then lets that transaction commit, which releases the lock.
       */
      async function whileLockIsHeld<T>(year: number, body: () => Promise<T>): Promise<T> {
        let release!: () => void;
        const released = new Promise<void>((resolve) => {
          release = resolve;
        });
        let reportLocked!: (locked: boolean) => void;
        const lockAttempted = new Promise<boolean>((resolve) => {
          reportLocked = resolve;
        });
        const holder = prisma.$transaction(
          async (tx) => {
            const [row] = await tx.$queryRaw<Array<{ locked: boolean }>>`
              SELECT pg_try_advisory_xact_lock(7001, ${year}::int) AS "locked"
            `;
            reportLocked(row.locked);
            await released;
          },
          { maxWait: 5_000, timeout: 20_000 },
        );
        try {
          // If the holder fails before locking, its rejection ends the wait instead of hanging the test.
          expect(await Promise.race([lockAttempted, holder.then(() => false)])).toBe(true);
          return await body();
        } finally {
          release();
          await holder;
        }
      }

      it("refuses with a conflict and writes nothing while another recalculation holds the edition's lock", async () => {
        const error = await whileLockIsHeld(2026, () =>
          caught(saveBadgeAwards(2026, [award(nita, "participant", 1, 1)], FIRST_RUN)),
        );

        expect(error).toBeInstanceOf(ConflictError);
        expect((error as ConflictError).message).toBe(LOCK_BUSY);
        expect(await prisma.userBadge.count()).toBe(0);
      });

      it("takes the lock before it checks the edition: a busy lock is reported even on an archived edition", async () => {
        await prisma.edition.update({ data: { status: EditionStatus.ARCHIVED }, where: { year: 2026 } });

        const error = await whileLockIsHeld(2026, () =>
          caught(saveBadgeAwards(2026, [award(nita, "participant", 1, 1)], FIRST_RUN)),
        );

        expect(error).toBeInstanceOf(ConflictError);
        expect((error as ConflictError).message).toBe(LOCK_BUSY);
        expect(await prisma.userBadge.count()).toBe(0);
      });

      it("is not blocked by the lock of another edition", async () => {
        const saved = await whileLockIsHeld(2025, () =>
          saveBadgeAwards(2026, [award(nita, "participant", 1, 1)], FIRST_RUN),
        );

        expect(saved).toEqual({ created: 1, raised: 0, updated: 0 });
      });

      it("works again once the other transaction has ended", async () => {
        await whileLockIsHeld(2026, async () => undefined);

        expect(await saveBadgeAwards(2026, [award(nita, "participant", 1, 1)], FIRST_RUN)).toEqual({
          created: 1,
          raised: 0,
          updated: 0,
        });
      });

      it("releases its own lock when it ends, so a second call goes through", async () => {
        await saveBadgeAwards(2026, [award(nita, "participant", 1, 1)], FIRST_RUN);

        expect(await saveBadgeAwards(2026, [award(nita, "tea-type", 1, 1)], SECOND_RUN)).toEqual({
          created: 1,
          raised: 0,
          updated: 0,
        });
      });
    });
  });

  describe("markBadgeSeen", () => {
    // A grant in another year needs that year's catalogue row; the reset never deletes Badge, so the test removes it.
    afterEach(async () => {
      await prisma.userBadge.deleteMany({ where: { year: 2025 } });
      await prisma.badge.deleteMany({ where: { year: 2025 } });
    });

    async function grantAt(
      user: User,
      badgeKey: BadgeKey,
      values: { seenTier: number; tier: number },
      year = 2026,
    ): Promise<UserBadge> {
      return prisma.userBadge.create({
        data: {
          awardedAt: FIRST_RUN,
          badgeKey,
          progress: values.tier,
          seenTier: values.seenTier,
          tier: values.tier,
          tier1ReachedAt: FIRST_RUN,
          userId: user.id,
          year,
        },
      });
    }

    it("sets seenTier to the tier the row has", async () => {
      await grantAt(nita, "tea-type", { seenTier: 0, tier: 2 });

      await markBadgeSeen(nita.id, 2026, "tea-type");

      expect(await storedBadge(nita, "tea-type")).toMatchObject({ seenTier: 2, tier: 2 });
    });

    it("catches up with a tier reached after an earlier visit", async () => {
      await grantAt(nita, "guess-days", { seenTier: 1, tier: 3 });

      await markBadgeSeen(nita.id, 2026, "guess-days");

      expect(await storedBadge(nita, "guess-days")).toMatchObject({ seenTier: 3, tier: 3 });
    });

    it("marks a single-tier badge as seen", async () => {
      await grantAt(nita, "participant", { seenTier: 0, tier: 1 });

      await markBadgeSeen(nita.id, 2026, "participant");

      expect((await storedBadge(nita, "participant")).seenTier).toBe(1);
    });

    it("changes nothing else in the row", async () => {
      const before = await grantAt(nita, "tea-type", { seenTier: 0, tier: 2 });

      await markBadgeSeen(nita.id, 2026, "tea-type");

      const after = await storedBadge(nita, "tea-type");
      expect({ ...after, seenTier: before.seenTier, updatedAt: before.updatedAt }).toEqual(before);
    });

    it("resolves to nothing", async () => {
      await grantAt(nita, "tea-type", { seenTier: 0, tier: 1 });

      await expect(markBadgeSeen(nita.id, 2026, "tea-type")).resolves.toBeUndefined();
    });

    it("does nothing, and does not fail, when the user has no row for that badge", async () => {
      await grantAt(sony, "tea-type", { seenTier: 0, tier: 2 });
      const before = await allStoredBadges();

      await expect(markBadgeSeen(nita.id, 2026, "tea-type")).resolves.toBeUndefined();

      expect(await allStoredBadges()).toEqual(before);
    });

    it("does nothing, and does not fail, for a year with no edition or a key outside the catalogue", async () => {
      await grantAt(nita, "tea-type", { seenTier: 0, tier: 2 });
      const before = await allStoredBadges();

      await expect(markBadgeSeen(nita.id, 2031, "tea-type")).resolves.toBeUndefined();
      await expect(markBadgeSeen(nita.id, 2026, "made-up-badge")).resolves.toBeUndefined();
      await expect(markBadgeSeen("no-such-user", 2026, "tea-type")).resolves.toBeUndefined();

      expect(await allStoredBadges()).toEqual(before);
    });

    it("never lowers seenTier", async () => {
      await grantAt(nita, "tea-type", { seenTier: 3, tier: 2 });

      await markBadgeSeen(nita.id, 2026, "tea-type");

      expect(await storedBadge(nita, "tea-type")).toMatchObject({ seenTier: 3, tier: 2 });
    });

    it("leaves a row that is already seen as it is, updatedAt included", async () => {
      await grantAt(nita, "tea-type", { seenTier: 2, tier: 2 });
      const before = await storedBadge(nita, "tea-type");

      await markBadgeSeen(nita.id, 2026, "tea-type");

      expect(await storedBadge(nita, "tea-type")).toEqual(before);
    });

    it("can be called again without changing anything", async () => {
      await grantAt(nita, "tea-type", { seenTier: 0, tier: 2 });
      await markBadgeSeen(nita.id, 2026, "tea-type");
      const before = await allStoredBadges();

      await markBadgeSeen(nita.id, 2026, "tea-type");

      expect(await allStoredBadges()).toEqual(before);
    });

    it("touches only that user's row of that edition and that badge", async () => {
      await upsertEdition(2025, EditionStatus.ARCHIVED);
      await prisma.badge.create({
        data: { key: "tea-type", year: 2025 },
      });
      await grantAt(nita, "tea-type", { seenTier: 0, tier: 2 });
      await grantAt(nita, "guess-days", { seenTier: 0, tier: 2 });
      await grantAt(sony, "tea-type", { seenTier: 0, tier: 2 });
      await grantAt(nita, "tea-type", { seenTier: 0, tier: 2 }, 2025);

      await markBadgeSeen(nita.id, 2026, "tea-type");

      expect((await storedBadge(nita, "tea-type")).seenTier).toBe(2);
      expect((await storedBadge(nita, "guess-days")).seenTier).toBe(0);
      expect((await storedBadge(sony, "tea-type")).seenTier).toBe(0);
      expect((await storedBadge(nita, "tea-type", 2025)).seenTier).toBe(0);
    });

    it("leaves the row unseen again once a recalculation raises the tier", async () => {
      await saveBadgeAwards(2026, [award(nita, "tea-type", 1, 1)], FIRST_RUN);
      await markBadgeSeen(nita.id, 2026, "tea-type");
      expect((await storedBadge(nita, "tea-type")).seenTier).toBe(1);

      await saveBadgeAwards(2026, [award(nita, "tea-type", 2, 9)], SECOND_RUN);

      expect(await storedBadge(nita, "tea-type")).toMatchObject({ seenTier: 1, tier: 2 });
    });
  });

  describe("schema constraints", () => {
    it("starts seenTier at 0 when a row is written without it", async () => {
      await grant(nita, "participant");

      expect((await storedBadge(nita, "participant")).seenTier).toBe(0);
    });

    it("deletes an account's badges with the account and keeps everyone else's", async () => {
      await grant(sony, "participant");
      await grant(sony, "guess-days");
      await grant(nita, "participant");

      await prisma.user.delete({ where: { id: sony.id } });

      expect(await prisma.userBadge.count({ where: { userId: sony.id } })).toBe(0);
      expect(await prisma.userBadge.count({ where: { userId: nita.id } })).toBe(1);
    });

    it("refuses to delete a catalogue badge that has been awarded", async () => {
      await grant(nita, "participant");

      // Badge is never reset between tests, so even the attempt runs inside a transaction that is always rolled back.
      const outcome = await caught(
        prisma.$transaction(async (tx) => {
          await tx.badge.delete({ where: { year_key: { key: "participant", year: 2026 } } });
          throw new Rollback();
        }),
      );

      expect(outcome).not.toBeInstanceOf(Rollback);
      expect(outcome).toBeInstanceOf(Error);
      expect((outcome as Error).message).toMatch(/Foreign key|P2003|23503/);
      expect(await prisma.badge.count({ where: { year: 2026 } })).toBe(12);
    });

    it("lets a catalogue badge with no awards be deleted (rolled back here)", async () => {
      await grant(nita, "participant");

      const outcome = await caught(
        prisma.$transaction(async (tx) => {
          await tx.badge.delete({ where: { year_key: { key: "unguessed-tea", year: 2026 } } });
          throw new Rollback();
        }),
      );

      expect(outcome).toBeInstanceOf(Rollback);
      expect(await prisma.badge.count({ where: { year: 2026 } })).toBe(12);
    });

    it("refuses to delete an edition that has awarded badges, and allows it once they are gone", async () => {
      // Empty the edition first, so the awards are the only rows that point to it.
      await prisma.$transaction([
        prisma.storyImage.deleteMany(),
        prisma.storyTea.deleteMany(),
        prisma.teaGuess.deleteMany(),
        prisma.tea.deleteMany(),
        prisma.participation.deleteMany(),
        prisma.day.deleteMany(),
      ]);
      await grant(nita, "participant");

      await expect(prisma.edition.delete({ where: { year: 2026 } })).rejects.toThrow(/Foreign key|P2003|23503/);
      expect(await prisma.edition.count({ where: { year: 2026 } })).toBe(1);

      await prisma.userBadge.deleteMany();
      await prisma.edition.delete({ where: { year: 2026 } });
      expect(await prisma.edition.count({ where: { year: 2026 } })).toBe(0);
    });
  });
});
