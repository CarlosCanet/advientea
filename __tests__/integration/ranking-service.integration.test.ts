import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Day, TeaType, User } from "@/generated/prisma/client";
import { EditionStatus, Role } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { getDailyRanking, getOverallRanking } from "@/lib/services/ranking-service";

// The seed's 2025 edition is active with five days (as many as participants): day 1 is Deinos's, day 2 the guest's,
// days 3 to 5 Ñita's, Sony's and mikoalilla's. A day's tea comes out at 20:00 Madrid (UTC+1 in December) of that
// day, the names on day 5 at 20:00. The seed enrols Deinos (EXECUTEAVE), Ñita, Sony and mikoalilla (USER) and a
// guest; CarlosC (ADMIN) has no participation. Only Date is faked: the database driver keeps its real timers. Outside
// a faked clock, the real one is long past every 2025 reveal.

const NAMES_HIDDEN = "2025-12-03T12:00:00+01:00";
const DAY_3_TEA_OUT = "2025-12-03T20:30:00+01:00";
const NAMES_OUT = "2025-12-06T12:00:00+01:00";

type StoredGuess = {
  at?: string;
  ingredientsAt?: string;
  // A row from before the sections: every section null, only the total, no answer time.
  legacy?: boolean;
  personName?: null | string;
  personPoints?: number;
  points: number;
  teaName?: null | string;
  // Defaults to createdAt when the row has a tea name; null leaves it out.
  teaNameAt?: null | string;
  teaType?: null | TeaType;
  teaTypeAt?: string;
};

function summary(ranking: Awaited<ReturnType<typeof getDailyRanking>>) {
  return (ranking ?? []).map(({ points, rank, userId }) => ({ points, rank, userId }));
}

function managerFlags(ranking: Awaited<ReturnType<typeof getDailyRanking>>) {
  return (ranking ?? []).map(({ isManager, rank, userId }) => ({ isManager, rank, userId }));
}

describe("Ranking service", () => {
  let sony: User;
  let miko: User;
  let nita: User;
  let manager: User;
  let admin: User;
  let days: Day[];
  let sequence: number;

  beforeEach(async () => {
    sony = await prisma.user.findFirstOrThrow({ where: { username: "Sony" } });
    miko = await prisma.user.findFirstOrThrow({ where: { username: "mikoalilla" } });
    nita = await prisma.user.findFirstOrThrow({ where: { username: "Ñita" } });
    manager = await prisma.user.findFirstOrThrow({ where: { username: "Deinos" } });
    admin = await prisma.user.findFirstOrThrow({ where: { username: "CarlosC" } });
    days = await prisma.day.findMany({ orderBy: { dayNumber: "asc" }, where: { year: 2025 } });
    sequence = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  function day(dayNumber: number): Day {
    return days.find((candidate) => candidate.dayNumber === dayNumber)!;
  }

  /**
   * Writes a guess row straight to the database, sections included: the person's share is `personPoints`, the rest
   * of the total sits in the tea name. createdAt is pinned: `at`, or one second after the previous row. A row with
   * sections and a tea name answered the name at createdAt unless `teaNameAt` says otherwise.
   */
  async function storeGuess(
    user: User,
    dayNumber: number,
    {
      at,
      ingredientsAt,
      legacy = false,
      personName = null,
      personPoints = 0,
      points,
      teaName = "Un té",
      teaNameAt,
      teaType = null,
      teaTypeAt,
    }: StoredGuess,
  ) {
    sequence += 1;
    const createdAt = at ? new Date(at) : new Date(Date.UTC(2025, 10, 30, 12, 0, sequence));
    const sections = legacy
      ? { ingredientsPoints: null, personPoints: null, teaNamePoints: null, teaTypePoints: null, timePoints: null }
      : { ingredientsPoints: 0, personPoints, teaNamePoints: points - personPoints, teaTypePoints: 0, timePoints: 0 };
    const defaultTeaNameAt = teaName ? createdAt : null;
    const teaNameAnsweredAt = teaNameAt === undefined ? defaultTeaNameAt : teaNameAt ? new Date(teaNameAt) : null;
    const answeredAt = legacy
      ? { ingredientsAnsweredAt: null, teaNameAnsweredAt: null, teaTypeAnsweredAt: null }
      : {
          ingredientsAnsweredAt: ingredientsAt ? new Date(ingredientsAt) : null,
          teaNameAnsweredAt,
          teaTypeAnsweredAt: teaTypeAt ? new Date(teaTypeAt) : null,
        };
    return prisma.teaGuess.create({
      data: {
        createdAt,
        dayId: day(dayNumber).id,
        guessedPersonName: personName,
        guessedTeaName: teaName,
        guessedTeaType: teaType,
        points,
        userId: user.id,
        ...answeredAt,
        ...sections,
      },
    });
  }

  /** Only the person guessed: all its points are the person's. */
  function personOnly(points: number): StoredGuess {
    return { personName: "Alguien", personPoints: points, points, teaName: null };
  }

  function freezeAt(now: string) {
    vi.stubEnv("ADVIENTEA_FAKE_NOW", "");
    vi.useFakeTimers({ now: new Date(now), toFake: ["Date"] });
  }

  describe("getDailyRanking", () => {
    it("returns null for a day that does not exist", async () => {
      expect(await getDailyRanking("no-such-day")).toBeNull();
    });

    it("orders the participants by points, ranked 1..n", async () => {
      await storeGuess(miko, 1, { points: 740 });
      await storeGuess(sony, 1, { points: 1000 });
      await storeGuess(nita, 1, { points: 580 });

      expect(summary(await getDailyRanking(day(1).id))).toEqual([
        { points: 1000, rank: 1, userId: sony.id },
        { points: 740, rank: 2, userId: miko.id },
        { points: 580, rank: 3, userId: nita.id },
      ]);
    });

    it("breaks a tie by who answered the tea earlier", async () => {
      await storeGuess(sony, 2, { at: "2025-12-02T12:00:10+01:00", points: 390 });
      await storeGuess(miko, 2, { at: "2025-12-02T12:00:05+01:00", points: 780 });
      await storeGuess(nita, 2, { at: "2025-12-02T12:00:00+01:00", points: 780 });

      expect(summary(await getDailyRanking(day(2).id))).toEqual([
        { points: 780, rank: 1, userId: nita.id },
        { points: 780, rank: 2, userId: miko.id },
        { points: 390, rank: 3, userId: sony.id },
      ]);
    });

    it("counts only the latest guess of each user", async () => {
      await storeGuess(sony, 2, { at: "2025-12-02T09:00:00+01:00", points: 900 });
      await storeGuess(miko, 2, { at: "2025-12-02T09:30:00+01:00", points: 446 });
      await storeGuess(sony, 2, { at: "2025-12-02T10:00:00+01:00", points: 100 });

      expect(summary(await getDailyRanking(day(2).id))).toEqual([
        { points: 446, rank: 1, userId: miko.id },
        { points: 100, rank: 2, userId: sony.id },
      ]);
    });

    it("ranks the participants, puts the managers last with no rank and leaves anyone else out", async () => {
      const outsider = await prisma.user.create({ data: { email: "fuera@example.com", username: "Fuera" } });
      await storeGuess(nita, 2, { points: 500 });
      await storeGuess(miko, 2, { points: 300 });
      await storeGuess(manager, 2, { points: 1000 });
      await storeGuess(admin, 2, { points: 900 });
      await storeGuess(outsider, 2, { points: 800 });

      expect(summary(await getDailyRanking(day(2).id))).toEqual([
        { points: 500, rank: 1, userId: nita.id },
        { points: 300, rank: 2, userId: miko.id },
        { points: 1000, rank: null, userId: manager.id },
        { points: 900, rank: null, userId: admin.id },
      ]);
    });

    it("carries the username of each entry", async () => {
      await storeGuess(admin, 2, { points: 100 });
      await storeGuess(nita, 2, { points: 400 });

      const ranking = await getDailyRanking(day(2).id);

      expect(ranking!.map(({ userId, username }) => ({ userId, username }))).toEqual([
        { userId: nita.id, username: "Ñita" },
        { userId: admin.id, username: "CarlosC" },
      ]);
    });

    it("marks every manager's entry as a manager and no participant's", async () => {
      await storeGuess(nita, 2, { points: 500 });
      await storeGuess(miko, 2, { points: 300 });
      await storeGuess(manager, 2, { points: 1000 });
      await storeGuess(admin, 2, { points: 900 });

      expect(managerFlags(await getDailyRanking(day(2).id))).toEqual([
        { isManager: false, rank: 1, userId: nita.id },
        { isManager: false, rank: 2, userId: miko.id },
        { isManager: true, rank: null, userId: manager.id },
        { isManager: true, rank: null, userId: admin.id },
      ]);
    });

    it("marks as a manager whoever holds the role when the ranking is built", async () => {
      await storeGuess(nita, 2, { points: 500 });
      await storeGuess(miko, 2, { points: 300 });
      await storeGuess(manager, 2, { points: 100 });
      await prisma.user.update({ data: { role: Role.EXECUTEAVE }, where: { id: miko.id } });
      await prisma.user.update({ data: { role: Role.USER }, where: { id: manager.id } });

      expect(managerFlags(await getDailyRanking(day(2).id))).toEqual([
        { isManager: false, rank: 1, userId: nita.id },
        { isManager: false, rank: 2, userId: manager.id },
        { isManager: true, rank: null, userId: miko.id },
      ]);
    });

    describe("a tie in the shown points", () => {
      it("goes to the earlier tea answer time, the latest of the three sections, whatever createdAt says", async () => {
        // miko answered the name first but the type last, at 11:00; Ñita finished at 10:30 and saved later.
        await storeGuess(miko, 2, {
          at: "2025-12-02T12:00:00+01:00",
          points: 600,
          teaNameAt: "2025-12-02T08:00:00+01:00",
          teaType: TeaType.BLACK,
          teaTypeAt: "2025-12-02T11:00:00+01:00",
        });
        await storeGuess(nita, 2, {
          at: "2025-12-02T13:00:00+01:00",
          ingredientsAt: "2025-12-02T10:30:00+01:00",
          points: 600,
          teaNameAt: "2025-12-02T10:00:00+01:00",
        });

        expect(summary(await getDailyRanking(day(2).id))).toEqual([
          { points: 600, rank: 1, userId: nita.id },
          { points: 600, rank: 2, userId: miko.id },
        ]);
      });

      it("puts an author-only guess after every guess with a tea answer time", async () => {
        await storeGuess(nita, 2, { ...personOnly(200), at: "2025-12-02T08:00:00+01:00" });
        await storeGuess(sony, 2, { at: "2025-12-02T19:59:00+01:00", points: 200 });

        expect(summary(await getDailyRanking(day(2).id))).toEqual([
          { points: 200, rank: 1, userId: sony.id },
          { points: 200, rank: 2, userId: nita.id },
        ]);
      });

      it("orders author-only guesses among themselves by username, not by createdAt", async () => {
        await storeGuess(nita, 2, { ...personOnly(200), at: "2025-12-02T08:00:00+01:00" });
        await storeGuess(miko, 2, { ...personOnly(200), at: "2025-12-02T09:00:00+01:00" });
        await storeGuess(sony, 2, { at: "2025-12-02T19:59:00+01:00", points: 200 });

        expect(summary(await getDailyRanking(day(2).id))).toEqual([
          { points: 200, rank: 1, userId: sony.id },
          { points: 200, rank: 2, userId: miko.id },
          { points: 200, rank: 3, userId: nita.id },
        ]);
      });

      it("orders rows from before the sections by createdAt, so an archived day keeps its order", async () => {
        await prisma.edition.update({ data: { status: EditionStatus.ARCHIVED }, where: { year: 2025 } });
        await storeGuess(miko, 2, { at: "2025-12-02T12:00:10+01:00", legacy: true, points: 450 });
        await storeGuess(nita, 2, { at: "2025-12-02T12:00:00+01:00", legacy: true, points: 450 });
        await storeGuess(sony, 2, { at: "2025-12-02T12:00:05+01:00", legacy: true, points: 450 });

        expect(summary(await getDailyRanking(day(2).id))).toEqual([
          { points: 450, rank: 1, userId: nita.id },
          { points: 450, rank: 2, userId: sony.id },
          { points: 450, rank: 3, userId: miko.id },
        ]);
      });

      it("then goes by username in Spanish ignoring case and accents, then userId, ranked 1..n", async () => {
        // More participants mean more days, so the reveal moves; the real clock is past it anyway.
        const players: Record<string, User> = {};
        for (const [index, username] of ["beto", "Beto"].entries()) {
          players[username] = await prisma.user.create({ data: { email: `player-${index}@example.com`, username } });
          await prisma.participation.create({
            data: { edition: { connect: { year: 2025 } }, user: { connect: { id: players[username].id } } },
          });
        }
        const [lowerId, higherId] = [players.beto, players.Beto].map(({ id }) => id).sort();
        const answeredAt = "2025-12-02T10:00:00+01:00";
        const ofId = (id: string) => Object.values(players).find((player) => player.id === id)!;
        // createdAt runs against the expected order: it must not decide a tie between rows with sections.
        await storeGuess(ofId(higherId), 2, { at: "2025-12-02T11:00:00+01:00", points: 400, teaNameAt: answeredAt });
        await storeGuess(ofId(lowerId), 2, { at: "2025-12-02T11:00:01+01:00", points: 400, teaNameAt: answeredAt });
        await storeGuess(sony, 2, { at: "2025-12-02T11:00:02+01:00", points: 400, teaNameAt: answeredAt });
        await storeGuess(nita, 2, { at: "2025-12-02T11:00:03+01:00", points: 400, teaNameAt: answeredAt });

        const ranking = await getDailyRanking(day(2).id);

        expect(ranking!.map(({ userId }) => userId)).toEqual([lowerId, higherId, nita.id, sony.id]);
        expect(ranking!.map(({ rank }) => rank)).toEqual([1, 2, 3, 4]);
      });

      it("keeps the place of a guess whose author is re-guessed at 22:00", async () => {
        await storeGuess(sony, 2, { at: "2025-12-02T09:00:00+01:00", points: 600 });
        await storeGuess(nita, 2, { at: "2025-12-02T10:00:00+01:00", points: 600 });
        // The re-guess keeps the tea answer time of 09:00; a wrong author adds nothing.
        await storeGuess(sony, 2, {
          at: "2025-12-02T22:00:00+01:00",
          personName: "Alguien",
          points: 600,
          teaNameAt: "2025-12-02T09:00:00+01:00",
        });

        expect(summary(await getDailyRanking(day(2).id))).toEqual([
          { points: 600, rank: 1, userId: sony.id },
          { points: 600, rank: 2, userId: nita.id },
        ]);
      });
    });

    describe("while the names are hidden", () => {
      beforeEach(() => freezeAt(NAMES_HIDDEN));

      it("shows the points without the person's share and orders and ranks by them", async () => {
        await storeGuess(nita, 2, { personName: "Anónimo", personPoints: 200, points: 1000 });
        await storeGuess(miko, 2, { points: 900 });
        await storeGuess(sony, 2, { legacy: true, points: 450 });

        expect(summary(await getDailyRanking(day(2).id))).toEqual([
          { points: 900, rank: 1, userId: miko.id },
          { points: 800, rank: 2, userId: nita.id },
          { points: 450, rank: 3, userId: sony.id },
        ]);
      });

      it("shows a person-only guess at 0 with a rank, never «Próximamente»", async () => {
        await storeGuess(sony, 2, personOnly(200));
        await storeGuess(miko, 2, { points: 300 });

        expect(summary(await getDailyRanking(day(2).id))).toEqual([
          { points: 300, rank: 1, userId: miko.id },
          { points: 0, rank: 2, userId: sony.id },
        ]);
      });

      it("breaks a tie in the shown points by who answered the tea earlier, whatever the stored totals", async () => {
        await storeGuess(nita, 2, { at: "2025-12-02T11:00:00+01:00", personPoints: 200, points: 700 });
        await storeGuess(miko, 2, { at: "2025-12-02T10:00:00+01:00", points: 500 });

        expect(summary(await getDailyRanking(day(2).id))).toEqual([
          { points: 500, rank: 1, userId: miko.id },
          { points: 500, rank: 2, userId: nita.id },
        ]);
      });

      it("puts the managers last with no rank, ordered by their shown points", async () => {
        await storeGuess(admin, 2, { personPoints: 500, points: 700 });
        await storeGuess(manager, 2, { points: 300 });
        await storeGuess(nita, 2, { points: 100 });

        expect(summary(await getDailyRanking(day(2).id))).toEqual([
          { points: 100, rank: 1, userId: nita.id },
          { points: 300, rank: null, userId: manager.id },
          { points: 200, rank: null, userId: admin.id },
        ]);
      });
    });

    it("shows the full points once the names are out", async () => {
      freezeAt(NAMES_OUT);
      await storeGuess(nita, 2, { personPoints: 200, points: 1000 });
      await storeGuess(miko, 2, { points: 900 });
      await storeGuess(sony, 2, personOnly(200));

      expect(summary(await getDailyRanking(day(2).id))).toEqual([
        { points: 1000, rank: 1, userId: nita.id },
        { points: 900, rank: 2, userId: miko.id },
        { points: 200, rank: 3, userId: sony.id },
      ]);
    });

    it("counts no guess of a day whose tea is not out yet, and counts them after 20:00", async () => {
      await storeGuess(sony, 3, { points: 400 });
      await storeGuess(manager, 3, { points: 300 });

      freezeAt(NAMES_HIDDEN);
      expect(summary(await getDailyRanking(day(3).id))).toEqual([]);

      vi.setSystemTime(new Date(DAY_3_TEA_OUT));
      expect(summary(await getDailyRanking(day(3).id))).toEqual([
        { points: 400, rank: 1, userId: sony.id },
        { points: 300, rank: null, userId: manager.id },
      ]);
    });
  });

  describe("getOverallRanking", () => {
    it("adds up the latest guess of each user per day and orders by the total", async () => {
      await storeGuess(sony, 1, { at: "2025-12-01T09:00:00+01:00", points: 150 });
      await storeGuess(sony, 1, { at: "2025-12-01T10:00:00+01:00", points: 740 });
      await storeGuess(sony, 2, { points: 200 });
      await storeGuess(miko, 1, { at: "2025-12-01T09:30:00+01:00", points: 300 });
      await storeGuess(miko, 1, { at: "2025-12-01T11:00:00+01:00", points: 900 });
      await storeGuess(miko, 2, { points: 600 });
      await storeGuess(nita, 1, { points: 1000 });

      expect(summary(await getOverallRanking(2025))).toEqual([
        { points: 1500, rank: 1, userId: miko.id },
        { points: 1000, rank: 2, userId: nita.id },
        { points: 940, rank: 3, userId: sony.id },
      ]);
    });

    it("ranks the participants, puts the managers last with no rank and leaves anyone else out", async () => {
      const outsider = await prisma.user.create({ data: { email: "fuera@example.com", username: "Fuera" } });
      await storeGuess(nita, 1, { points: 400 });
      await storeGuess(nita, 2, { points: 200 });
      await storeGuess(sony, 2, { points: 600 });
      await storeGuess(miko, 1, { points: 200 });
      await storeGuess(manager, 2, { points: 2000 });
      await storeGuess(admin, 1, { points: 100 });
      await storeGuess(outsider, 1, { points: 5000 });

      // Ñita and Sony tie at 600: Ñ sorts after N and before S in Spanish.
      expect(summary(await getOverallRanking(2025))).toEqual([
        { points: 600, rank: 1, userId: nita.id },
        { points: 600, rank: 1, userId: sony.id },
        { points: 200, rank: 3, userId: miko.id },
        { points: 2000, rank: null, userId: manager.id },
        { points: 100, rank: null, userId: admin.id },
      ]);
    });

    it("marks every manager's entry as a manager and no participant's", async () => {
      await storeGuess(nita, 1, { points: 400 });
      await storeGuess(sony, 2, { points: 600 });
      await storeGuess(manager, 2, { points: 2000 });
      await storeGuess(admin, 1, { points: 100 });

      expect(managerFlags(await getOverallRanking(2025))).toEqual([
        { isManager: false, rank: 1, userId: sony.id },
        { isManager: false, rank: 2, userId: nita.id },
        { isManager: true, rank: null, userId: manager.id },
        { isManager: true, rank: null, userId: admin.id },
      ]);
    });

    it("gives competition ranks, ties ordered by username in Spanish ignoring case and accents, then userId", async () => {
      // More participants mean more days, so the reveal moves; the real clock is past it anyway.
      const players: Record<string, User> = {};
      for (const [index, username] of ["Zoe", "Nora", "beto", "Beto", "Álvaro", "ana"].entries()) {
        players[username] = await prisma.user.create({ data: { email: `player-${index}@example.com`, username } });
        await prisma.participation.create({
          data: { edition: { connect: { year: 2025 } }, user: { connect: { id: players[username].id } } },
        });
        await storeGuess(players[username], 1, { points: 400 });
      }
      await storeGuess(nita, 1, { points: 400 });
      await storeGuess(sony, 1, { points: 700 });
      await storeGuess(miko, 1, { points: 100 });

      const ranking = await getOverallRanking(2025);

      expect(ranking!.map(({ userId }) => userId)).toEqual([
        sony.id,
        players["Álvaro"].id,
        players.ana.id,
        ...[players.beto.id, players.Beto.id].sort(),
        players.Nora.id,
        nita.id,
        players.Zoe.id,
        miko.id,
      ]);
      expect(ranking!.map(({ rank }) => rank)).toEqual([1, 2, 2, 2, 2, 2, 2, 2, 9]);
    });

    describe("while the names are hidden", () => {
      beforeEach(() => freezeAt(NAMES_HIDDEN));

      it("adds up the points without the person's share, person-only guesses at 0", async () => {
        await storeGuess(nita, 1, { personPoints: 200, points: 1000 });
        await storeGuess(nita, 2, personOnly(600));
        await storeGuess(miko, 1, { points: 1000 });
        await storeGuess(miko, 2, { points: 250 });
        await storeGuess(sony, 1, { legacy: true, points: 300 });
        await storeGuess(admin, 1, { personPoints: 200, points: 1000 });
        await storeGuess(admin, 2, personOnly(600));

        expect(summary(await getOverallRanking(2025))).toEqual([
          { points: 1250, rank: 1, userId: miko.id },
          { points: 800, rank: 2, userId: nita.id },
          { points: 300, rank: 3, userId: sony.id },
          { points: 800, rank: null, userId: admin.id },
        ]);
      });

      it("leaves out the guesses of a day whose tea is not out yet, and counts them after 20:00", async () => {
        await storeGuess(nita, 2, { points: 100 });
        await storeGuess(nita, 3, { points: 1000 });
        await storeGuess(sony, 2, { points: 500 });
        await storeGuess(sony, 4, { points: 1000 });
        await storeGuess(miko, 3, { personPoints: 100, points: 300 });

        expect(summary(await getOverallRanking(2025))).toEqual([
          { points: 500, rank: 1, userId: sony.id },
          { points: 100, rank: 2, userId: nita.id },
        ]);

        vi.setSystemTime(new Date(DAY_3_TEA_OUT));
        expect(summary(await getOverallRanking(2025))).toEqual([
          { points: 1100, rank: 1, userId: nita.id },
          { points: 500, rank: 2, userId: sony.id },
          { points: 200, rank: 3, userId: miko.id },
        ]);
      });

      it("leaves out a manager's guesses of a day whose tea is not out yet", async () => {
        await storeGuess(manager, 2, { points: 100 });
        await storeGuess(manager, 3, { points: 900 });
        await storeGuess(admin, 3, { points: 900 });

        expect(summary(await getOverallRanking(2025))).toEqual([{ points: 100, rank: null, userId: manager.id }]);
      });
    });

    it("adds up the full points once the names are out, every day counted", async () => {
      freezeAt(NAMES_OUT);
      await storeGuess(nita, 1, { personPoints: 200, points: 1000 });
      await storeGuess(nita, 2, personOnly(600));
      await storeGuess(nita, 5, { points: 50 });
      await storeGuess(miko, 1, { points: 1000 });

      expect(summary(await getOverallRanking(2025))).toEqual([
        { points: 1650, rank: 1, userId: nita.id },
        { points: 1000, rank: 2, userId: miko.id },
      ]);
    });

    it("adds up the stored points of an archived edition, rows from before the sections included", async () => {
      await prisma.edition.update({ data: { status: EditionStatus.ARCHIVED }, where: { year: 2025 } });
      await storeGuess(nita, 1, { legacy: true, personName: "Deinos", points: 900 });
      await storeGuess(nita, 2, { legacy: true, points: 100 });
      await storeGuess(sony, 3, { personPoints: 200, points: 700 });

      expect(summary(await getOverallRanking(2025))).toEqual([
        { points: 1000, rank: 1, userId: nita.id },
        { points: 700, rank: 2, userId: sony.id },
      ]);
    });
  });
});
