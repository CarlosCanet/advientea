import { describe, expect, it } from "vitest";

import { EditionStatus, Role } from "@/generated/prisma/enums";
import { type EditionInfo } from "@/lib/advientea-rules";
import {
  type BadgeAward,
  type BadgeDay,
  type BadgeGuess,
  type BadgeParticipation,
  type BadgeSnapshot,
  type BadgeStory,
  type BadgeUser,
  type StoredBadge,
  toBadgeWrites,
  toEditionBadgeAwards,
  toStoryLevel,
} from "@/lib/badge-awards";
import { type BadgeKey } from "@/lib/badge-rules";

// December is outside daylight saving time: Madrid is UTC+1 in every instant below.
const YEAR = 2026;

/** An instant from a Madrid wall-clock time on a December day of 2026, e.g. at(3, "20:00"). */
function at(day: number, time: string, year = YEAR): Date {
  return new Date(`${year}-12-${String(day).padStart(2, "0")}T${time}:00+01:00`);
}

function makeEdition(lastDayNumber: number, year = YEAR): EditionInfo {
  return { lastDayNumber, status: EditionStatus.ACTIVE, year };
}

function dayId(dayNumber: number): string {
  return `day-${dayNumber}`;
}

function makeDays(count: number): Array<BadgeDay> {
  return Array.from({ length: count }, (_, index) => ({ dayNumber: index + 1, id: dayId(index + 1) }));
}

function makeUser(id: string, role: Role = Role.USER, username = id): BadgeUser {
  return { id, role, username };
}

let participationSequence = 0;

/**
 * An enrolment; `dayNumber` null for one without a day, `userId` null for a guest, `story` null for one without a tea
 * or without a story.
 */
/** When the enrolments of the fixtures were made by default: weeks before the edition starts. */
const ENROLLED_AT = new Date("2026-11-15T12:00:00+01:00");

function makeParticipation(
  userId: null | string,
  dayNumber: null | number,
  story: BadgeStory | null = null,
  createdAt: Date = ENROLLED_AT,
): BadgeParticipation {
  participationSequence += 1;
  return {
    createdAt,
    dayId: dayNumber === null ? null : dayId(dayNumber),
    id: `participation-${String(participationSequence).padStart(4, "0")}`,
    story,
    userId,
  };
}

/** A story with the given parts (null for a missing one), images and video. */
function makeStory(
  parts: [null | string, null | string, null | string],
  imageCount = 0,
  youtubeURL: null | string = null,
): BadgeStory {
  return { imageCount, parts, youtubeURL };
}

const FULL_STORY = makeStory(["Érase una vez", "un té", "que se bebió"], 2, "https://www.youtube.com/watch?v=abc");

let guessSequence = 0;

/**
 * A stored attempt with every section answered wrong by default (0 points, no answer time). `points` defaults to the
 * sum of the section points given.
 */
function makeGuess(userId: string, dayNumber: number, overrides: Partial<BadgeGuess> = {}): BadgeGuess {
  guessSequence += 1;
  const guess: BadgeGuess = {
    createdAt: at(dayNumber, "10:00"),
    dayId: dayId(dayNumber),
    id: `guess-${String(guessSequence).padStart(4, "0")}`,
    ingredientsAnsweredAt: null,
    ingredientsPoints: 0,
    personPoints: 0,
    points: 0,
    teaNameAnsweredAt: null,
    teaNamePoints: 0,
    teaTypeAnsweredAt: null,
    teaTypePoints: 0,
    userId,
    ...overrides,
  };
  const sectionSum =
    (guess.ingredientsPoints ?? 0) +
    (guess.personPoints ?? 0) +
    (guess.teaNamePoints ?? 0) +
    (guess.teaTypePoints ?? 0);
  return { ...guess, points: overrides.points ?? sectionSum };
}

/** A row from 2025: no section data, only the total. */
function makeLegacyGuess(userId: string, dayNumber: number, points = 600): BadgeGuess {
  return makeGuess(userId, dayNumber, {
    ingredientsPoints: null,
    personPoints: null,
    points,
    teaNamePoints: null,
    teaTypePoints: null,
  });
}

const NAME_HIT = { teaNamePoints: 125 };
const TYPE_HIT = { teaTypePoints: 100 };
const INGREDIENTS_HIT = { ingredientsPoints: 125 };
const PERSON_HIT = { personPoints: 200 };
const WHOLE_TEA_HIT = { ...NAME_HIT, ...TYPE_HIT, ...INGREDIENTS_HIT };

function makeSnapshot(input: {
  days?: Array<BadgeDay>;
  edition: EditionInfo;
  guesses?: Array<BadgeGuess>;
  participations?: Array<BadgeParticipation>;
  users?: Array<BadgeUser>;
}): BadgeSnapshot {
  return {
    days: input.days ?? makeDays(input.edition.lastDayNumber),
    edition: input.edition,
    guesses: input.guesses ?? [],
    participations: input.participations ?? [],
    users: input.users ?? [],
  };
}

function awardOf(awards: ReadonlyArray<BadgeAward>, userId: string, badgeKey: BadgeKey): BadgeAward | undefined {
  return awards.find((award) => award.userId === userId && award.badgeKey === badgeKey);
}

function keysOf(awards: ReadonlyArray<BadgeAward>, userId: string): Array<BadgeKey> {
  return awards.filter((award) => award.userId === userId).map((award) => award.badgeKey);
}

/** The expected award for these levels; its dates are checked under "tier dates", here any list will do. */
function award(userId: string, badgeKey: BadgeKey, progress: number, tier: 1 | 2 | 3): BadgeAward {
  return { badgeKey, progress, tier, tierReachedAt: expect.any(Array) as Array<Date>, userId };
}

describe("toEditionBadgeAwards", () => {
  describe("without guesses", () => {
    it("gives an enrolled user only `participant`, and nothing to an unenrolled manager or a guest", () => {
      const snapshot = makeSnapshot({
        edition: makeEdition(3),
        participations: [makeParticipation("ana", 1), makeParticipation(null, 2), makeParticipation("beto", 3)],
        users: [makeUser("ana"), makeUser("beto"), makeUser("gerente", Role.ADMIN)],
      });

      expect(toEditionBadgeAwards(snapshot, at(3, "20:00"))).toEqual([
        award("ana", "participant", 1, 1),
        award("beto", "participant", 1, 1),
      ]);
    });

    it("gives `participant` to an enrolled manager", () => {
      const snapshot = makeSnapshot({
        edition: makeEdition(2),
        participations: [makeParticipation("deinos", 1), makeParticipation(null, 2)],
        users: [makeUser("deinos", Role.EXECUTEAVE)],
      });

      expect(toEditionBadgeAwards(snapshot, at(2, "20:00"))).toEqual([award("deinos", "participant", 1, 1)]);
    });

    it("gives `participant` before the first day opens, whatever the clock", () => {
      const snapshot = makeSnapshot({
        edition: makeEdition(2),
        participations: [makeParticipation("ana", 1), makeParticipation(null, 2)],
        users: [makeUser("ana")],
      });

      expect(toEditionBadgeAwards(snapshot, new Date("2026-11-20T12:00:00+01:00"))).toEqual([
        award("ana", "participant", 1, 1),
      ]);
    });

    it("leaves out a participation whose account is not among the snapshot's users", () => {
      const snapshot = makeSnapshot({
        edition: makeEdition(2),
        participations: [makeParticipation("ana", 1), makeParticipation("ghost", 2)],
        users: [makeUser("ana")],
      });

      expect(toEditionBadgeAwards(snapshot, at(2, "20:00"))).toEqual([award("ana", "participant", 1, 1)]);
    });
  });

  describe("an edition without a catalogue", () => {
    it("gives nothing for 2025, even with enrolments and guesses with sections", () => {
      const snapshot = makeSnapshot({
        edition: makeEdition(3, 2025),
        guesses: [
          {
            ...makeGuess("ana", 2, { ...WHOLE_TEA_HIT, ...PERSON_HIT, teaTypeAnsweredAt: at(2, "09:00", 2025) }),
            createdAt: at(2, "09:00", 2025),
          },
        ],
        participations: [makeParticipation("ana", 1), makeParticipation("beto", 2), makeParticipation("carla", 3)],
        users: [makeUser("ana"), makeUser("beto"), makeUser("carla")],
      });

      expect(toEditionBadgeAwards(snapshot, at(3, "21:00", 2025))).toEqual([]);
    });
  });

  describe("counted days", () => {
    const users = [makeUser("ana"), makeUser("beto"), makeUser("carla")];

    it("counts a day from 20:00 Madrid on its date and not a minute before", () => {
      const snapshot = makeSnapshot({
        edition: makeEdition(3),
        guesses: [makeGuess("ana", 3, TYPE_HIT)],
        participations: [makeParticipation("ana", 1), makeParticipation("beto", 2), makeParticipation("carla", 3)],
        users,
      });

      const before = toEditionBadgeAwards(snapshot, at(3, "19:59"));
      expect(awardOf(before, "ana", "tea-type")).toBeUndefined();
      expect(awardOf(before, "ana", "guess-days")).toBeUndefined();

      const atReveal = toEditionBadgeAwards(snapshot, at(3, "20:00"));
      expect(awardOf(atReveal, "ana", "tea-type")).toEqual(award("ana", "tea-type", 1, 1));
      expect(awardOf(atReveal, "ana", "guess-days")).toEqual(award("ana", "guess-days", 1, 1));
    });

    it("counts the reveal given as a UTC instant (19:00Z is 20:00 in Madrid)", () => {
      const snapshot = makeSnapshot({
        edition: makeEdition(3),
        guesses: [makeGuess("ana", 3, TYPE_HIT)],
        participations: [makeParticipation("ana", 1), makeParticipation("beto", 2), makeParticipation("carla", 3)],
        users,
      });

      expect(
        awardOf(toEditionBadgeAwards(snapshot, new Date("2026-12-03T18:59:00Z")), "ana", "tea-type"),
      ).toBeUndefined();
      expect(awardOf(toEditionBadgeAwards(snapshot, new Date("2026-12-03T19:00:00Z")), "ana", "tea-type")).toEqual(
        award("ana", "tea-type", 1, 1),
      );
    });

    it("does not count tomorrow's day", () => {
      const snapshot = makeSnapshot({
        edition: makeEdition(5),
        guesses: [makeGuess("ana", 2, TYPE_HIT), makeGuess("ana", 4, TYPE_HIT)],
        participations: [
          makeParticipation("ana", 1),
          makeParticipation(null, 2),
          makeParticipation(null, 3),
          makeParticipation(null, 4),
          makeParticipation(null, 5),
        ],
        users: [makeUser("ana")],
      });

      const awards = toEditionBadgeAwards(snapshot, at(3, "20:00"));

      expect(awardOf(awards, "ana", "tea-type")).toEqual(award("ana", "tea-type", 1, 1));
      expect(awardOf(awards, "ana", "guess-days")).toEqual(award("ana", "guess-days", 1, 1));
    });

    it("does not count a Day row above N, even with guesses and after its date", () => {
      const snapshot = makeSnapshot({
        days: makeDays(4),
        edition: makeEdition(3),
        guesses: [makeGuess("ana", 2, TYPE_HIT), makeGuess("ana", 4, TYPE_HIT)],
        participations: [makeParticipation("ana", 1), makeParticipation("beto", 2), makeParticipation("carla", 3)],
        users,
      });

      const awards = toEditionBadgeAwards(snapshot, at(4, "21:00"));

      expect(awardOf(awards, "ana", "tea-type")).toEqual(award("ana", "tea-type", 1, 1));
      expect(awardOf(awards, "ana", "guess-days")).toEqual(award("ana", "guess-days", 1, 1));
    });
  });

  describe("the counted guess is the latest one per user and day", () => {
    const edition = makeEdition(3);
    const participations = [makeParticipation("ana", 1), makeParticipation(null, 2), makeParticipation(null, 3)];
    const users = [makeUser("ana")];

    it("ignores an earlier hit when the latest attempt misses, but still counts the day as guessed", () => {
      const earlier = { ...makeGuess("ana", 2, TYPE_HIT), createdAt: at(2, "08:00") };
      const latest = { ...makeGuess("ana", 2), createdAt: at(2, "11:00") };

      for (const guesses of [
        [earlier, latest],
        [latest, earlier],
      ]) {
        const awards = toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), at(3, "20:00"));

        expect(awardOf(awards, "ana", "tea-type")).toBeUndefined();
        expect(awardOf(awards, "ana", "guess-days")).toEqual(award("ana", "guess-days", 1, 1));
      }
    });

    it("counts a hit in the latest attempt after an earlier miss", () => {
      const earlier = { ...makeGuess("ana", 2), createdAt: at(2, "08:00") };
      const latest = { ...makeGuess("ana", 2, TYPE_HIT), createdAt: at(2, "11:00") };

      const awards = toEditionBadgeAwards(
        makeSnapshot({ edition, guesses: [latest, earlier], participations, users }),
        at(3, "20:00"),
      );

      expect(awardOf(awards, "ana", "tea-type")).toEqual(award("ana", "tea-type", 1, 1));
      expect(awardOf(awards, "ana", "guess-days")).toEqual(award("ana", "guess-days", 1, 1));
    });

    it("breaks a tie on createdAt with the greater id, whatever the input order", () => {
      const createdAt = at(2, "09:00");
      const lowerHits = { ...makeGuess("ana", 2, TYPE_HIT), createdAt, id: "guess-a" };
      const greaterMisses = { ...makeGuess("ana", 2), createdAt, id: "guess-b" };
      const lowerMisses = { ...makeGuess("ana", 2), createdAt, id: "guess-a" };
      const greaterHits = { ...makeGuess("ana", 2, TYPE_HIT), createdAt, id: "guess-b" };

      for (const guesses of [
        [lowerHits, greaterMisses],
        [greaterMisses, lowerHits],
      ]) {
        const awards = toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), at(3, "20:00"));
        expect(awardOf(awards, "ana", "tea-type")).toBeUndefined();
      }
      for (const guesses of [
        [lowerMisses, greaterHits],
        [greaterHits, lowerMisses],
      ]) {
        const awards = toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), at(3, "20:00"));
        expect(awardOf(awards, "ana", "tea-type")).toEqual(award("ana", "tea-type", 1, 1));
      }
    });

    it("counts one day once, however many attempts it has", () => {
      const guesses = [
        { ...makeGuess("ana", 2, TYPE_HIT), createdAt: at(2, "08:00") },
        { ...makeGuess("ana", 2, TYPE_HIT), createdAt: at(2, "09:00") },
        { ...makeGuess("ana", 2, TYPE_HIT), createdAt: at(2, "10:00") },
      ];

      const awards = toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), at(3, "20:00"));

      expect(awardOf(awards, "ana", "tea-type")).toEqual(award("ana", "tea-type", 1, 1));
      expect(awardOf(awards, "ana", "guess-days")).toEqual(award("ana", "guess-days", 1, 1));
    });
  });

  describe("rows without section points (2025 style)", () => {
    it("ignores them entirely, `guess-days` included", () => {
      const snapshot = makeSnapshot({
        edition: makeEdition(3),
        guesses: [makeLegacyGuess("ana", 2), makeLegacyGuess("gerente", 2), makeLegacyGuess("gerente", 3)],
        participations: [makeParticipation("ana", 1), makeParticipation(null, 2), makeParticipation(null, 3)],
        users: [makeUser("ana"), makeUser("gerente", Role.ADMIN)],
      });

      expect(toEditionBadgeAwards(snapshot, at(3, "20:00"))).toEqual([award("ana", "participant", 1, 1)]);
    });
  });

  describe("section badges", () => {
    // An unenrolled manager can guess the three days: the thirds are 1, 2, 3.
    const edition = makeEdition(3);
    const participations = [makeParticipation(null, 1), makeParticipation(null, 2), makeParticipation(null, 3)];
    const users = [makeUser("gerente", Role.ADMIN)];
    const now = at(3, "20:00");

    it.each([
      { atThreshold: { teaTypePoints: 100 }, below: { teaTypePoints: 99 }, key: "tea-type" as const },
      { atThreshold: { teaNamePoints: 125 }, below: { teaNamePoints: 124 }, key: "tea-name" as const },
      { atThreshold: { ingredientsPoints: 125 }, below: { ingredientsPoints: 124 }, key: "ingredients" as const },
    ])("$key counts a day exactly at the threshold and not one point below", ({ atThreshold, below, key }) => {
      const guesses = [makeGuess("gerente", 1, atThreshold), makeGuess("gerente", 2, below)];

      const awards = toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), now);

      expect(awardOf(awards, "gerente", key)).toEqual(award("gerente", key, 1, 1));
    });

    it.each([
      { below: { teaTypePoints: 99 }, key: "tea-type" as const },
      { below: { teaNamePoints: 124 }, key: "tea-name" as const },
      { below: { ingredientsPoints: 124 }, key: "ingredients" as const },
    ])("$key is not given when every day is below the threshold", ({ below, key }) => {
      const guesses = [makeGuess("gerente", 1, below), makeGuess("gerente", 2, below)];

      const awards = toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), now);

      expect(awardOf(awards, "gerente", key)).toBeUndefined();
    });

    it("judges hits by section points, never by the total", () => {
      const guesses = [makeGuess("gerente", 1, { points: 1000, teaTypePoints: 0 })];

      const awards = toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), now);

      expect(awardOf(awards, "gerente", "tea-type")).toBeUndefined();
      expect(awardOf(awards, "gerente", "guess-days")).toEqual(award("gerente", "guess-days", 1, 1));
    });

    it("`guess-days` counts every counted guess, with no hit or naming only the person", () => {
      const guesses = [makeGuess("gerente", 1), makeGuess("gerente", 2, PERSON_HIT)];

      const awards = toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), now);

      expect(awardOf(awards, "gerente", "guess-days")).toEqual(award("gerente", "guess-days", 2, 2));
    });

    it("counts each section on its own day: three sections hit on different days are a day each", () => {
      const guesses = [
        makeGuess("gerente", 1, NAME_HIT),
        makeGuess("gerente", 2, TYPE_HIT),
        makeGuess("gerente", 3, INGREDIENTS_HIT),
      ];

      const awards = toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), now);

      expect(awardOf(awards, "gerente", "tea-name")).toEqual(award("gerente", "tea-name", 1, 1));
      expect(awardOf(awards, "gerente", "tea-type")).toEqual(award("gerente", "tea-type", 1, 1));
      expect(awardOf(awards, "gerente", "ingredients")).toEqual(award("gerente", "ingredients", 1, 1));
    });
  });

  describe("early-guess", () => {
    const edition = makeEdition(3);
    const participations = [makeParticipation(null, 1), makeParticipation(null, 2), makeParticipation(null, 3)];
    const users = [makeUser("gerente", Role.ADMIN)];
    const now = at(3, "20:00");

    function earlyOf(guesses: Array<BadgeGuess>): BadgeAward | undefined {
      return awardOf(
        toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), now),
        "gerente",
        "early-guess",
      );
    }

    it("counts a type hit answered at 12:59 Madrid (11:59Z)", () => {
      expect(
        earlyOf([makeGuess("gerente", 2, { ...TYPE_HIT, teaTypeAnsweredAt: new Date("2026-12-02T11:59:00Z") })]),
      ).toEqual(award("gerente", "early-guess", 1, 1));
    });

    it("does not count a type hit answered at 13:00 Madrid (12:00Z)", () => {
      expect(
        earlyOf([makeGuess("gerente", 2, { ...TYPE_HIT, teaTypeAnsweredAt: new Date("2026-12-02T12:00:00Z") })]),
      ).toBeUndefined();
    });

    it("does not count a name missed at 08:00 when the type was hit at 15:00", () => {
      expect(
        earlyOf([
          makeGuess("gerente", 2, {
            ...TYPE_HIT,
            teaNameAnsweredAt: new Date("2026-12-02T07:00:00Z"),
            teaNamePoints: 0,
            teaTypeAnsweredAt: new Date("2026-12-02T14:00:00Z"),
          }),
        ]),
      ).toBeUndefined();
    });

    it("does not count a hit section without an answer time", () => {
      expect(earlyOf([makeGuess("gerente", 2, { ...WHOLE_TEA_HIT })])).toBeUndefined();
    });

    it("reads each section's own answer time", () => {
      expect(
        earlyOf([
          makeGuess("gerente", 2, {
            ...NAME_HIT,
            teaNameAnsweredAt: new Date("2026-12-02T14:00:00Z"),
            teaTypeAnsweredAt: new Date("2026-12-02T08:00:00Z"),
            teaTypePoints: 0,
          }),
        ]),
      ).toBeUndefined();
    });

    it.each([
      { hit: { ...NAME_HIT, teaNameAnsweredAt: new Date("2026-12-02T08:00:00Z") }, section: "name" },
      { hit: { ...TYPE_HIT, teaTypeAnsweredAt: new Date("2026-12-02T08:00:00Z") }, section: "type" },
      {
        hit: { ...INGREDIENTS_HIT, ingredientsAnsweredAt: new Date("2026-12-02T08:00:00Z") },
        section: "ingredients",
      },
    ])("counts an early $section hit", ({ hit }) => {
      expect(earlyOf([makeGuess("gerente", 2, hit)])).toEqual(award("gerente", "early-guess", 1, 1));
    });

    it("does not count an early ingredients answer below the hit threshold", () => {
      expect(
        earlyOf([
          makeGuess("gerente", 2, { ingredientsAnsweredAt: new Date("2026-12-02T08:00:00Z"), ingredientsPoints: 124 }),
        ]),
      ).toBeUndefined();
    });

    it("counts one per day with an early hit", () => {
      expect(
        earlyOf([
          makeGuess("gerente", 1, { ...TYPE_HIT, teaTypeAnsweredAt: new Date("2026-12-01T09:00:00Z") }),
          makeGuess("gerente", 2, { ...NAME_HIT, teaNameAnsweredAt: new Date("2026-12-02T10:00:00Z") }),
          makeGuess("gerente", 3, { ...TYPE_HIT, teaTypeAnsweredAt: new Date("2026-12-03T16:00:00Z") }),
        ]),
      ).toEqual(award("gerente", "early-guess", 2, 2));
    });
  });

  describe("author", () => {
    // N = 5: the names come out at 20:00 Madrid on 5 December.
    const edition = makeEdition(5);
    const participations = [1, 2, 3, 4, 5].map((dayNumber) => makeParticipation(null, dayNumber));
    const users = [makeUser("gerente", Role.ADMIN)];
    const guesses = [1, 2, 3, 4, 5].map((dayNumber) => makeGuess("gerente", dayNumber, PERSON_HIT));

    it("is not given before the names are revealed, whatever the hits", () => {
      for (const now of [at(4, "20:00"), at(5, "19:59")]) {
        const awards = toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), now);
        expect(awardOf(awards, "gerente", "author")).toBeUndefined();
      }
      const atDay5Before = toEditionBadgeAwards(
        makeSnapshot({ edition, guesses, participations, users }),
        at(5, "19:59"),
      );
      expect(awardOf(atDay5Before, "gerente", "guess-days")).toEqual(award("gerente", "guess-days", 4, 3));
    });

    it("appears at 20:00 on day N with every counted day", () => {
      const awards = toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), at(5, "20:00"));

      // G = 5: thresholds 1, 2, 4.
      expect(awardOf(awards, "gerente", "author")).toEqual(award("gerente", "author", 5, 3));
    });

    it("counts a person hit at 200 points and not at 199", () => {
      const mixed = [makeGuess("gerente", 1, { personPoints: 200 }), makeGuess("gerente", 2, { personPoints: 199 })];

      const awards = toEditionBadgeAwards(
        makeSnapshot({ edition, guesses: mixed, participations, users }),
        at(5, "20:00"),
      );

      expect(awardOf(awards, "gerente", "author")).toEqual(award("gerente", "author", 1, 1));
    });
  });

  describe("thresholds per user", () => {
    // N = 5, everything counted and the names out.
    const edition = makeEdition(5);
    const now = at(5, "20:00");

    function typeHits(userId: string, dayNumbers: Array<number>): Array<BadgeGuess> {
      return dayNumbers.map((dayNumber) => makeGuess(userId, dayNumber, TYPE_HIT));
    }

    it.each([
      { days: [2], progress: 1, tier: 1 },
      { days: [2, 3], progress: 2, tier: 2 },
      { days: [2, 3, 4], progress: 3, tier: 3 },
      { days: [2, 3, 4, 5], progress: 4, tier: 3 },
    ] as const)(
      "an enrolled user with a day (G = 4: 1, 2, 3) with $progress days is at tier $tier",
      ({ days, progress, tier }) => {
        const snapshot = makeSnapshot({
          edition,
          guesses: typeHits("ana", [...days]),
          participations: [
            makeParticipation("ana", 1),
            makeParticipation(null, 2),
            makeParticipation(null, 3),
            makeParticipation(null, 4),
            makeParticipation(null, 5),
          ],
          users: [makeUser("ana")],
        });

        expect(awardOf(toEditionBadgeAwards(snapshot, now), "ana", "tea-type")).toEqual(
          award("ana", "tea-type", progress, tier),
        );
      },
    );

    it.each([
      { days: [1, 2], progress: 2, tier: 2 },
      { days: [1, 2, 3], progress: 3, tier: 2 },
      { days: [1, 2, 3, 4], progress: 4, tier: 3 },
      { days: [1, 2, 3, 4, 5], progress: 5, tier: 3 },
    ] as const)(
      "an unenrolled manager (G = 5: 1, 2, 4) with $progress days is at tier $tier",
      ({ days, progress, tier }) => {
        const snapshot = makeSnapshot({
          edition,
          guesses: typeHits("gerente", [...days]),
          participations: [1, 2, 3, 4, 5].map((dayNumber) => makeParticipation(null, dayNumber)),
          users: [makeUser("gerente", Role.EXECUTEAVE)],
        });

        expect(awardOf(toEditionBadgeAwards(snapshot, now), "gerente", "tea-type")).toEqual(
          award("gerente", "tea-type", progress, tier),
        );
      },
    );

    it("an enrolled user without a day uses N", () => {
      const snapshot = makeSnapshot({
        edition,
        guesses: typeHits("lola", [1, 2, 3]),
        participations: [makeParticipation("lola", null), ...[1, 2, 3, 4, 5].map((d) => makeParticipation(null, d))],
        users: [makeUser("lola")],
      });

      expect(awardOf(toEditionBadgeAwards(snapshot, now), "lola", "tea-type")).toEqual(award("lola", "tea-type", 3, 2));
    });

    it("an enrolled user whose day is above N has no day of their own and uses N", () => {
      const snapshot = makeSnapshot({
        days: makeDays(6),
        edition,
        guesses: typeHits("lola", [1, 2, 3]),
        participations: [makeParticipation("lola", 6), ...[1, 2, 3, 4, 5].map((d) => makeParticipation(null, d))],
        users: [makeUser("lola")],
      });

      expect(awardOf(toEditionBadgeAwards(snapshot, at(6, "21:00")), "lola", "tea-type")).toEqual(
        award("lola", "tea-type", 3, 2),
      );
    });

    it("`guess-days` uses the thirds too", () => {
      const snapshot = makeSnapshot({
        edition,
        guesses: [2, 3, 4].map((dayNumber) => makeGuess("ana", dayNumber)),
        participations: [makeParticipation("ana", 1), ...[2, 3, 4, 5].map((d) => makeParticipation(null, d))],
        users: [makeUser("ana")],
      });

      expect(awardOf(toEditionBadgeAwards(snapshot, now), "ana", "guess-days")).toEqual(
        award("ana", "guess-days", 3, 3),
      );
    });

    describe("`tea-name` uses 1, 3 and 7 whatever G", () => {
      // N = 8 with a day of her own: G = 7, whose thirds (1, 3, 5) would differ from 1, 3, 7.
      const longEdition = makeEdition(8);
      const longParticipations = [
        makeParticipation("ana", 8),
        ...[1, 2, 3, 4, 5, 6, 7].map((d) => makeParticipation(null, d)),
      ];

      it.each([
        { count: 1, tier: 1 },
        { count: 2, tier: 1 },
        { count: 3, tier: 2 },
        { count: 5, tier: 2 },
        { count: 6, tier: 2 },
        { count: 7, tier: 3 },
      ] as const)("with $count days it is at tier $tier", ({ count, tier }) => {
        const days = [1, 2, 3, 4, 5, 6, 7].slice(0, count);
        const snapshot = makeSnapshot({
          edition: longEdition,
          guesses: days.map((dayNumber) => makeGuess("ana", dayNumber, NAME_HIT)),
          participations: longParticipations,
          users: [makeUser("ana")],
        });

        const awards = toEditionBadgeAwards(snapshot, at(8, "20:00"));

        expect(awardOf(awards, "ana", "tea-name")).toEqual(award("ana", "tea-name", count, tier));
      });

      it("with G = 4, three days are tier 2, not the thirds' tier 3", () => {
        const snapshot = makeSnapshot({
          edition,
          guesses: [2, 3, 4].map((dayNumber) => makeGuess("ana", dayNumber, WHOLE_TEA_HIT)),
          participations: [makeParticipation("ana", 1), ...[2, 3, 4, 5].map((d) => makeParticipation(null, d))],
          users: [makeUser("ana")],
        });

        const awards = toEditionBadgeAwards(snapshot, now);

        expect(awardOf(awards, "ana", "tea-name")).toEqual(award("ana", "tea-name", 3, 2));
        expect(awardOf(awards, "ana", "tea-type")).toEqual(award("ana", "tea-type", 3, 3));
      });
    });

    it("`whole-tea` counts points, not days: G does not change its thresholds", () => {
      // Three days at 350 tea points each: the best is 350, tier 1, whatever G.
      const snapshot = makeSnapshot({
        edition,
        guesses: [2, 3, 4].map((dayNumber) => makeGuess("ana", dayNumber, WHOLE_TEA_HIT)),
        participations: [makeParticipation("ana", 1), ...[2, 3, 4, 5].map((d) => makeParticipation(null, d))],
        users: [makeUser("ana")],
      });

      expect(awardOf(toEditionBadgeAwards(snapshot, now), "ana", "whole-tea")).toEqual(
        award("ana", "whole-tea", 350, 1),
      );
    });
  });

  describe("who gets what", () => {
    // N = 3, names out. Day 1 belongs to ana (USER), day 2 to deinos (enrolled manager), day 3 to a guest.
    const edition = makeEdition(3);
    const now = at(3, "20:00");
    const participations = [makeParticipation("ana", 1), makeParticipation("deinos", 2), makeParticipation(null, 3)];
    const users = [
      makeUser("ana"),
      makeUser("deinos", Role.EXECUTEAVE),
      makeUser("gerente", Role.ADMIN),
      makeUser("intruso"),
    ];

    it("gives nothing to an unenrolled USER, even with hits", () => {
      const guesses = [1, 2, 3].map((dayNumber) =>
        makeGuess("intruso", dayNumber, {
          ...WHOLE_TEA_HIT,
          ...PERSON_HIT,
          teaTypeAnsweredAt: at(dayNumber, "08:00"),
        }),
      );

      const awards = toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), now);

      expect(keysOf(awards, "intruso")).toEqual([]);
    });

    it("gives an unenrolled manager the guessing badges, never `participant`, `unguessed-tea`, `daily-leader` or `story`", () => {
      const guesses = [1, 2, 3].map((dayNumber) =>
        makeGuess("gerente", dayNumber, {
          ...WHOLE_TEA_HIT,
          ...PERSON_HIT,
          teaNameAnsweredAt: at(dayNumber, "19:50"),
          teaTypeAnsweredAt: at(dayNumber, "08:00"),
        }),
      );

      const awards = toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), now);

      expect(keysOf(awards, "gerente")).toEqual([
        "guess-days",
        "tea-type",
        "tea-name",
        "ingredients",
        "early-guess",
        "late-guess",
        "whole-tea",
        "author",
      ]);
    });

    it("gives an enrolled manager `participant` and `unguessed-tea`, never `daily-leader` even when ahead of all", () => {
      const guesses = [
        makeGuess("deinos", 1, { ...WHOLE_TEA_HIT, teaTypeAnsweredAt: at(1, "08:00") }),
        makeGuess("ana", 2, { teaTypeAnsweredAt: at(2, "19:00") }),
        makeGuess("deinos", 3, { ...WHOLE_TEA_HIT, teaTypeAnsweredAt: at(3, "08:00") }),
        makeGuess("ana", 3, { ...TYPE_HIT, teaTypeAnsweredAt: at(3, "18:00") }),
      ];

      const awards = toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), now);

      expect(keysOf(awards, "deinos")).toEqual([
        "participant",
        "guess-days",
        "tea-type",
        "tea-name",
        "ingredients",
        "early-guess",
        "whole-tea",
        "unguessed-tea",
      ]);
      expect(awardOf(awards, "deinos", "unguessed-tea")).toEqual(award("deinos", "unguessed-tea", 1, 1));
      // Days 2 and 3 go to ana, the only enrolled non-manager who guessed them (day 2 with 0 points); deinos, ahead
      // on day 3, takes nothing from her. Day 1 only has deinos's guess and goes to nobody. G = 2: thresholds 1, 2, 3.
      expect(awardOf(awards, "ana", "daily-leader")).toEqual(award("ana", "daily-leader", 2, 2));
    });
  });

  describe("daily-leader", () => {
    // N = 4: ana, beto and carla are enrolled with days 2, 3 and 4; day 1 belongs to a guest. lola is enrolled
    // without a day. Only day 1 is judged unless a test says otherwise.
    const edition = makeEdition(4);
    const participations = [
      makeParticipation(null, 1),
      makeParticipation("ana", 2),
      makeParticipation("beto", 3),
      makeParticipation("carla", 4),
      makeParticipation("lola", null),
      makeParticipation("deinos", null),
    ];
    const now = at(1, "20:00");

    function leadersOf(guesses: Array<BadgeGuess>, users: Array<BadgeUser>, when = now): Array<string> {
      return toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), when)
        .filter((item) => item.badgeKey === "daily-leader")
        .map((item) => item.userId);
    }

    const ana = makeUser("ana");
    const beto = makeUser("beto");

    it("ranks by tea points, without the person points, even once the names are out", () => {
      const guesses = [
        makeGuess("ana", 1, { personPoints: 200, points: 450, teaTypeAnsweredAt: at(1, "09:00"), teaTypePoints: 100 }),
        makeGuess("beto", 1, { points: 300, teaTypeAnsweredAt: at(1, "10:00"), teaTypePoints: 100 }),
      ];

      expect(leadersOf(guesses, [ana, beto])).toEqual(["beto"]);
      expect(leadersOf(guesses, [ana, beto], at(4, "20:00"))).toEqual(["beto"]);
    });

    it("counts the time points as tea points", () => {
      const guesses = [
        makeGuess("ana", 1, { points: 190, teaTypeAnsweredAt: at(1, "15:00"), teaTypePoints: 100 }),
        makeGuess("beto", 1, { points: 200, teaTypeAnsweredAt: at(1, "08:00"), teaTypePoints: 100 }),
      ];

      expect(leadersOf(guesses, [ana, beto])).toEqual(["beto"]);
    });

    it("breaks a tie on points with the earlier close of the tea: the latest of its three answer times", () => {
      const guesses = [
        makeGuess("ana", 1, {
          points: 200,
          teaNameAnsweredAt: at(1, "08:00"),
          teaTypeAnsweredAt: at(1, "15:00"),
          teaTypePoints: 100,
        }),
        makeGuess("beto", 1, {
          ingredientsAnsweredAt: at(1, "10:00"),
          points: 200,
          teaNameAnsweredAt: at(1, "10:00"),
          teaTypeAnsweredAt: at(1, "10:00"),
          teaTypePoints: 100,
        }),
      ];

      expect(leadersOf(guesses, [ana, beto])).toEqual(["beto"]);
    });

    it("gives the day to the first even with 0 tea points", () => {
      const guesses = [
        makeGuess("ana", 1, { points: 0, teaTypeAnsweredAt: at(1, "19:30") }),
        makeGuess("beto", 1, { points: 0, teaTypeAnsweredAt: at(1, "19:00") }),
      ];

      expect(leadersOf(guesses, [ana, beto])).toEqual(["beto"]);
    });

    describe("who is in the ranking at the tea reveal", () => {
      // Day 1's tea is out and day 2's is not: rows made after day 1's reveal exist by then.
      const afterReveal = at(2, "19:00");

      it("lets in a guess that only names the person, made before 20:00, and it leads when alone", () => {
        const guesses = [makeGuess("ana", 1, { createdAt: at(1, "19:59"), personPoints: 200, points: 200 })];

        const awards = toEditionBadgeAwards(
          makeSnapshot({ edition, guesses, participations, users: [ana] }),
          afterReveal,
        );

        expect(awardOf(awards, "ana", "daily-leader")).toEqual(award("ana", "daily-leader", 1, 1));
      });

      it.each([
        { createdAt: at(1, "20:00"), when: "at 20:00" },
        { createdAt: at(1, "21:30"), when: "after 20:00" },
        { createdAt: at(2, "10:00"), when: "the next day, before that day's own reveal" },
      ])("leaves out a first guess made $when: alone, the day has no leader", ({ createdAt }) => {
        const guesses = [makeGuess("ana", 1, { createdAt, personPoints: 200, points: 200 })];

        const awards = toEditionBadgeAwards(
          makeSnapshot({ edition, guesses, participations, users: [ana] }),
          afterReveal,
        );

        expect(awardOf(awards, "ana", "daily-leader")).toBeUndefined();
        expect(awardOf(awards, "ana", "guess-days")).toEqual(award("ana", "guess-days", 1, 1));
      });

      it("leaves out a first guess made after 20:00 and gives the day to whoever was in", () => {
        // In, ana would lead beto on the username.
        const guesses = [
          makeGuess("ana", 1, { createdAt: at(1, "21:00"), personPoints: 200, points: 200 }),
          makeGuess("beto", 1, { createdAt: at(1, "10:00"), personPoints: 200, points: 200 }),
        ];

        expect(leadersOf(guesses, [ana, beto], afterReveal)).toEqual(["beto"]);
      });

      it("lets in a user whose first row came before 20:00 though the latest, changing the person, came after", () => {
        const tea = { teaTypeAnsweredAt: at(1, "12:00"), teaTypePoints: 100 };
        const guesses = [
          makeGuess("ana", 1, { ...tea, createdAt: at(1, "12:00"), points: 100 }),
          makeGuess("ana", 1, { ...tea, createdAt: at(1, "21:00"), personPoints: 200, points: 300 }),
          makeGuess("beto", 1, { createdAt: at(1, "09:00"), points: 50, teaTypeAnsweredAt: at(1, "09:00") }),
        ];

        expect(leadersOf(guesses, [ana, beto], afterReveal)).toEqual(["ana"]);
      });

      it("ranks such a user with the latest row's data, not the first row's", () => {
        // Synthetic tea data, so that the two rows rank differently against beto.
        const guesses = [
          makeGuess("ana", 1, { createdAt: at(1, "10:00"), points: 0, teaTypeAnsweredAt: at(1, "10:00") }),
          makeGuess("ana", 1, {
            createdAt: at(1, "21:00"),
            personPoints: 200,
            points: 300,
            teaTypeAnsweredAt: at(1, "10:00"),
            teaTypePoints: 100,
          }),
          makeGuess("beto", 1, { createdAt: at(1, "08:00"), points: 50, teaTypeAnsweredAt: at(1, "08:00") }),
        ];

        expect(leadersOf(guesses, [ana, beto], afterReveal)).toEqual(["ana"]);
      });

      it("ranks a user by the latest attempt, not by an earlier better one", () => {
        const guesses = [
          {
            ...makeGuess("ana", 1, { points: 300, teaTypeAnsweredAt: at(1, "08:00"), teaTypePoints: 100 }),
            createdAt: at(1, "08:00"),
          },
          { ...makeGuess("ana", 1, { personPoints: 200, points: 200 }), createdAt: at(1, "12:00") },
          makeGuess("beto", 1, { points: 0, teaTypeAnsweredAt: at(1, "19:00") }),
        ];

        expect(leadersOf(guesses, [ana, beto])).toEqual(["beto"]);
      });

      it("ranks a guess that only names the person after anyone with a tea time at equal tea points, and it still counts for `guess-days`", () => {
        const guesses = [
          makeGuess("ana", 1, { personPoints: 200, points: 200 }),
          makeGuess("beto", 1, { createdAt: at(1, "19:59"), points: 0, teaTypeAnsweredAt: at(1, "19:59") }),
        ];

        const awards = toEditionBadgeAwards(
          makeSnapshot({ edition, guesses, participations, users: [ana, beto] }),
          now,
        );

        expect(awards.filter((item) => item.badgeKey === "daily-leader")).toEqual([
          award("beto", "daily-leader", 1, 1),
        ]);
        expect(awardOf(awards, "ana", "guess-days")).toEqual(award("ana", "guess-days", 1, 1));
      });

      it.each([
        { answered: { teaNameAnsweredAt: at(1, "19:00") }, section: "name" },
        { answered: { teaTypeAnsweredAt: at(1, "19:00") }, section: "type" },
        { answered: { ingredientsAnsweredAt: at(1, "19:00") }, section: "ingredients" },
      ])(
        "ranks a guess with only the $section answered ahead of one without a tea time, both with 0 tea points",
        ({ answered }) => {
          const guesses = [
            makeGuess("ana", 1, { personPoints: 200, points: 200 }),
            makeGuess("beto", 1, { ...answered, points: 0 }),
          ];

          expect(leadersOf(guesses, [ana, beto])).toEqual(["beto"]);
        },
      );

      it("lets a guess that only names the person lead when nobody has tea points or a tea time: the username decides", () => {
        const guesses = [
          makeGuess("beto", 1, { personPoints: 200, points: 200 }),
          makeGuess("ana", 1, { personPoints: 200, points: 200 }),
          makeGuess("carla", 1, { points: 0 }),
        ];

        expect(leadersOf(guesses, [ana, beto, makeUser("carla")])).toEqual(["ana"]);
      });

      it("without any tea time, ranks by tea points first", () => {
        const guesses = [
          makeGuess("ana", 1, { personPoints: 200, points: 200 }),
          makeGuess("beto", 1, { points: 0 }),
          makeGuess("carla", 1, { personPoints: 200, points: 350 }),
        ];

        expect(leadersOf(guesses, [ana, beto, makeUser("carla")])).toEqual(["carla"]);
      });

      it("puts the tea points before the tea time: more tea points without a tea time beat fewer with one", () => {
        // Synthetic: a 2026 row with tea points has a tea time, but the order must not depend on it.
        const guesses = [
          makeGuess("ana", 1, { personPoints: 200, points: 500 }),
          makeGuess("beto", 1, { points: 50, teaTypeAnsweredAt: at(1, "19:00") }),
        ];

        expect(leadersOf(guesses, [ana, beto])).toEqual(["ana"]);
      });

      it("ranks the guesses with a tea time as before: tea points first, then the earlier close", () => {
        const guesses = [
          makeGuess("ana", 1, { ingredientsAnsweredAt: at(1, "19:50"), ingredientsPoints: 125, points: 125 }),
          makeGuess("beto", 1, { points: 125, teaNameAnsweredAt: at(1, "10:00"), teaNamePoints: 125 }),
          makeGuess("carla", 1, { personPoints: 200, points: 200 }),
        ];

        expect(leadersOf(guesses, [ana, beto, makeUser("carla")])).toEqual(["beto"]);
      });

      it("never lets a manager in: a day whose only guesses before 20:00 are managers' has no leader", () => {
        const guesses = [
          makeGuess("gerente", 1, { ...WHOLE_TEA_HIT, createdAt: at(1, "08:00"), teaTypeAnsweredAt: at(1, "08:00") }),
          makeGuess("deinos", 1, { createdAt: at(1, "10:00"), personPoints: 200, points: 200 }),
          makeGuess("ana", 1, { createdAt: at(1, "21:00"), personPoints: 200, points: 200 }),
        ];
        const users = [ana, makeUser("deinos", Role.EXECUTEAVE), makeUser("gerente", Role.ADMIN)];

        expect(leadersOf(guesses, users, afterReveal)).toEqual([]);
      });

      it("does not let a manager ahead of all take the day from a guess that only names the person", () => {
        const guesses = [
          makeGuess("gerente", 1, { ...WHOLE_TEA_HIT, teaTypeAnsweredAt: at(1, "08:00") }),
          makeGuess("ana", 1, { personPoints: 200, points: 200 }),
        ];

        expect(leadersOf(guesses, [ana, makeUser("gerente", Role.ADMIN)])).toEqual(["ana"]);
      });

      it("adds no progress for a day nobody was in, while the other days still count", () => {
        // Judged once day 4 is out: on day 1 everyone guessed after its reveal; beto leads days 2 and 4.
        const guesses = [
          makeGuess("ana", 1, { createdAt: at(1, "20:30"), personPoints: 200, points: 200 }),
          makeGuess("beto", 1, { createdAt: at(2, "09:00"), personPoints: 200, points: 200 }),
          makeGuess("beto", 2, { points: 100, teaTypeAnsweredAt: at(2, "09:00"), teaTypePoints: 100 }),
          makeGuess("beto", 4, { points: 100, teaTypeAnsweredAt: at(4, "09:00"), teaTypePoints: 100 }),
        ];

        const awards = toEditionBadgeAwards(
          makeSnapshot({ edition, guesses, participations, users: [ana, beto] }),
          at(4, "20:00"),
        );

        expect(awards.filter((item) => item.badgeKey === "daily-leader")).toEqual([
          award("beto", "daily-leader", 2, 2),
        ]);
      });
    });

    it("breaks a full tie by username in Spanish order, not by code unit or id", () => {
      const alba = makeUser("user-z", Role.USER, "alba");
      const bruno = makeUser("user-a", Role.USER, "Bruno");
      const tiedParticipations = [
        makeParticipation(null, 1),
        makeParticipation("user-a", 2),
        makeParticipation("user-z", 3),
        makeParticipation(null, 4),
      ];
      const guesses = [
        makeGuess("user-a", 1, { points: 100, teaTypeAnsweredAt: at(1, "09:00"), teaTypePoints: 100 }),
        makeGuess("user-z", 1, { points: 100, teaTypeAnsweredAt: at(1, "09:00"), teaTypePoints: 100 }),
      ];

      const awards = toEditionBadgeAwards(
        makeSnapshot({ edition, guesses, participations: tiedParticipations, users: [bruno, alba] }),
        now,
      );

      expect(awards.filter((item) => item.badgeKey === "daily-leader")).toEqual([
        award("user-z", "daily-leader", 1, 1),
      ]);
    });

    it("breaks a tie on a username equal in Spanish order by the lower userId", () => {
      const upper = makeUser("user-b", Role.USER, "Ana");
      const lower = makeUser("user-a", Role.USER, "ana");
      const tiedParticipations = [
        makeParticipation(null, 1),
        makeParticipation("user-b", 2),
        makeParticipation("user-a", 3),
        makeParticipation(null, 4),
      ];
      const guesses = [
        makeGuess("user-b", 1, { points: 100, teaTypeAnsweredAt: at(1, "09:00"), teaTypePoints: 100 }),
        makeGuess("user-a", 1, { points: 100, teaTypeAnsweredAt: at(1, "09:00"), teaTypePoints: 100 }),
      ];

      const awards = toEditionBadgeAwards(
        makeSnapshot({ edition, guesses, participations: tiedParticipations, users: [upper, lower] }),
        now,
      );

      expect(awards.filter((item) => item.badgeKey === "daily-leader")).toEqual([
        award("user-a", "daily-leader", 1, 1),
      ]);
    });

    it("never goes to a manager, enrolled or not, nor lets one take it from the first enrolled non-manager", () => {
      const guesses = [
        makeGuess("gerente", 1, { ...WHOLE_TEA_HIT, teaTypeAnsweredAt: at(1, "08:00") }),
        makeGuess("deinos", 1, { ...WHOLE_TEA_HIT, teaTypeAnsweredAt: at(1, "08:00") }),
        makeGuess("ana", 1, { points: 100, teaTypeAnsweredAt: at(1, "18:00"), teaTypePoints: 100 }),
      ];

      expect(leadersOf(guesses, [ana, makeUser("deinos", Role.EXECUTEAVE), makeUser("gerente", Role.ADMIN)])).toEqual([
        "ana",
      ]);
    });

    it("does not let an unenrolled USER take it from the first enrolled non-manager", () => {
      const guesses = [
        makeGuess("intruso", 1, { ...WHOLE_TEA_HIT, teaTypeAnsweredAt: at(1, "08:00") }),
        makeGuess("ana", 1, { points: 100, teaTypeAnsweredAt: at(1, "18:00"), teaTypePoints: 100 }),
      ];

      expect(leadersOf(guesses, [ana, makeUser("intruso")])).toEqual(["ana"]);
    });

    it("gives a day that only managers guessed to nobody", () => {
      const guesses = [
        makeGuess("gerente", 1, { ...WHOLE_TEA_HIT, teaTypeAnsweredAt: at(1, "08:00") }),
        makeGuess("deinos", 1, TYPE_HIT),
      ];

      expect(leadersOf(guesses, [ana, makeUser("deinos", Role.EXECUTEAVE), makeUser("gerente", Role.ADMIN)])).toEqual(
        [],
      );
    });

    it("judges each day on the latest guesses", () => {
      const guesses = [
        {
          ...makeGuess("ana", 1, { points: 300, teaTypeAnsweredAt: at(1, "08:00"), teaTypePoints: 100 }),
          createdAt: at(1, "08:00"),
        },
        {
          ...makeGuess("ana", 1, { points: 0, teaTypeAnsweredAt: at(1, "12:00"), teaTypePoints: 0 }),
          createdAt: at(1, "12:00"),
        },
        makeGuess("beto", 1, { points: 100, teaTypeAnsweredAt: at(1, "11:00"), teaTypePoints: 100 }),
      ];

      expect(leadersOf(guesses, [ana, beto])).toEqual(["beto"]);
    });

    it("does not count a day before its tea reveal", () => {
      const guesses = [makeGuess("lola", 2, { points: 100, teaTypeAnsweredAt: at(2, "09:00"), teaTypePoints: 100 })];

      expect(leadersOf(guesses, [makeUser("lola")], at(2, "19:59"))).toEqual([]);
      expect(leadersOf(guesses, [makeUser("lola")], at(2, "20:00"))).toEqual(["lola"]);
    });

    describe("tiers 1, 2 and 3 whatever G", () => {
      // N = 8 with a day of her own: G = 7, whose thirds (1, 3, 5) would differ from 1, 2, 3.
      const longEdition = makeEdition(8);
      const longParticipations = [
        makeParticipation("ana", 8),
        ...[1, 2, 3, 4, 5, 6, 7].map((d) => makeParticipation(null, d)),
      ];

      it.each([
        { count: 1, tier: 1 },
        { count: 2, tier: 2 },
        { count: 3, tier: 3 },
        { count: 4, tier: 3 },
      ] as const)("leading $count days is tier $tier", ({ count, tier }) => {
        const days = [1, 2, 3, 4, 5, 6, 7].slice(0, count);
        const snapshot = makeSnapshot({
          edition: longEdition,
          guesses: days.map((dayNumber) =>
            makeGuess("ana", dayNumber, { points: 100, teaTypeAnsweredAt: at(dayNumber, "09:00"), teaTypePoints: 100 }),
          ),
          participations: longParticipations,
          users: [ana],
        });

        expect(awardOf(toEditionBadgeAwards(snapshot, at(8, "20:00")), "ana", "daily-leader")).toEqual(
          award("ana", "daily-leader", count, tier),
        );
      });
    });
  });

  describe("unguessed-tea", () => {
    // N = 3: carla owns day 2; the names come out at 20:00 on 3 December.
    const edition = makeEdition(3);
    const participations = [
      makeParticipation("ana", 1),
      makeParticipation("carla", 2),
      makeParticipation(null, 3),
      makeParticipation("lola", null),
    ];
    const users = [
      makeUser("ana"),
      makeUser("carla"),
      makeUser("gerente", Role.ADMIN),
      makeUser("intruso"),
      makeUser("lola"),
    ];
    const now = at(3, "20:00");

    function unguessedOf(guesses: Array<BadgeGuess>, when = now, userId = "carla"): BadgeAward | undefined {
      return awardOf(
        toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), when),
        userId,
        "unguessed-tea",
      );
    }

    const misses = [
      makeGuess("ana", 2, { ingredientsPoints: 124, teaNamePoints: 124, teaTypePoints: 0 }),
      makeGuess("lola", 2, { personPoints: 199 }),
    ];

    it("is given when the day has guesses and none hits anything, once the names are out", () => {
      expect(unguessedOf(misses)).toEqual(award("carla", "unguessed-tea", 1, 1));
    });

    it("is not given before the names are revealed", () => {
      expect(unguessedOf(misses, at(3, "19:59"))).toBeUndefined();
    });

    it.each([
      { hit: NAME_HIT, section: "name" },
      { hit: TYPE_HIT, section: "type" },
      { hit: INGREDIENTS_HIT, section: "ingredients" },
      { hit: PERSON_HIT, section: "person" },
    ])("is lost to a single $section hit", ({ hit }) => {
      // ana's latest attempt hits; lola's still misses.
      expect(unguessedOf([misses[1], makeGuess("ana", 2, hit)])).toBeUndefined();
    });

    it.each(["gerente", "intruso"])("is lost to a hit by %s, who is not an enrolled user", (userId) => {
      expect(unguessedOf([...misses, makeGuess(userId, 2, TYPE_HIT)])).toBeUndefined();
    });

    it("counts the guesses of anyone: only an unenrolled user's misses are enough", () => {
      expect(unguessedOf([makeGuess("intruso", 2)])).toEqual(award("carla", "unguessed-tea", 1, 1));
    });

    it("looks only at each guesser's latest attempt", () => {
      const guesses = [
        { ...makeGuess("ana", 2, TYPE_HIT), createdAt: at(2, "08:00") },
        { ...makeGuess("ana", 2), createdAt: at(2, "12:00") },
      ];

      expect(unguessedOf(guesses)).toEqual(award("carla", "unguessed-tea", 1, 1));
    });

    it("is not given for a day without guesses", () => {
      expect(unguessedOf([makeGuess("ana", 3)])).toBeUndefined();
    });

    it("is not given when the only guesses are rows without section points", () => {
      expect(unguessedOf([makeLegacyGuess("ana", 2, 0)])).toBeUndefined();
    });

    it("is not given to an enrolled user without a day", () => {
      expect(unguessedOf(misses, now, "lola")).toBeUndefined();
    });

    it("is not given when the user's day is above N", () => {
      const aboveParticipations = [
        makeParticipation("ana", 1),
        makeParticipation(null, 2),
        makeParticipation(null, 3),
        makeParticipation("carla", 4),
      ];
      const snapshot = makeSnapshot({
        days: makeDays(4),
        edition,
        guesses: [makeGuess("ana", 4), makeGuess("lola", 4)],
        participations: aboveParticipations,
        users,
      });

      expect(awardOf(toEditionBadgeAwards(snapshot, at(4, "21:00")), "carla", "unguessed-tea")).toBeUndefined();
    });
  });

  describe("a guess on one's own day", () => {
    // N = 3: ana owns day 2.
    const edition = makeEdition(3);
    const participations = [makeParticipation(null, 1), makeParticipation("ana", 2), makeParticipation(null, 3)];
    const users = [makeUser("ana"), makeUser("beto", Role.ADMIN)];
    const now = at(3, "20:00");

    it("adds nothing to the guessing badges", () => {
      const guesses = [makeGuess("ana", 2, { ...WHOLE_TEA_HIT, ...PERSON_HIT, teaTypeAnsweredAt: at(2, "08:00") })];

      const awards = toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), now);

      expect(awards).toEqual([award("ana", "participant", 1, 1)]);
    });

    it("does not break `unguessed-tea`", () => {
      const guesses = [makeGuess("ana", 2, { ...WHOLE_TEA_HIT, ...PERSON_HIT }), makeGuess("beto", 2)];

      const awards = toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), now);

      expect(awardOf(awards, "ana", "unguessed-tea")).toEqual(award("ana", "unguessed-tea", 1, 1));
    });

    it("is not someone else's guess: alone it does not give `unguessed-tea`", () => {
      const guesses = [makeGuess("ana", 2)];

      const awards = toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), now);

      expect(awardOf(awards, "ana", "unguessed-tea")).toBeUndefined();
    });

    it("does not lead the daily ranking of that day", () => {
      const enrolled = [makeParticipation(null, 1), makeParticipation("ana", 2), makeParticipation("lola", 3)];
      const guesses = [
        makeGuess("ana", 2, { ...WHOLE_TEA_HIT, teaTypeAnsweredAt: at(2, "08:00") }),
        makeGuess("lola", 2, { points: 100, teaTypeAnsweredAt: at(2, "18:00"), teaTypePoints: 100 }),
      ];

      const awards = toEditionBadgeAwards(
        makeSnapshot({ edition, guesses, participations: enrolled, users: [makeUser("ana"), makeUser("lola")] }),
        now,
      );

      expect(awardOf(awards, "ana", "daily-leader")).toBeUndefined();
      expect(awardOf(awards, "lola", "daily-leader")).toEqual(award("lola", "daily-leader", 1, 1));
    });
  });

  describe("whole-tea by points", () => {
    // N = 3, every day counted; an unenrolled manager, so G does not matter.
    const edition = makeEdition(3);
    const participations = [makeParticipation(null, 1), makeParticipation(null, 2), makeParticipation(null, 3)];
    const users = [makeUser("gerente", Role.ADMIN)];
    const now = at(3, "20:00");

    function wholeTeaOf(guesses: Array<BadgeGuess>, when = now): BadgeAward | undefined {
      return awardOf(
        toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), when),
        "gerente",
        "whole-tea",
      );
    }

    it("takes the best day's tea points, neither their sum nor the number of days", () => {
      const guesses = [
        makeGuess("gerente", 1, { points: 300 }),
        makeGuess("gerente", 2, { points: 650 }),
        makeGuess("gerente", 3, { points: 120 }),
      ];

      expect(wholeTeaOf(guesses)).toEqual(award("gerente", "whole-tea", 650, 2));
    });

    it("needs no hit: any tea point counts", () => {
      expect(wholeTeaOf([makeGuess("gerente", 2, { points: 40, teaNamePoints: 40 })])).toEqual(
        award("gerente", "whole-tea", 40, 1),
      );
    });

    it.each([
      { points: 1, tier: 1 },
      { points: 400, tier: 1 },
      { points: 401, tier: 2 },
      { points: 799, tier: 2 },
      { points: 800, tier: 3 },
    ] as const)("with $points tea points it is at tier $tier", ({ points, tier }) => {
      expect(wholeTeaOf([makeGuess("gerente", 2, { points })])).toEqual(award("gerente", "whole-tea", points, tier));
    });

    it("leaves out the person points", () => {
      expect(wholeTeaOf([makeGuess("gerente", 2, { personPoints: 200, points: 600 })])).toEqual(
        award("gerente", "whole-tea", 400, 1),
      );
      expect(wholeTeaOf([makeGuess("gerente", 2, { personPoints: 200, points: 601 })])).toEqual(
        award("gerente", "whole-tea", 401, 2),
      );
      expect(wholeTeaOf([makeGuess("gerente", 2, { personPoints: 200, points: 1000 })])).toEqual(
        award("gerente", "whole-tea", 800, 3),
      );
    });

    it("takes a null person section as 0 points", () => {
      expect(wholeTeaOf([makeGuess("gerente", 2, { personPoints: null, points: 500 })])).toEqual(
        award("gerente", "whole-tea", 500, 2),
      );
    });

    it("compares the days without their person points", () => {
      // Day 1 has the higher total, day 2 the higher tea points.
      const guesses = [
        makeGuess("gerente", 1, { personPoints: 200, points: 700 }),
        makeGuess("gerente", 2, { personPoints: 0, points: 550 }),
      ];

      expect(wholeTeaOf(guesses)).toEqual(award("gerente", "whole-tea", 550, 2));
    });

    it("is not given with 0 tea points, even with the person right", () => {
      const guesses = [makeGuess("gerente", 1, PERSON_HIT), makeGuess("gerente", 2)];

      expect(wholeTeaOf(guesses)).toBeUndefined();
    });

    it("ignores 2025 rows, whatever their points", () => {
      expect(wholeTeaOf([makeLegacyGuess("gerente", 1, 900)])).toBeUndefined();
      expect(wholeTeaOf([makeLegacyGuess("gerente", 1, 900), makeGuess("gerente", 2, { points: 100 })])).toEqual(
        award("gerente", "whole-tea", 100, 1),
      );
    });

    it("ignores a day whose tea is not revealed yet", () => {
      const guesses = [makeGuess("gerente", 2, { points: 200 }), makeGuess("gerente", 3, { points: 790 })];

      expect(wholeTeaOf(guesses, at(3, "19:59"))).toEqual(award("gerente", "whole-tea", 200, 1));
      expect(wholeTeaOf(guesses, at(3, "20:00"))).toEqual(award("gerente", "whole-tea", 790, 2));
    });

    it("ignores a Day row above N", () => {
      const snapshot = makeSnapshot({
        days: makeDays(4),
        edition,
        guesses: [makeGuess("gerente", 2, { points: 200 }), makeGuess("gerente", 4, { points: 900 })],
        participations,
        users,
      });

      expect(awardOf(toEditionBadgeAwards(snapshot, at(4, "21:00")), "gerente", "whole-tea")).toEqual(
        award("gerente", "whole-tea", 200, 1),
      );
    });

    it("reads only the latest attempt of each day", () => {
      const guesses = [
        { ...makeGuess("gerente", 2, { points: 900 }), createdAt: at(2, "08:00") },
        { ...makeGuess("gerente", 2, { points: 100 }), createdAt: at(2, "12:00") },
      ];

      expect(wholeTeaOf(guesses)).toEqual(award("gerente", "whole-tea", 100, 1));
    });

    it("ignores a guess on one's own day", () => {
      const snapshot = makeSnapshot({
        edition,
        guesses: [makeGuess("ana", 1, { points: 300 }), makeGuess("ana", 2, { points: 900 })],
        participations: [makeParticipation(null, 1), makeParticipation("ana", 2), makeParticipation(null, 3)],
        users: [makeUser("ana")],
      });

      expect(awardOf(toEditionBadgeAwards(snapshot, now), "ana", "whole-tea")).toEqual(
        award("ana", "whole-tea", 300, 1),
      );
    });

    it("is not given to an unenrolled USER", () => {
      const snapshot = makeSnapshot({
        edition,
        guesses: [makeGuess("intruso", 2, { points: 900 })],
        participations,
        users: [makeUser("intruso")],
      });

      expect(awardOf(toEditionBadgeAwards(snapshot, now), "intruso", "whole-tea")).toBeUndefined();
    });
  });

  describe("late-guess", () => {
    // N = 3, every day counted; an unenrolled manager can guess the three days: the thirds are 1, 2, 3.
    const edition = makeEdition(3);
    const participations = [makeParticipation(null, 1), makeParticipation(null, 2), makeParticipation(null, 3)];
    const users = [makeUser("gerente", Role.ADMIN)];
    const now = at(3, "20:00");

    function lateOf(guesses: Array<BadgeGuess>, when = now): BadgeAward | undefined {
      return awardOf(
        toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), when),
        "gerente",
        "late-guess",
      );
    }

    it("counts a type hit answered at 19:45 Madrid (18:45Z)", () => {
      expect(
        lateOf([makeGuess("gerente", 2, { ...TYPE_HIT, teaTypeAnsweredAt: new Date("2026-12-02T18:45:00Z") })]),
      ).toEqual(award("gerente", "late-guess", 1, 1));
    });

    it("does not count a type hit answered at 19:44 Madrid (18:44Z)", () => {
      expect(
        lateOf([makeGuess("gerente", 2, { ...TYPE_HIT, teaTypeAnsweredAt: new Date("2026-12-02T18:44:00Z") })]),
      ).toBeUndefined();
    });

    it("does not count a type hit answered at 19:44:59 Madrid", () => {
      expect(
        lateOf([makeGuess("gerente", 2, { ...TYPE_HIT, teaTypeAnsweredAt: new Date("2026-12-02T18:44:59Z") })]),
      ).toBeUndefined();
    });

    it("counts a hit answered at 19:59 Madrid", () => {
      expect(lateOf([makeGuess("gerente", 2, { ...TYPE_HIT, teaTypeAnsweredAt: at(2, "19:59") })])).toEqual(
        award("gerente", "late-guess", 1, 1),
      );
    });

    it.each([
      { hit: { ...NAME_HIT, teaNameAnsweredAt: new Date("2026-12-02T18:50:00Z") }, section: "name" },
      { hit: { ...TYPE_HIT, teaTypeAnsweredAt: new Date("2026-12-02T18:50:00Z") }, section: "type" },
      {
        hit: { ...INGREDIENTS_HIT, ingredientsAnsweredAt: new Date("2026-12-02T18:50:00Z") },
        section: "ingredients",
      },
    ])("counts a late $section hit", ({ hit }) => {
      expect(lateOf([makeGuess("gerente", 2, hit)])).toEqual(award("gerente", "late-guess", 1, 1));
    });

    it.each([
      { miss: { teaNameAnsweredAt: at(2, "19:50"), teaNamePoints: 124 }, section: "name" },
      { miss: { teaTypeAnsweredAt: at(2, "19:50"), teaTypePoints: 99 }, section: "type" },
      { miss: { ingredientsAnsweredAt: at(2, "19:50"), ingredientsPoints: 124 }, section: "ingredients" },
    ])("does not count a late $section answer below the hit threshold", ({ miss }) => {
      expect(lateOf([makeGuess("gerente", 2, miss)])).toBeUndefined();
    });

    it("never counts the person, even right and with every tea section answered late", () => {
      expect(
        lateOf([
          makeGuess("gerente", 2, {
            ...PERSON_HIT,
            ingredientsAnsweredAt: at(2, "19:50"),
            teaNameAnsweredAt: at(2, "19:50"),
            teaTypeAnsweredAt: at(2, "19:50"),
          }),
        ]),
      ).toBeUndefined();
    });

    it("does not count a hit section without an answer time", () => {
      expect(lateOf([makeGuess("gerente", 2, { ...WHOLE_TEA_HIT })])).toBeUndefined();
    });

    it("reads each section's own answer time", () => {
      // The name is right but answered early; the type was answered late but missed.
      expect(
        lateOf([
          makeGuess("gerente", 2, {
            ...NAME_HIT,
            teaNameAnsweredAt: at(2, "15:00"),
            teaTypeAnsweredAt: at(2, "19:50"),
            teaTypePoints: 0,
          }),
        ]),
      ).toBeUndefined();
    });

    it("lets one guess count for both early-guess and late-guess", () => {
      const guesses = [
        makeGuess("gerente", 2, {
          ...NAME_HIT,
          ...TYPE_HIT,
          teaNameAnsweredAt: at(2, "09:00"),
          teaTypeAnsweredAt: at(2, "19:50"),
        }),
      ];

      const awards = toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), now);

      expect(awardOf(awards, "gerente", "early-guess")).toEqual(award("gerente", "early-guess", 1, 1));
      expect(awardOf(awards, "gerente", "late-guess")).toEqual(award("gerente", "late-guess", 1, 1));
    });

    it("counts one per day with a late hit, with the thirds", () => {
      expect(
        lateOf([
          makeGuess("gerente", 1, { ...TYPE_HIT, teaTypeAnsweredAt: at(1, "19:46") }),
          makeGuess("gerente", 2, {
            ...NAME_HIT,
            ...TYPE_HIT,
            teaNameAnsweredAt: at(2, "19:50"),
            teaTypeAnsweredAt: at(2, "19:55"),
          }),
          makeGuess("gerente", 3, { ...TYPE_HIT, teaTypeAnsweredAt: at(3, "17:00") }),
        ]),
      ).toEqual(award("gerente", "late-guess", 2, 2));
    });

    it("looks only at the latest attempt of each day", () => {
      const guesses = [
        { ...makeGuess("gerente", 2, { ...TYPE_HIT, teaTypeAnsweredAt: at(2, "19:50") }), createdAt: at(2, "19:50") },
        {
          ...makeGuess("gerente", 2, { teaTypeAnsweredAt: at(2, "19:55"), teaTypePoints: 0 }),
          createdAt: at(2, "19:55"),
        },
      ];

      expect(lateOf(guesses)).toBeUndefined();
    });

    it("ignores a row without section points", () => {
      expect(
        lateOf([makeGuess("gerente", 2, { ...TYPE_HIT, teaNamePoints: null, teaTypeAnsweredAt: at(2, "19:50") })]),
      ).toBeUndefined();
    });

    it("does not count a day before its tea reveal", () => {
      const guesses = [makeGuess("gerente", 3, { ...TYPE_HIT, teaTypeAnsweredAt: at(3, "19:50") })];

      expect(lateOf(guesses, at(3, "19:59"))).toBeUndefined();
      expect(lateOf(guesses, at(3, "20:00"))).toEqual(award("gerente", "late-guess", 1, 1));
    });

    it("ignores a guess on one's own day", () => {
      const snapshot = makeSnapshot({
        edition,
        guesses: [makeGuess("ana", 2, { ...TYPE_HIT, teaTypeAnsweredAt: at(2, "19:50") })],
        participations: [makeParticipation(null, 1), makeParticipation("ana", 2), makeParticipation(null, 3)],
        users: [makeUser("ana")],
      });

      expect(awardOf(toEditionBadgeAwards(snapshot, now), "ana", "late-guess")).toBeUndefined();
    });

    it("is not given to an unenrolled USER", () => {
      const snapshot = makeSnapshot({
        edition,
        guesses: [makeGuess("intruso", 2, { ...TYPE_HIT, teaTypeAnsweredAt: at(2, "19:50") })],
        participations,
        users: [makeUser("intruso")],
      });

      expect(awardOf(toEditionBadgeAwards(snapshot, now), "intruso", "late-guess")).toBeUndefined();
    });

    it("uses the thirds of G per user: an enrolled user with a day (G = 4) reaches tier 3 with 3 days", () => {
      const snapshot = makeSnapshot({
        edition: makeEdition(5),
        guesses: [2, 3, 4].map((dayNumber) =>
          makeGuess("ana", dayNumber, { ...TYPE_HIT, teaTypeAnsweredAt: at(dayNumber, "19:50") }),
        ),
        participations: [makeParticipation("ana", 1), ...[2, 3, 4, 5].map((d) => makeParticipation(null, d))],
        users: [makeUser("ana")],
      });

      expect(awardOf(toEditionBadgeAwards(snapshot, at(5, "20:00")), "ana", "late-guess")).toEqual(
        award("ana", "late-guess", 3, 3),
      );
    });
  });

  describe("story", () => {
    // N = 3, the names come out at 20:00 on 3 December. ana owns day 1, the guest day 2 and deinos (an enrolled
    // manager) day 3; lola is enrolled without a day.
    const edition = makeEdition(3);
    const now = at(3, "20:00");
    const users = [
      makeUser("ana"),
      makeUser("deinos", Role.EXECUTEAVE),
      makeUser("gerente", Role.ADMIN),
      makeUser("lola"),
    ];

    function storiesOf(participations: Array<BadgeParticipation>, when = now, days = makeDays(3)): Array<BadgeAward> {
      return toEditionBadgeAwards(makeSnapshot({ days, edition, participations, users }), when).filter(
        (item) => item.badgeKey === "story",
      );
    }

    it.each([
      { level: 1, story: makeStory(["Érase una vez", null, null]) },
      { level: 2, story: makeStory(["Érase una vez", null, null], 1) },
      { level: 3, story: FULL_STORY },
    ] as const)("gives an enrolled user the level $level of their story", ({ level, story }) => {
      const participations = [
        makeParticipation("ana", 1, story),
        makeParticipation(null, 2),
        makeParticipation(null, 3),
      ];

      expect(storiesOf(participations)).toEqual([award("ana", "story", level, level)]);
    });

    it("needs no guess from anyone", () => {
      const participations = [makeParticipation("ana", 1, FULL_STORY), makeParticipation(null, 2)];

      expect(
        awardOf(toEditionBadgeAwards(makeSnapshot({ edition, participations, users }), now), "ana", "story"),
      ).toEqual(award("ana", "story", 3, 3));
    });

    it("waits for the names, even though the day's tea came out before", () => {
      const participations = [
        makeParticipation("ana", 1, FULL_STORY),
        makeParticipation(null, 2),
        makeParticipation(null, 3),
      ];

      expect(storiesOf(participations, at(2, "21:00"))).toEqual([]);
      expect(storiesOf(participations, at(3, "19:59"))).toEqual([]);
      expect(storiesOf(participations, at(3, "20:00"))).toEqual([award("ana", "story", 3, 3)]);
    });

    it("is not given for a story without text, or without a story or a tea", () => {
      const participations = [
        makeParticipation("ana", 1, makeStory(["  ", "", null], 3, "https://www.youtube.com/watch?v=abc")),
        makeParticipation(null, 2),
        makeParticipation("deinos", 3, null),
      ];

      expect(storiesOf(participations)).toEqual([]);
    });

    it("is never given to a guest", () => {
      const participations = [makeParticipation(null, 1, FULL_STORY), makeParticipation(null, 2, FULL_STORY)];

      expect(storiesOf(participations)).toEqual([]);
    });

    it("is given to an enrolled manager like anyone", () => {
      const participations = [
        makeParticipation("ana", 1, makeStory(["Érase una vez", null, null])),
        makeParticipation(null, 2),
        makeParticipation("deinos", 3, FULL_STORY),
      ];

      expect(storiesOf(participations)).toEqual([award("ana", "story", 1, 1), award("deinos", "story", 3, 3)]);
    });

    it("is not given to an enrolled user without a day", () => {
      const participations = [
        makeParticipation(null, 1),
        makeParticipation(null, 2),
        makeParticipation(null, 3),
        makeParticipation("lola", null, FULL_STORY),
      ];

      expect(storiesOf(participations)).toEqual([]);
    });

    it("is not given when the user's day is above N", () => {
      const participations = [
        makeParticipation(null, 1),
        makeParticipation(null, 2),
        makeParticipation(null, 3),
        makeParticipation("lola", 4, FULL_STORY),
      ];

      expect(storiesOf(participations, at(4, "21:00"), makeDays(4))).toEqual([]);
    });

    it("is not given to an account that is not among the snapshot's users", () => {
      const participations = [
        makeParticipation("ghost", 1, FULL_STORY),
        makeParticipation(null, 2),
        makeParticipation(null, 3),
      ];

      expect(storiesOf(participations)).toEqual([]);
    });
  });

  describe("output", () => {
    it("is sorted by userId, then catalogue order, with no tier-0 element", () => {
      // N = 3, names out. user-a (Alba) owns day 3, has told a full story and hits everything early on day 1; user-b
      // (Bruno) owns day 2 and hits only the type, in the last minutes. Day 1 belongs to a guest. G = 2 for both:
      // thresholds 1, 2, 3.
      const snapshot = makeSnapshot({
        edition: makeEdition(3),
        guesses: [
          makeGuess("user-b", 1, { points: 100, teaTypeAnsweredAt: at(1, "19:50"), teaTypePoints: 100 }),
          makeGuess("user-a", 1, {
            ...WHOLE_TEA_HIT,
            ...PERSON_HIT,
            ingredientsAnsweredAt: at(1, "09:00"),
            points: 550,
            teaNameAnsweredAt: at(1, "09:00"),
            teaTypeAnsweredAt: at(1, "09:00"),
          }),
        ],
        participations: [
          makeParticipation(null, 1),
          makeParticipation("user-b", 2),
          makeParticipation("user-a", 3, FULL_STORY),
        ],
        users: [makeUser("user-b", Role.USER, "Bruno"), makeUser("user-a", Role.USER, "Alba")],
      });

      expect(toEditionBadgeAwards(snapshot, at(3, "20:00"))).toEqual([
        award("user-a", "participant", 1, 1),
        award("user-a", "story", 3, 3),
        award("user-a", "guess-days", 1, 1),
        award("user-a", "tea-type", 1, 1),
        award("user-a", "tea-name", 1, 1),
        award("user-a", "ingredients", 1, 1),
        award("user-a", "early-guess", 1, 1),
        award("user-a", "whole-tea", 350, 1),
        award("user-a", "author", 1, 1),
        award("user-a", "daily-leader", 1, 1),
        award("user-b", "participant", 1, 1),
        award("user-b", "guess-days", 1, 1),
        award("user-b", "tea-type", 1, 1),
        award("user-b", "late-guess", 1, 1),
        award("user-b", "whole-tea", 100, 1),
      ]);
    });
  });
});

describe("toStoryLevel", () => {
  const VIDEO = "https://www.youtube.com/watch?v=abc";

  it("is 0 without a story", () => {
    expect(toStoryLevel(null)).toBe(0);
  });

  it.each([
    { name: "no parts, images or video", story: makeStory([null, null, null]) },
    { name: "empty parts", story: makeStory(["", "", ""]) },
    { name: "whitespace-only parts", story: makeStory(["  ", "\n\t", " "]) },
    { name: "whitespace-only parts, with images and video", story: makeStory([" ", "\n", "\t"], 2, VIDEO) },
    { name: "only a video", story: makeStory([null, null, null], 0, VIDEO) },
    { name: "only an image", story: makeStory([null, null, null], 1) },
    { name: "images and a video, no text", story: makeStory([null, "", null], 4, VIDEO) },
  ])("is 0 with $name", ({ story }) => {
    expect(toStoryLevel(story)).toBe(0);
  });

  it.each([
    { name: "the first part", story: makeStory(["Érase una vez", null, null]) },
    { name: "the second part", story: makeStory([null, "Érase una vez", null]) },
    { name: "the third part", story: makeStory(["", "  ", "Érase una vez"]) },
    { name: "a part with whitespace around it", story: makeStory(["  Érase una vez \n", null, null]) },
    { name: "the three parts, no images and no video", story: makeStory(["Uno", "Dos", "Tres"]) },
    { name: "some text and an empty video", story: makeStory(["Uno", null, null], 0, "") },
  ])("is 1 with $name", ({ story }) => {
    expect(toStoryLevel(story)).toBe(1);
  });

  it.each([
    { name: "a part and an image", story: makeStory(["Uno", null, null], 1) },
    { name: "a part and a video", story: makeStory([null, "Dos", null], 0, VIDEO) },
    { name: "a part, images and a video", story: makeStory([null, null, "Tres"], 3, VIDEO) },
    { name: "two parts, images and a video", story: makeStory(["Uno", "Dos", null], 2, VIDEO) },
    {
      name: "two parts and a whitespace-only one, an image and a video",
      story: makeStory(["Uno", "Dos", "  "], 1, VIDEO),
    },
    { name: "the three parts and an image, no video", story: makeStory(["Uno", "Dos", "Tres"], 1) },
    { name: "the three parts and an image, an empty video", story: makeStory(["Uno", "Dos", "Tres"], 1, "") },
    {
      name: "the three parts and an image, a whitespace-only video",
      story: makeStory(["Uno", "Dos", "Tres"], 1, "   "),
    },
    { name: "the three parts and a video, no image", story: makeStory(["Uno", "Dos", "Tres"], 0, VIDEO) },
  ])("is 2 with $name", ({ story }) => {
    expect(toStoryLevel(story)).toBe(2);
  });

  it.each([
    { name: "the three parts, an image and a video", story: makeStory(["Uno", "Dos", "Tres"], 1, VIDEO) },
    { name: "the three parts, several images and a video", story: makeStory(["Uno", "Dos", "Tres"], 5, VIDEO) },
    {
      name: "parts and video with whitespace around them",
      story: makeStory([" Uno ", "Dos\n", "\tTres"], 1, ` ${VIDEO} `),
    },
  ])("is 3 with $name", ({ story }) => {
    expect(toStoryLevel(story)).toBe(3);
  });
});

describe("tier dates", () => {
  /** The tea reveal of a day: 20:00 Madrid on its date. */
  function reveal(dayNumber: number): Date {
    return at(dayNumber, "20:00");
  }

  function datesOf(awards: ReadonlyArray<BadgeAward>, userId: string, badgeKey: BadgeKey): Array<Date> | undefined {
    const found = awardOf(awards, userId, badgeKey);
    return found ? [...found.tierReachedAt] : undefined;
  }

  describe("a days badge", () => {
    // N = 8, every day held by a guest; an unenrolled manager guesses, so G does not matter for `tea-name`.
    const edition = makeEdition(8);
    const participations = [1, 2, 3, 4, 5, 6, 7, 8].map((dayNumber) => makeParticipation(null, dayNumber));
    const users = [makeUser("gerente", Role.ADMIN)];
    const guesses = [1, 2, 4].map((dayNumber) => makeGuess("gerente", dayNumber, NAME_HIT));

    function teaNameDates(now: Date, input: Array<BadgeGuess> = guesses): Array<Date> | undefined {
      return datesOf(
        toEditionBadgeAwards(makeSnapshot({ edition, guesses: input, participations, users }), now),
        "gerente",
        "tea-name",
      );
    }

    it("dates each tier at the tea reveal of the day that crossed its threshold", () => {
      // tea-name: 1, 3 and 7 days. The first hit is day 1, the third day 4.
      const awards = toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), at(6, "21:00"));

      expect(awardOf(awards, "gerente", "tea-name")).toMatchObject({ progress: 3, tier: 2 });
      expect(datesOf(awards, "gerente", "tea-name")).toEqual([reveal(1), reveal(4)]);
    });

    it("gives the same dates whatever time it runs at, while the data and the revealed days do not change", () => {
      const expected = [reveal(1), reveal(4)];

      for (const now of [at(4, "20:00"), at(5, "09:00"), at(6, "21:00"), at(8, "23:30")]) {
        expect(teaNameDates(now)).toEqual(expected);
      }
    });

    it("dates a thirds badge the same way: guess-days with thresholds 1, 2 and 4 out of five days", () => {
      // N = 5 and G = 5 for the unenrolled manager: thresholds 1, 2, 4.
      const fiveDays = makeEdition(5);
      const awards = toEditionBadgeAwards(
        makeSnapshot({
          edition: fiveDays,
          guesses: [1, 2, 3, 4, 5].map((dayNumber) => makeGuess("gerente", dayNumber, PERSON_HIT)),
          participations: [1, 2, 3, 4, 5].map((dayNumber) => makeParticipation(null, dayNumber)),
          users,
        }),
        at(5, "21:00"),
      );

      expect(awardOf(awards, "gerente", "guess-days")).toMatchObject({ tier: 3 });
      expect(datesOf(awards, "gerente", "guess-days")).toEqual([reveal(1), reveal(2), reveal(4)]);
    });

    it("leaves out at each reveal the guesses created after it", () => {
      // Day 1's first attempt misses; a later one, made on day 2 before its reveal, hits. Only the later counts now,
      // but at day 1's reveal it did not exist yet.
      const late = [
        { ...makeGuess("gerente", 1), createdAt: at(1, "10:00") },
        { ...makeGuess("gerente", 1, NAME_HIT), createdAt: at(2, "09:00") },
      ];

      expect(teaNameDates(at(3, "21:00"), late)).toEqual([reveal(2)]);
    });

    it("counts a guess created exactly at a reveal in that reveal", () => {
      const onTheDot = [{ ...makeGuess("gerente", 1, NAME_HIT), createdAt: reveal(1) }];

      expect(teaNameDates(at(3, "21:00"), onTheDot)).toEqual([reveal(1)]);
    });

    it("dates at now a tier no reveal reached", () => {
      // The hit for day 1 is stored after day 2's reveal: no reveal saw it, but the count at now does.
      const corrected = [{ ...makeGuess("gerente", 1, NAME_HIT), createdAt: at(2, "20:30") }];

      expect(teaNameDates(at(2, "21:00"), corrected)).toEqual([at(2, "21:00")]);
    });

    it("dates at now a tier raised by an author-only attempt after the tea closed, and at the next reveal later on", () => {
      // N = 5, G = 5 for the unenrolled manager: guess-days thresholds 1, 2, 4. Day 1 is guessed in the morning;
      // day 3 only gets an author answer at 21:00, after its tea reveal, and that second day raises guess-days.
      const fiveDays = makeEdition(5);
      const snapshot = makeSnapshot({
        edition: fiveDays,
        guesses: [
          makeGuess("gerente", 1),
          { ...makeGuess("gerente", 3, { personPoints: 200 }), createdAt: at(3, "21:00") },
        ],
        participations: [1, 2, 3, 4, 5].map((dayNumber) => makeParticipation(null, dayNumber)),
        users,
      });

      const that = toEditionBadgeAwards(snapshot, at(3, "22:00"));
      expect(awardOf(that, "gerente", "guess-days")).toMatchObject({ progress: 2, tier: 2 });
      expect(datesOf(that, "gerente", "guess-days")).toEqual([reveal(1), at(3, "22:00")]);

      for (const later of [reveal(4), at(4, "21:00")]) {
        const next = toEditionBadgeAwards(snapshot, later);
        expect(awardOf(next, "gerente", "guess-days")).toMatchObject({ progress: 2, tier: 2 });
        expect(datesOf(next, "gerente", "guess-days")).toEqual([reveal(1), reveal(4)]);
      }

      // The stored fallback date is replaced by the one the next recalculation finds.
      const storedThat = awardOf(that, "gerente", "guess-days")!;
      const writes = toBadgeWrites(
        [
          {
            badgeKey: "guess-days",
            progress: storedThat.progress,
            tier: storedThat.tier,
            tierReachedAt: [storedThat.tierReachedAt[0], storedThat.tierReachedAt[1], null],
            userId: "gerente",
          },
        ],
        toEditionBadgeAwards(snapshot, at(4, "21:00")).filter((entry) => entry.badgeKey === "guess-days"),
      );
      expect(writes).toEqual({
        creates: [],
        updates: [
          {
            badgeKey: "guess-days",
            isTierRaised: false,
            progress: 2,
            tier: 2,
            tierReachedAt: [reveal(1), reveal(4), null],
            userId: "gerente",
          },
        ],
      });
    });
  });

  describe("enrolments made during the edition", () => {
    // N = 12: ana holds day 12 but enrols at noon on day 10; days 1 to 11 belong to guests.
    const edition = makeEdition(12);
    const guests = Array.from({ length: 11 }, (_, index) => makeParticipation(null, index + 1));
    const users = [makeUser("ana")];
    // ana's attempts on days 2 and 3 were stored before she enrolled.
    const guesses = [makeGuess("ana", 2, TYPE_HIT), makeGuess("ana", 3, TYPE_HIT), makeGuess("ana", 11, TYPE_HIT)];

    function awardsWith(createdAt: Date, now = at(12, "21:00")): Array<BadgeAward> {
      return toEditionBadgeAwards(
        makeSnapshot({
          edition,
          guesses,
          participations: [...guests, makeParticipation("ana", 12, null, createdAt)],
          users,
        }),
        now,
      );
    }

    it("dates ParticipanTé at the first tea reveal after the enrolment", () => {
      expect(datesOf(awardsWith(at(10, "12:00")), "ana", "participant")).toEqual([reveal(10)]);
      expect(datesOf(awardsWith(at(10, "20:30")), "ana", "participant")).toEqual([reveal(11)]);
    });

    it("counts an enrolment made exactly at a reveal in that reveal", () => {
      expect(datesOf(awardsWith(reveal(10)), "ana", "participant")).toEqual([reveal(10)]);
    });

    it("never dates any of the enrolment's tiers before the enrolment", () => {
      const enrolledAt = at(10, "12:00");

      for (const entry of awardsWith(enrolledAt).filter((award) => award.userId === "ana")) {
        for (const date of entry.tierReachedAt) {
          expect(date.getTime(), entry.badgeKey).toBeGreaterThanOrEqual(enrolledAt.getTime());
        }
      }
      expect(datesOf(awardsWith(enrolledAt), "ana", "tea-type")?.[0]).toEqual(reveal(10));
    });

    it("gives the same tiers and progress as an enrolment made before the edition", () => {
      const levels = (awards: Array<BadgeAward>) =>
        awards.map(({ badgeKey, progress, tier, userId }) => ({ badgeKey, progress, tier, userId }));

      expect(levels(awardsWith(at(10, "12:00")))).toEqual(levels(awardsWith(ENROLLED_AT)));
    });
  });

  describe("InTéligenTé", () => {
    // N = 5, every day counted; an unenrolled manager.
    const edition = makeEdition(5);
    const participations = [1, 2, 3, 4, 5].map((dayNumber) => makeParticipation(null, dayNumber));
    const users = [makeUser("gerente", Role.ADMIN)];

    function wholeTeaOf(guesses: Array<BadgeGuess>): BadgeAward | undefined {
      return awardOf(
        toEditionBadgeAwards(makeSnapshot({ edition, guesses, participations, users }), at(5, "21:00")),
        "gerente",
        "whole-tea",
      );
    }

    it("dates each tier at the reveal of the first day whose best result reached it", () => {
      const result = wholeTeaOf([
        makeGuess("gerente", 1, { points: 300 }),
        makeGuess("gerente", 2, { points: 500 }),
        makeGuess("gerente", 3, { points: 450 }),
        makeGuess("gerente", 4, { points: 800 }),
      ]);

      expect(result).toMatchObject({ progress: 800, tier: 3 });
      expect(result?.tierReachedAt).toEqual([reveal(1), reveal(2), reveal(4)]);
    });

    it("gives every tier crossed on the same day that day's date", () => {
      const result = wholeTeaOf([makeGuess("gerente", 1, { points: 120 }), makeGuess("gerente", 2, { points: 800 })]);

      expect(result).toMatchObject({ progress: 800, tier: 3 });
      expect(result?.tierReachedAt).toEqual([reveal(1), reveal(2), reveal(2)]);
    });

    it("dates a single day that jumps straight to tier 3 with that day for all three", () => {
      const result = wholeTeaOf([makeGuess("gerente", 3, { points: 800 })]);

      expect(result?.tierReachedAt).toEqual([reveal(3), reveal(3), reveal(3)]);
    });
  });

  describe("badges that wait for the names", () => {
    it("dates every tier of DeTéctive at the names reveal, even for hits on the first days", () => {
      // N = 5: the names come out at 20:00 on 5 December. G = 5: thresholds 1, 2, 4.
      const awards = toEditionBadgeAwards(
        makeSnapshot({
          edition: makeEdition(5),
          guesses: [1, 2, 3, 4, 5].map((dayNumber) => makeGuess("gerente", dayNumber, PERSON_HIT)),
          participations: [1, 2, 3, 4, 5].map((dayNumber) => makeParticipation(null, dayNumber)),
          users: [makeUser("gerente", Role.ADMIN)],
        }),
        at(5, "21:00"),
      );

      expect(awardOf(awards, "gerente", "author")).toMatchObject({ tier: 3 });
      expect(datesOf(awards, "gerente", "author")).toEqual([reveal(5), reveal(5), reveal(5)]);
    });

    it("dates PaqueTé and HistorianTé at the names reveal", () => {
      // N = 3: carla owns day 2, nobody hit anything of it; ana told a full story.
      const awards = toEditionBadgeAwards(
        makeSnapshot({
          edition: makeEdition(3),
          guesses: [makeGuess("ana", 2, { teaNamePoints: 100 })],
          participations: [
            makeParticipation("ana", 1, FULL_STORY),
            makeParticipation("carla", 2),
            makeParticipation(null, 3),
          ],
          users: [makeUser("ana"), makeUser("carla")],
        }),
        at(4, "12:00"),
      );

      expect(datesOf(awards, "carla", "unguessed-tea")).toEqual([reveal(3)]);
      expect(awardOf(awards, "ana", "story")).toMatchObject({ tier: 3 });
      expect(datesOf(awards, "ana", "story")).toEqual([reveal(3), reveal(3), reveal(3)]);
    });
  });

  describe("ParticipanTé", () => {
    const edition = makeEdition(2);
    const participations = [makeParticipation("ana", 1), makeParticipation(null, 2)];
    const users = [makeUser("ana")];

    it("is dated at the tea reveal of day 1 once it has passed", () => {
      for (const now of [reveal(1), at(2, "21:00"), at(5, "10:00")]) {
        const awards = toEditionBadgeAwards(makeSnapshot({ edition, participations, users }), now);
        expect(datesOf(awards, "ana", "participant")).toEqual([reveal(1)]);
      }
    });

    it("is dated at now before any reveal", () => {
      for (const now of [new Date("2026-11-20T12:00:00+01:00"), at(1, "19:59")]) {
        const awards = toEditionBadgeAwards(makeSnapshot({ edition, participations, users }), now);
        expect(datesOf(awards, "ana", "participant")).toEqual([now]);
      }
    });
  });

  it("gives every award exactly one date per tier, in order, none after now", () => {
    const now = at(3, "20:00");
    const snapshot = makeSnapshot({
      edition: makeEdition(3),
      guesses: [
        makeGuess("user-b", 1, { points: 100, teaTypeAnsweredAt: at(1, "19:50"), teaTypePoints: 100 }),
        makeGuess("user-a", 1, {
          ...WHOLE_TEA_HIT,
          ...PERSON_HIT,
          ingredientsAnsweredAt: at(1, "09:00"),
          points: 550,
          teaNameAnsweredAt: at(1, "09:00"),
          teaTypeAnsweredAt: at(1, "09:00"),
        }),
        makeGuess("user-a", 2, { ...TYPE_HIT, teaTypeAnsweredAt: at(2, "09:00") }),
      ],
      participations: [
        makeParticipation(null, 1),
        makeParticipation("user-b", 2),
        makeParticipation("user-a", 3, FULL_STORY),
      ],
      users: [makeUser("user-b"), makeUser("user-a")],
    });

    const awards = toEditionBadgeAwards(snapshot, now);

    expect(awards.length).toBeGreaterThan(0);
    for (const entry of awards) {
      expect(entry.tierReachedAt, `${entry.userId}/${entry.badgeKey}`).toHaveLength(entry.tier);
      for (const [index, date] of entry.tierReachedAt.entries()) {
        expect(date).toBeInstanceOf(Date);
        expect(date.getTime()).toBeLessThanOrEqual(now.getTime());
        if (index > 0) {
          expect(date.getTime()).toBeGreaterThanOrEqual(entry.tierReachedAt[index - 1].getTime());
        }
      }
    }
  });
});

describe("toBadgeWrites", () => {
  const D1 = at(1, "20:00");
  const D2 = at(2, "20:00");
  const D3 = at(3, "20:00");
  const D4 = at(4, "20:00");
  const DEFAULT_DATES = [D1, D2, D3];

  /** An award with real dates: by default the reveals of days 1, 2 and 3 for tiers 1, 2 and 3. */
  function awarded(
    userId: string,
    badgeKey: BadgeKey,
    progress: number,
    tier: 1 | 2 | 3,
    tierReachedAt: ReadonlyArray<Date> = DEFAULT_DATES.slice(0, tier),
  ): BadgeAward {
    return { badgeKey, progress, tier, tierReachedAt, userId };
  }

  /** A stored row; by default its reached tiers carry the same dates as `awarded` and the rest are null. */
  function stored(
    userId: string,
    badgeKey: string,
    progress: number,
    tier: number,
    tierReachedAt: ReadonlyArray<Date | null> = DEFAULT_DATES.map((date, index) => (index < tier ? date : null)),
  ): StoredBadge {
    return { badgeKey, progress, tier, tierReachedAt, userId };
  }

  function padded(dates: ReadonlyArray<Date>): Array<Date | null> {
    return [0, 1, 2].map((index) => dates[index] ?? null);
  }

  it("sends every award to `creates` when nothing is stored, with its dates", () => {
    const awards = [
      awarded("ana", "participant", 1, 1),
      awarded("ana", "tea-type", 3, 2),
      awarded("beto", "author", 1, 1, [D4]),
    ];

    const writes = toBadgeWrites([], awards);

    expect(writes.updates).toEqual([]);
    expect(writes.creates).toHaveLength(3);
    expect(writes.creates).toEqual(expect.arrayContaining(awards));
  });

  it("writes nothing when tier, progress and dates are unchanged", () => {
    expect(toBadgeWrites([stored("ana", "tea-type", 3, 2)], [awarded("ana", "tea-type", 3, 2)])).toEqual({
      creates: [],
      updates: [],
    });
  });

  it("updates without raising the tier when only the progress goes up", () => {
    expect(toBadgeWrites([stored("ana", "tea-type", 2, 2)], [awarded("ana", "tea-type", 3, 2)])).toEqual({
      creates: [],
      updates: [
        {
          badgeKey: "tea-type",
          isTierRaised: false,
          progress: 3,
          tier: 2,
          tierReachedAt: [D1, D2, null],
          userId: "ana",
        },
      ],
    });
  });

  it("updates and raises the tier when the tier goes up, adding the new tier's date", () => {
    expect(toBadgeWrites([stored("ana", "tea-type", 2, 1)], [awarded("ana", "tea-type", 3, 2)])).toEqual({
      creates: [],
      updates: [
        {
          badgeKey: "tea-type",
          isTierRaised: true,
          progress: 3,
          tier: 2,
          tierReachedAt: [D1, D2, null],
          userId: "ana",
        },
      ],
    });
  });

  it("writes nothing when the award is lower in both tier and progress", () => {
    expect(toBadgeWrites([stored("ana", "tea-type", 9, 3)], [awarded("ana", "tea-type", 2, 1)])).toEqual({
      creates: [],
      updates: [],
    });
  });

  it("writes nothing when the award is lower in progress and equal in tier", () => {
    expect(toBadgeWrites([stored("ana", "tea-type", 5, 2)], [awarded("ana", "tea-type", 4, 2)])).toEqual({
      creates: [],
      updates: [],
    });
  });

  it("keeps the stored tier and its dates and takes the new progress when only the progress is higher", () => {
    expect(toBadgeWrites([stored("ana", "tea-type", 3, 3)], [awarded("ana", "tea-type", 4, 2)])).toEqual({
      creates: [],
      updates: [
        { badgeKey: "tea-type", isTierRaised: false, progress: 4, tier: 3, tierReachedAt: [D1, D2, D3], userId: "ana" },
      ],
    });
  });

  it("takes the new tier and keeps the stored progress when only the tier is higher", () => {
    expect(toBadgeWrites([stored("ana", "tea-type", 5, 1)], [awarded("ana", "tea-type", 4, 2)])).toEqual({
      creates: [],
      updates: [
        {
          badgeKey: "tea-type",
          isTierRaised: true,
          progress: 5,
          tier: 2,
          tierReachedAt: [D1, D2, null],
          userId: "ana",
        },
      ],
    });
  });

  describe("dates", () => {
    function update(badgeKey: BadgeKey, progress: number, tier: number, tierReachedAt: Array<Date | null>) {
      return { badgeKey, isTierRaised: false, progress, tier, tierReachedAt, userId: "ana" };
    }

    it("takes an earlier computed date and writes it even when nothing else changes", () => {
      const writes = toBadgeWrites(
        [stored("ana", "tea-type", 3, 2, [D2, D3, null])],
        [awarded("ana", "tea-type", 3, 2)],
      );

      expect(writes).toEqual({ creates: [], updates: [update("tea-type", 3, 2, [D1, D2, null])] });
    });

    it("takes a later computed date too: the recalculation is the truth", () => {
      const writes = toBadgeWrites(
        [stored("ana", "tea-type", 3, 2, [D1, D2, null])],
        [awarded("ana", "tea-type", 3, 2, [D3, D4])],
      );

      expect(writes).toEqual({ creates: [], updates: [update("tea-type", 3, 2, [D3, D4, null])] });
    });

    it("takes every computed date, tier by tier, whichever side is earlier", () => {
      const writes = toBadgeWrites(
        [stored("ana", "whole-tea", 500, 2, [D1, D3, null])],
        [awarded("ana", "whole-tea", 800, 3, [D2, D2, D4])],
      );

      expect(writes.updates).toEqual([{ ...update("whole-tea", 800, 3, [D2, D2, D4]), isTierRaised: true }]);
    });

    it("keeps the stored date of a tier the computation no longer reaches, and never erases one", () => {
      expect(toBadgeWrites([stored("ana", "tea-type", 9, 3)], [awarded("ana", "tea-type", 9, 1, [D1])])).toEqual({
        creates: [],
        updates: [],
      });

      const writes = toBadgeWrites([stored("ana", "tea-type", 4, 3)], [awarded("ana", "tea-type", 5, 1, [D1])]);
      expect(writes.updates).toEqual([update("tea-type", 5, 3, [D1, D2, D3])]);
    });

    it("keeps every stored date when the computation reaches a lower tier, and writes nothing else changing", () => {
      const writes = toBadgeWrites(
        [stored("ana", "tea-type", 4, 2, [D2, D3, null])],
        [awarded("ana", "tea-type", 4, 1, [D4])],
      );

      expect(writes).toEqual({ creates: [], updates: [] });
    });

    it("keeps the stored dates when a lower tier comes with more progress, and writes only the progress", () => {
      const writes = toBadgeWrites(
        [stored("ana", "tea-type", 4, 3, [D1, D2, D3])],
        [awarded("ana", "tea-type", 5, 1, [D4])],
      );

      expect(writes.updates).toEqual([update("tea-type", 5, 3, [D1, D2, D3])]);
    });

    it("fills a missing stored date from a lower computed tier, keeping the dates already there", () => {
      const writes = toBadgeWrites(
        [stored("ana", "tea-type", 4, 2, [null, D3, null])],
        [awarded("ana", "tea-type", 4, 1, [D4])],
      );

      expect(writes).toEqual({ creates: [], updates: [update("tea-type", 4, 2, [D4, D3, null])] });
    });

    it("replaces the stored dates when the computation reaches the stored tier", () => {
      const writes = toBadgeWrites(
        [stored("ana", "tea-type", 4, 2, [D2, D3, null])],
        [awarded("ana", "tea-type", 4, 2, [D4, D4])],
      );

      expect(writes).toEqual({ creates: [], updates: [update("tea-type", 4, 2, [D4, D4, null])] });
    });

    it("fills a stored tier that has no date with the computed one", () => {
      const writes = toBadgeWrites(
        [stored("ana", "tea-type", 4, 2, [null, null, null])],
        [awarded("ana", "tea-type", 4, 2)],
      );

      expect(writes.updates).toEqual([update("tea-type", 4, 2, [D1, D2, null])]);
    });

    it("leaves a tier with no date on either side without one", () => {
      const writes = toBadgeWrites(
        [stored("ana", "tea-type", 4, 2, [D2, null, null])],
        [awarded("ana", "tea-type", 4, 1, [D2])],
      );

      expect(writes).toEqual({ creates: [], updates: [] });
    });
  });

  it("leaves alone a stored row with no award, and one with an unknown badgeKey", () => {
    const writes = toBadgeWrites(
      [stored("ana", "author", 4, 3), stored("ana", "retired-badge", 1, 1), stored("beto", "tea-type", 1, 1)],
      [awarded("ana", "tea-type", 1, 1)],
    );

    expect(writes).toEqual({ creates: [awarded("ana", "tea-type", 1, 1)], updates: [] });
  });

  it("matches stored rows by both user and badge", () => {
    const writes = toBadgeWrites(
      [stored("ana", "tea-type", 1, 1), stored("beto", "tea-name", 1, 1)],
      [awarded("beto", "tea-type", 1, 1), awarded("ana", "tea-name", 1, 1)],
    );

    expect(writes.updates).toEqual([]);
    expect(writes.creates).toHaveLength(2);
    expect(writes.creates).toEqual(
      expect.arrayContaining([awarded("beto", "tea-type", 1, 1), awarded("ana", "tea-name", 1, 1)]),
    );
  });

  it("keeps the higher tier when the same user and badge come twice", () => {
    const duplicated = [awarded("ana", "tea-type", 1, 1), awarded("ana", "tea-type", 3, 2)];

    expect(toBadgeWrites([], duplicated)).toEqual({ creates: [awarded("ana", "tea-type", 3, 2)], updates: [] });
    expect(toBadgeWrites([], duplicated.toReversed())).toEqual({
      creates: [awarded("ana", "tea-type", 3, 2)],
      updates: [],
    });
    expect(toBadgeWrites([stored("ana", "tea-type", 1, 1)], duplicated)).toEqual({
      creates: [],
      updates: [
        {
          badgeKey: "tea-type",
          isTierRaised: true,
          progress: 3,
          tier: 2,
          tierReachedAt: [D1, D2, null],
          userId: "ana",
        },
      ],
    });
  });

  it("handles creates and updates together", () => {
    const writes = toBadgeWrites(
      [stored("ana", "participant", 1, 1), stored("ana", "tea-type", 1, 1), stored("beto", "guess-days", 2, 2)],
      [
        awarded("ana", "participant", 1, 1),
        awarded("ana", "tea-type", 2, 2),
        awarded("ana", "tea-name", 1, 1),
        awarded("beto", "guess-days", 3, 2),
      ],
    );

    expect(writes.creates).toEqual([awarded("ana", "tea-name", 1, 1)]);
    expect(writes.updates).toHaveLength(2);
    expect(writes.updates).toEqual(
      expect.arrayContaining([
        {
          badgeKey: "tea-type",
          isTierRaised: true,
          progress: 2,
          tier: 2,
          tierReachedAt: [D1, D2, null],
          userId: "ana",
        },
        {
          badgeKey: "guess-days",
          isTierRaised: false,
          progress: 3,
          tier: 2,
          tierReachedAt: [D1, D2, null],
          userId: "beto",
        },
      ]),
    );
  });

  it("is idempotent: applying its result and calling again writes nothing", () => {
    const before = [
      stored("ana", "participant", 1, 1, [D2, null, null]),
      stored("ana", "tea-type", 1, 1),
      stored("beto", "author", 5, 3),
    ];
    const awards = [
      awarded("ana", "participant", 1, 1),
      awarded("ana", "tea-type", 3, 2),
      awarded("ana", "tea-name", 1, 1),
      awarded("beto", "author", 2, 2, [D3, D4]),
    ];

    const first = toBadgeWrites(before, awards);
    const applied = new Map(before.map((row) => [`${row.userId}/${row.badgeKey}`, row]));
    for (const created of first.creates) {
      applied.set(
        `${created.userId}/${created.badgeKey}`,
        stored(created.userId, created.badgeKey, created.progress, created.tier, padded(created.tierReachedAt)),
      );
    }
    for (const updated of first.updates) {
      applied.set(
        `${updated.userId}/${updated.badgeKey}`,
        stored(updated.userId, updated.badgeKey, updated.progress, updated.tier, updated.tierReachedAt),
      );
    }

    expect(toBadgeWrites([...applied.values()], awards)).toEqual({ creates: [], updates: [] });
  });
});

describe("cost", () => {
  it("recalculates a 26-day edition with about 2,000 attempts well within a few seconds", () => {
    // 26 players, each holding a day and trying every other day three times: 26 × 25 × 3 = 1,950 attempts.
    const edition = makeEdition(26);
    const players = Array.from({ length: 26 }, (_, index) => `player-${String(index + 1).padStart(2, "0")}`);
    const participations = players.map((userId, index) => makeParticipation(userId, index + 1, FULL_STORY));
    const guesses: Array<BadgeGuess> = [];
    for (const [index, userId] of players.entries()) {
      for (let dayNumber = 1; dayNumber <= 26; dayNumber += 1) {
        if (dayNumber === index + 1) {
          continue;
        }
        for (const [attempt, time] of ["09:00", "12:30", "19:50"].entries()) {
          const points = ((index * 31 + dayNumber * 17 + attempt * 7) % 4) * 100;
          guesses.push({
            ...makeGuess(userId, dayNumber, {
              personPoints: attempt === 2 && dayNumber % 3 === 0 ? 200 : 0,
              teaNameAnsweredAt: at(dayNumber, time),
              teaNamePoints: points >= 200 ? 125 : 0,
              teaTypeAnsweredAt: at(dayNumber, time),
              teaTypePoints: points >= 100 ? 100 : 0,
            }),
            createdAt: at(dayNumber, time),
          });
        }
      }
    }
    const snapshot = makeSnapshot({ edition, guesses, participations, users: players.map((id) => makeUser(id)) });

    const started = performance.now();
    const awards = toEditionBadgeAwards(snapshot, at(26, "21:00"));
    const elapsed = performance.now() - started;

    expect(guesses.length).toBeGreaterThanOrEqual(1900);
    expect(awards.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(3000);
  });
});
