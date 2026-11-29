import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Day, TeaIngredient, TeaType, User } from "@/generated/prisma/client";
import { createTeaGuess } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import { getDailyRanking, getOverallRanking } from "@/lib/services/ranking-service";

describe("Ranking service", () => {
  let user1: User;
  let user2: User;
  let user3: User;
  let day1: Day;
  let day2: Day;
  let apple: TeaIngredient;
  let lemon: TeaIngredient;
  let cinnamon: TeaIngredient;
  beforeEach(async () => {
    // The seed's manager (Deinos) and admin (CarlosC) always go last, so the ranked players are three of its USERs.
    user1 = await prisma.user.findFirstOrThrow({ where: { username: "Sony" } });
    user2 = await prisma.user.findFirstOrThrow({ where: { username: "mikoalilla" } });
    user3 = await prisma.user.findFirstOrThrow({ where: { username: "Ñita" } });
    day1 = await prisma.day.findFirstOrThrow({ where: { dayNumber: 1, year: 2025 } });
    day2 = await prisma.day.findFirstOrThrow({ where: { dayNumber: 2, year: 2025 } });
    apple = await prisma.teaIngredient.findUniqueOrThrow({ where: { name: "Manzana" } });
    lemon = await prisma.teaIngredient.findUniqueOrThrow({ where: { name: "Limón" } });
    cinnamon = await prisma.teaIngredient.findUniqueOrThrow({ where: { name: "Canela" } });
  });
  describe("getDailyRanking", () => {
    it("should order users by points", async () => {
      // User2: good guess on name, wrong type (740 points) => 180 name + 180 person + 0 type + 180 ingredients + 200 time
      await createTeaGuess(
        user2.id,
        day1.id,
        { ingredients: [apple.id], personName: "Deino", teaName: "Ruta desierto", teaType: TeaType.HERBAL },
        740,
      );

      // User1: perfect guess (1000 points) => 200 name + 200 person + 200 type + 200 ingredients + 200 time
      await createTeaGuess(
        user1.id,
        day1.id,
        {
          ingredients: [apple.id, lemon.id],
          personName: "Deinos",
          teaName: "Ruta del desierto",
          teaType: TeaType.ROOIBOS,
        },
        1000,
      );

      // User3: partial guess (580 points) => 100 name + 160 person + 200 type + 0 ingredients + 120 time
      await createTeaGuess(
        user3.id,
        day1.id,
        { ingredients: [], personName: "David", teaName: "Desierto", teaType: TeaType.ROOIBOS },
        580,
      );

      const ranking = await getDailyRanking(day1.id);

      expect(ranking).not.toBeNull();
      expect(ranking![0].points).toBe(1000);
      expect(ranking![1].points).toBe(740);
      expect(ranking![2].points).toBe(580);
    });

    it("should break ties base on who guessed EARLIER", async () => {
      // User3: 780 points => 160 name + 200 person + 200 type + 20 ingredients + 200 time
      const guess1 = await createTeaGuess(
        user3.id,
        day2.id,
        { ingredients: [], personName: "Sony", teaName: "Té especial", teaType: TeaType.OOLONG },
        780,
      );

      // User2: 780 points => 140 name + 40 person + 200 type + 200 ingredients + 200 time
      const guess2 = await createTeaGuess(
        user2.id,
        day2.id,
        { ingredients: [], personName: "miko", teaName: "Especial", teaType: TeaType.OOLONG },
        780,
      );

      // User1: lower score (390 points) => 90 name + 0 person + 100 type + 0 ingredients + 200 time
      const guess3 = await createTeaGuess(
        user1.id,
        day2.id,
        { ingredients: [], teaName: "Oolong", teaType: TeaType.BLACK },
        390,
      );

      const date = new Date();
      await Promise.all([
        prisma.teaGuess.update({ data: { createdAt: date }, where: { id: guess1!.id } }),
        prisma.teaGuess.update({ data: { createdAt: new Date(date.getTime() + 5000) }, where: { id: guess2!.id } }),
        prisma.teaGuess.update({ data: { createdAt: new Date(date.getTime() + 10000) }, where: { id: guess3!.id } }),
      ]);

      const ranking = await getDailyRanking(day2.id);

      expect(ranking).not.toBeNull();
      expect(ranking![0].points).toBe(780);
      expect(ranking![0].userId).toBe(user3.id);
      expect(ranking![1].points).toBe(780);
      expect(ranking![1].userId).toBe(user2.id);
      expect(ranking![2].points).toBe(390);
      expect(ranking![2].userId).toBe(user1.id);
    });

    it("should only count the LAST guess of a user for that day", async () => {
      // User1: good guess (410 points) => 160 name + 0 person + 0 type + 200 ingredients + 50 time
      const guess1 = await createTeaGuess(
        user1.id,
        day2.id,
        { ingredients: [], teaName: "Pakistaní", teaType: TeaType.GREEN },
        410,
      );

      // User2: moderate guess (446 points) => 80 name + 0 person + 200 type + 66 ingredients + 100 time
      await createTeaGuess(
        user2.id,
        day2.id,
        { ingredients: [cinnamon.id], teaName: "Chai", teaType: TeaType.BLACK },
        446,
      );

      // User1: better guess (656 points) => 160 name + 180 person + 200 type + 66 ingredients + 50 time
      const guess2 = await createTeaGuess(
        user1.id,
        day2.id,
        { ingredients: [cinnamon.id], personName: "Ñita", teaName: "Pakistani", teaType: TeaType.BLACK },
        656,
      );

      // User1: Best guess (716 points) => 200 name + 200 person + 200 type + 66 ingredients + 50 time
      const guess3 = await createTeaGuess(
        user1.id,
        day2.id,
        { ingredients: [cinnamon.id], personName: "Anónimo", teaName: "Té pakistaní", teaType: TeaType.BLACK },
        716,
      );

      const date = new Date();
      await Promise.all([
        prisma.teaGuess.update({ data: { createdAt: date }, where: { id: guess1!.id } }),
        prisma.teaGuess.update({ data: { createdAt: new Date(date.getTime() + 5000) }, where: { id: guess2!.id } }),
        prisma.teaGuess.update({ data: { createdAt: new Date(date.getTime() + 10000) }, where: { id: guess3!.id } }),
      ]);

      const ranking = await getDailyRanking(day2.id);

      expect(ranking).not.toBeNull();
      expect(ranking![0].points).toBe(716);
      expect(ranking![0].userId).toBe(user1.id);
      expect(ranking![1].points).toBe(446);
      expect(ranking![1].userId).toBe(user2.id);
    });
  });
  describe("getOverallRanking", () => {
    it("should order users by points", async () => {
      // User1 940 points: day1 -> 740 points, day2 -> 200 points
      await createTeaGuess(
        user1.id,
        day1.id,
        { ingredients: [apple.id], personName: "Dein", teaName: "Ruta del desierto", teaType: TeaType.ROOIBOS },
        740,
      );
      await createTeaGuess(
        user1.id,
        day2.id,
        { ingredients: [apple.id, lemon.id], personName: "Deinos", teaName: "Té Pakistaní", teaType: TeaType.ROOIBOS },
        200,
      );

      // User2 1500 points: day1 -> 900 points, day2 -> 600 points
      await createTeaGuess(
        user2.id,
        day1.id,
        { ingredients: [apple.id], personName: "Deino", teaName: "Ruta desierto", teaType: TeaType.HERBAL },
        900,
      );
      await createTeaGuess(
        user2.id,
        day2.id,
        { ingredients: [apple.id], personName: "miko", teaName: "Té Pakistaní", teaType: TeaType.BLACK },
        600,
      );

      // User3 1000 points: day1-> 1000 points
      await createTeaGuess(
        user3.id,
        day1.id,
        { ingredients: [], personName: "David", teaName: "Ruta del desierto", teaType: TeaType.ROOIBOS },
        1000,
      );

      const ranking = await getOverallRanking(2025);

      expect(ranking).not.toBeNull();
      expect(ranking![0].points).toBe(1500);
      expect(ranking![0].userId).toBe(user2.id);
      expect(ranking![1].points).toBe(1000);
      expect(ranking![1].userId).toBe(user3.id);
      expect(ranking![2].points).toBe(940);
      expect(ranking![2].userId).toBe(user1.id);
    });

    it("should only count the LAST guess of a user for every day", async () => {
      // User1 940 points: day1 -> 740 points, day2 -> 200 points
      const guess111 = await createTeaGuess(
        user1.id,
        day1.id,
        { ingredients: [apple.id], personName: "Adcc", teaName: "Té especial", teaType: TeaType.ROOIBOS },
        150,
      );
      const guess112 = await createTeaGuess(
        user1.id,
        day1.id,
        { ingredients: [apple.id], personName: "Dein", teaName: "Ruta del desierto", teaType: TeaType.ROOIBOS },
        740,
      );
      await createTeaGuess(
        user1.id,
        day2.id,
        { ingredients: [apple.id, lemon.id], personName: "Deinos", teaName: "Té Pakistaní", teaType: TeaType.ROOIBOS },
        200,
      );

      // User2 1500 points: day1 -> 900 points, day2 -> 600 points
      const guess211 = await createTeaGuess(
        user2.id,
        day1.id,
        { ingredients: [cinnamon.id], personName: "Deino", teaName: "Ascae té", teaType: TeaType.BLACK },
        300,
      );
      const guess212 = await createTeaGuess(
        user2.id,
        day1.id,
        { ingredients: [apple.id], personName: "Deino", teaName: "Ruta desierto", teaType: TeaType.HERBAL },
        900,
      );
      await createTeaGuess(
        user2.id,
        day2.id,
        { ingredients: [apple.id], personName: "miko", teaName: "Té Pakistaní", teaType: TeaType.BLACK },
        600,
      );

      const date = new Date();
      await Promise.all([
        prisma.teaGuess.update({ data: { createdAt: date }, where: { id: guess111!.id } }),
        prisma.teaGuess.update({ data: { createdAt: new Date(date.getTime() + 5000) }, where: { id: guess211!.id } }),
        prisma.teaGuess.update({ data: { createdAt: new Date(date.getTime() + 10000) }, where: { id: guess112!.id } }),
        prisma.teaGuess.update({ data: { createdAt: new Date(date.getTime() + 20000) }, where: { id: guess212!.id } }),
      ]);

      const ranking = await getOverallRanking(2025);

      expect(ranking).not.toBeNull();
      expect(ranking![0].points).toBe(1500);
      expect(ranking![0].userId).toBe(user2.id);
      expect(ranking![1].points).toBe(940);
      expect(ranking![1].userId).toBe(user1.id);
    });
  });
  // The seed enrols Deinos (EXECUTEAVE), Ñita, Sony and mikoalilla (USER) and a guest in 2025; CarlosC (ADMIN) has no
  // participation. Outside the "names hidden" block the real clock is long past the 2025 reveal.
  describe("who appears, and in which group", () => {
    let admin: User;
    let manager: User;
    let outsider: User;
    beforeEach(async () => {
      admin = await prisma.user.findFirstOrThrow({ where: { username: "CarlosC" } });
      manager = await prisma.user.findFirstOrThrow({ where: { username: "Deinos" } });
      outsider = await prisma.user.create({ data: { email: "fuera@example.com", username: "Fuera" } });
    });

    it("ranks the participants, puts the managers last with no rank and leaves anyone else out of the daily ranking", async () => {
      await createTeaGuess(user3.id, day2.id, { ingredients: [], teaName: "Pakistaní", teaType: TeaType.BLACK }, 500);
      await createTeaGuess(user2.id, day2.id, { ingredients: [], teaName: "Chai", teaType: TeaType.BLACK }, 300);
      await createTeaGuess(
        manager.id,
        day2.id,
        { ingredients: [], teaName: "Pakistaní", teaType: TeaType.BLACK },
        1000,
      );
      await createTeaGuess(admin.id, day2.id, { ingredients: [], teaName: "Pakistaní", teaType: TeaType.BLACK }, 900);
      await createTeaGuess(
        outsider.id,
        day2.id,
        { ingredients: [], teaName: "Pakistaní", teaType: TeaType.BLACK },
        800,
      );

      const ranking = await getDailyRanking(day2.id);

      expect(ranking!.map(({ points, rank, userId }) => ({ points, rank, userId }))).toEqual([
        { points: 500, rank: 1, userId: user3.id },
        { points: 300, rank: 2, userId: user2.id },
        { points: 1000, rank: null, userId: manager.id },
        { points: 900, rank: null, userId: admin.id },
      ]);
    });

    it("does the same in the overall ranking, with competition ranks among the participants", async () => {
      await createTeaGuess(user3.id, day1.id, { ingredients: [], teaName: "Ruta", teaType: TeaType.ROOIBOS }, 400);
      await createTeaGuess(user3.id, day2.id, { ingredients: [], teaName: "Chai", teaType: TeaType.BLACK }, 200);
      await createTeaGuess(user1.id, day2.id, { ingredients: [], teaName: "Pakistaní", teaType: TeaType.BLACK }, 600);
      await createTeaGuess(user2.id, day1.id, { ingredients: [], teaName: "Ruta", teaType: TeaType.ROOIBOS }, 200);
      await createTeaGuess(
        manager.id,
        day2.id,
        { ingredients: [], teaName: "Pakistaní", teaType: TeaType.BLACK },
        2000,
      );
      await createTeaGuess(admin.id, day1.id, { ingredients: [], teaName: "Ruta", teaType: TeaType.ROOIBOS }, 100);
      await createTeaGuess(outsider.id, day1.id, { ingredients: [], teaName: "Ruta", teaType: TeaType.ROOIBOS }, 5000);

      const ranking = await getOverallRanking(2025);

      // Ñita and Sony tie at 600: Ñ sorts after N and before S in Spanish.
      expect(ranking!.map(({ points, rank, userId }) => ({ points, rank, userId }))).toEqual([
        { points: 600, rank: 1, userId: user3.id },
        { points: 600, rank: 1, userId: user1.id },
        { points: 200, rank: 3, userId: user2.id },
        { points: 2000, rank: null, userId: manager.id },
        { points: 100, rank: null, userId: admin.id },
      ]);
    });
  });
  // The seed's 2025 edition is active with five days, so its names come out on 5 December at 20:00. Only Date is
  // faked: the database driver keeps its real timers.
  describe("while the names are hidden", () => {
    let admin: User;
    let manager: User;
    beforeEach(async () => {
      admin = await prisma.user.findFirstOrThrow({ where: { username: "CarlosC" } });
      manager = await prisma.user.findFirstOrThrow({ where: { username: "Deinos" } });
      vi.stubEnv("ADVIENTEA_FAKE_NOW", "");
      vi.useFakeTimers({ now: new Date("2025-12-03T12:00:00+01:00"), toFake: ["Date"] });
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllEnvs();
    });

    it("shows the stored daily points and keeps person-only guesses «Próximamente», the managers' included", async () => {
      // Day 1 belongs to Deinos: Ñita names him and the tea, and keeps every point she was given.
      await createTeaGuess(
        user3.id,
        day1.id,
        { ingredients: [apple.id], personName: "Deinos", teaName: "Ruta del desierto", teaType: TeaType.ROOIBOS },
        1000,
      );
      await createTeaGuess(
        user2.id,
        day1.id,
        { ingredients: [apple.id], teaName: "Ruta del desierto", teaType: TeaType.ROOIBOS },
        900,
      );
      await createTeaGuess(user1.id, day1.id, { ingredients: [], personName: "Deinos" }, 400);
      await createTeaGuess(manager.id, day1.id, { ingredients: [], personName: "Anónimo" }, 0);
      await createTeaGuess(admin.id, day1.id, { ingredients: [], teaName: "Rooibos", teaType: TeaType.ROOIBOS }, 300);

      const ranking = await getDailyRanking(day1.id);

      expect(ranking!.map(({ points, rank, userId }) => ({ points, rank, userId }))).toEqual([
        { points: 1000, rank: 1, userId: user3.id },
        { points: 900, rank: 2, userId: user2.id },
        { points: -1, rank: null, userId: user1.id },
        { points: 300, rank: null, userId: admin.id },
        { points: -1, rank: null, userId: manager.id },
      ]);
    });

    it("adds up the stored overall points, person scores included, the managers last", async () => {
      for (const player of [user3, admin]) {
        await createTeaGuess(
          player.id,
          day1.id,
          { ingredients: [apple.id], personName: "Deinos", teaName: "Ruta del desierto", teaType: TeaType.ROOIBOS },
          1000,
        );
        await createTeaGuess(player.id, day2.id, { ingredients: [], personName: "Anónimo" }, 600);
      }
      await createTeaGuess(
        user2.id,
        day1.id,
        { ingredients: [apple.id], teaName: "Ruta del desierto", teaType: TeaType.ROOIBOS },
        1000,
      );
      await createTeaGuess(user2.id, day2.id, { ingredients: [], teaName: "Chai", teaType: TeaType.BLACK }, 250);

      const ranking = await getOverallRanking(2025);

      expect(ranking!.map(({ points, rank, userId }) => ({ points, rank, userId }))).toEqual([
        { points: 1600, rank: 1, userId: user3.id },
        { points: 1250, rank: 2, userId: user2.id },
        { points: 1600, rank: null, userId: admin.id },
      ]);
    });
  });
});
