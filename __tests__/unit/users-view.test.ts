import { afterEach, describe, expect, it } from "vitest";

import {
  DEFAULT_USER_SORT,
  toAccountDateLabel,
  toSortedUsers,
  toUserSort,
  toUserSortParam,
  type UserSort,
  type UserSortDirection,
  type UserSortKey,
} from "@/lib/users-view";

interface TestUser {
  createdAt: Date;
  email: string;
  id: string;
  role: string;
  username: string;
}

const BASE_INSTANT = Date.UTC(2026, 10, 1, 12, 0, 0);

function user(id: string, username: string, overrides: Partial<Omit<TestUser, "id" | "username">> = {}): TestUser {
  return {
    createdAt: new Date(BASE_INSTANT),
    email: `${id}@example.com`,
    role: "USER",
    ...overrides,
    id,
    username,
  };
}

function usernames(users: ReadonlyArray<TestUser>): string[] {
  return users.map((item) => item.username);
}

function ids(users: ReadonlyArray<TestUser>): string[] {
  return users.map((item) => item.id);
}

function emails(users: ReadonlyArray<TestUser>): string[] {
  return users.map((item) => item.email);
}

const ALL_KEYS: UserSortKey[] = ["username", "email", "createdAt"];
const ALL_DIRECTIONS: UserSortDirection[] = ["asc", "desc"];
const ALL_SORTS: UserSort[] = ALL_KEYS.flatMap((key) => ALL_DIRECTIONS.map((direction) => ({ direction, key })));

describe("DEFAULT_USER_SORT", () => {
  it("is username ascending", () => {
    expect(DEFAULT_USER_SORT).toEqual({ direction: "asc", key: "username" });
  });
});

describe("toSortedUsers", () => {
  describe("by username, Spanish collation", () => {
    it("ignores case, so lowercase names do not trail uppercase ones", () => {
      const list = [user("1", "Zoe"), user("2", "ana"), user("3", "Bruno"), user("4", "carla")];

      expect(usernames(toSortedUsers(list, { direction: "asc", key: "username" }))).toEqual([
        "ana",
        "Bruno",
        "carla",
        "Zoe",
      ]);
    });

    it("files accented names with their base letter", () => {
      const list = [user("1", "Zoe"), user("2", "Beatriz"), user("3", "Álvaro"), user("4", "Alba"), user("5", "Óscar")];

      expect(usernames(toSortedUsers(list, { direction: "asc", key: "username" }))).toEqual([
        "Alba",
        "Álvaro",
        "Beatriz",
        "Óscar",
        "Zoe",
      ]);
    });

    it("ignores accents at the first level when the letters differ later", () => {
      const list = [user("1", "Ángel"), user("2", "Andrés")];

      expect(usernames(toSortedUsers(list, { direction: "asc", key: "username" }))).toEqual(["Andrés", "Ángel"]);
    });

    it("sorts ñ after n and before o", () => {
      const list = [user("1", "Olga"), user("2", "Ñita"), user("3", "Nuria"), user("4", "Nzz"), user("5", "ñandú")];

      expect(usernames(toSortedUsers(list, { direction: "asc", key: "username" }))).toEqual([
        "Nuria",
        "Nzz",
        "ñandú",
        "Ñita",
        "Olga",
      ]);
    });

    it("compares digits as numbers", () => {
      const list = [user("1", "user10"), user("2", "user2"), user("3", "user1"), user("4", "user20")];

      expect(usernames(toSortedUsers(list, { direction: "asc", key: "username" }))).toEqual([
        "user1",
        "user2",
        "user10",
        "user20",
      ]);
    });

    it("reverses the order for desc", () => {
      const list = [
        user("1", "Olga"),
        user("2", "ana"),
        user("3", "Ñita"),
        user("4", "Álvaro"),
        user("5", "user10"),
        user("6", "user2"),
      ];

      expect(usernames(toSortedUsers(list, { direction: "desc", key: "username" }))).toEqual([
        "user10",
        "user2",
        "Olga",
        "Ñita",
        "ana",
        "Álvaro",
      ]);
    });

    it("puts Álvaro before ana ascending and after it descending", () => {
      const list = [user("1", "Álvaro"), user("2", "ana")];

      expect(usernames(toSortedUsers(list, { direction: "asc", key: "username" }))).toEqual(["Álvaro", "ana"]);
      expect(usernames(toSortedUsers(list, { direction: "desc", key: "username" }))).toEqual(["ana", "Álvaro"]);
    });
  });

  describe("by email, Spanish collation", () => {
    const list = [
      user("1", "u1", { email: "zoe@example.com" }),
      user("2", "u2", { email: "Ana@example.com" }),
      user("3", "u3", { email: "álvaro@example.com" }),
      user("4", "u4", { email: "user10@example.com" }),
      user("5", "u5", { email: "user2@example.com" }),
      user("6", "u6", { email: "nuria@example.com" }),
      user("7", "u7", { email: "ñito@example.com" }),
      user("8", "u8", { email: "olga@example.com" }),
    ];

    it("sorts ascending ignoring case and accents, ñ between n and o, digits as numbers", () => {
      expect(emails(toSortedUsers(list, { direction: "asc", key: "email" }))).toEqual([
        "álvaro@example.com",
        "Ana@example.com",
        "nuria@example.com",
        "ñito@example.com",
        "olga@example.com",
        "user2@example.com",
        "user10@example.com",
        "zoe@example.com",
      ]);
    });

    it("sorts descending in the reverse order", () => {
      expect(emails(toSortedUsers(list, { direction: "desc", key: "email" }))).toEqual([
        "zoe@example.com",
        "user10@example.com",
        "user2@example.com",
        "olga@example.com",
        "ñito@example.com",
        "nuria@example.com",
        "Ana@example.com",
        "álvaro@example.com",
      ]);
    });

    it("does not follow the username order", () => {
      const crossed = [
        user("1", "Alba", { email: "zeta@example.com" }),
        user("2", "Zoe", { email: "alfa@example.com" }),
      ];

      expect(usernames(toSortedUsers(crossed, { direction: "asc", key: "email" }))).toEqual(["Zoe", "Alba"]);
    });
  });

  describe("by createdAt", () => {
    const list = [
      user("1", "Ana", { createdAt: new Date("2025-11-20T10:00:00Z") }),
      user("2", "Bea", { createdAt: new Date("2026-11-29T23:30:00Z") }),
      user("3", "Carla", { createdAt: new Date("2024-12-01T08:00:00Z") }),
      user("4", "Diego", { createdAt: new Date("2026-11-29T23:29:59.999Z") }),
    ];

    it("asc is oldest first", () => {
      expect(usernames(toSortedUsers(list, { direction: "asc", key: "createdAt" }))).toEqual([
        "Carla",
        "Ana",
        "Diego",
        "Bea",
      ]);
    });

    it("desc is newest first", () => {
      expect(usernames(toSortedUsers(list, { direction: "desc", key: "createdAt" }))).toEqual([
        "Bea",
        "Diego",
        "Ana",
        "Carla",
      ]);
    });

    it("does not follow the username order", () => {
      const crossed = [
        user("1", "Alba", { createdAt: new Date("2026-01-01T00:00:00Z") }),
        user("2", "Zoe", { createdAt: new Date("2025-01-01T00:00:00Z") }),
      ];

      expect(usernames(toSortedUsers(crossed, { direction: "asc", key: "createdAt" }))).toEqual(["Zoe", "Alba"]);
    });
  });

  describe("ties", () => {
    it.each(ALL_DIRECTIONS)(
      "breaks a username tie (case and accents only) by id ascending, direction %s",
      (direction) => {
        const list = [user("c", "Zoe"), user("b", "ana"), user("a", "Ana"), user("d", "Aná")];

        const sorted = toSortedUsers(list, { direction, key: "username" });

        const tiedIds = ids(sorted).filter((id) => id !== "c");
        expect(tiedIds).toEqual(["a", "b", "d"]);
        expect(ids(sorted)).toEqual(direction === "asc" ? ["a", "b", "d", "c"] : ["c", "a", "b", "d"]);
      },
    );

    it.each(ALL_DIRECTIONS)("breaks an email tie by username ascending, direction %s", (direction) => {
      const list = [
        user("1", "zeta", { email: "Same@example.com" }),
        user("2", "álex", { email: "same@example.com" }),
        user("3", "Beto", { email: "sáme@example.com" }),
        user("4", "other", { email: "aaa@example.com" }),
      ];

      const sorted = toSortedUsers(list, { direction, key: "email" });

      expect(usernames(sorted)).toEqual(
        direction === "asc" ? ["other", "álex", "Beto", "zeta"] : ["álex", "Beto", "zeta", "other"],
      );
    });

    it.each(ALL_DIRECTIONS)("breaks a createdAt tie by username ascending, direction %s", (direction) => {
      const sameInstant = new Date("2026-11-30T09:00:00Z");
      const list = [
        user("1", "Carla", { createdAt: new Date(sameInstant) }),
        user("2", "álex", { createdAt: new Date(sameInstant) }),
        user("3", "Bea", { createdAt: new Date(sameInstant) }),
        user("4", "user10", { createdAt: new Date(sameInstant) }),
        user("5", "user2", { createdAt: new Date(sameInstant) }),
        user("6", "Zoe", { createdAt: new Date("2020-01-01T00:00:00Z") }),
      ];

      const sorted = toSortedUsers(list, { direction, key: "createdAt" });

      const tied = ["álex", "Bea", "Carla", "user2", "user10"];
      expect(usernames(sorted)).toEqual(direction === "asc" ? ["Zoe", ...tied] : [...tied, "Zoe"]);
    });

    it.each(ALL_DIRECTIONS)(
      "breaks a createdAt and username tie by id with plain string comparison, direction %s",
      (direction) => {
        const sameInstant = new Date("2026-11-30T09:00:00Z");
        const list = [
          user("id9", "ana", { createdAt: new Date(sameInstant) }),
          user("id10", "Ana", { createdAt: new Date(sameInstant) }),
          user("id1", "ÁNA", { createdAt: new Date(sameInstant) }),
        ];

        expect(ids(toSortedUsers(list, { direction, key: "createdAt" }))).toEqual(["id1", "id10", "id9"]);
      },
    );

    it.each(ALL_DIRECTIONS)("breaks an email and username tie by id ascending, direction %s", (direction) => {
      const list = [
        user("z", "Pepe", { email: "pepe@example.com" }),
        user("m", "pepe", { email: "PEPE@example.com" }),
        user("a", "Pépe", { email: "pépe@example.com" }),
      ];

      expect(ids(toSortedUsers(list, { direction, key: "email" }))).toEqual(["a", "m", "z"]);
    });

    it("gives the same order whatever the input order", () => {
      const list = [user("b", "ana"), user("a", "Ana"), user("c", "Bea"), user("d", "álvaro")];
      const reversed = [...list].reverse();

      for (const sort of ALL_SORTS) {
        expect(ids(toSortedUsers(list, sort))).toEqual(ids(toSortedUsers(reversed, sort)));
      }
    });
  });

  describe("input and output", () => {
    it.each(ALL_SORTS)("returns a new array and leaves a frozen input untouched (%o)", (sort) => {
      const original = [user("1", "Zoe"), user("2", "ana"), user("3", "Ñita"), user("4", "Bea")];
      const frozen = Object.freeze([...original]);

      const sorted = toSortedUsers(frozen, sort);

      expect(sorted).not.toBe(frozen);
      expect(frozen).toEqual(original);
      expect(ids(frozen)).toEqual(["1", "2", "3", "4"]);
    });

    it("leaves a mutable input in its original order", () => {
      const list = [user("1", "Zoe"), user("2", "ana"), user("3", "Bea")];

      toSortedUsers(list, { direction: "asc", key: "username" });

      expect(ids(list)).toEqual(["1", "2", "3"]);
    });

    it("keeps the same items, with their extra fields", () => {
      const list = [user("1", "Zoe", { role: "ADMIN" }), user("2", "ana", { role: "EXECUTEAVE" })];

      const sorted = toSortedUsers(list, { direction: "asc", key: "username" });

      expect(sorted).toHaveLength(2);
      expect(sorted[0]).toBe(list[1]);
      expect(sorted[1]).toBe(list[0]);
      expect(sorted[0]?.role).toBe("EXECUTEAVE");
    });

    it("returns an empty array for an empty list", () => {
      const empty: TestUser[] = [];
      const sorted = toSortedUsers(empty, DEFAULT_USER_SORT);

      expect(sorted).toEqual([]);
      expect(sorted).not.toBe(empty);
    });

    it("returns a single user as is", () => {
      const only = user("1", "Ana");

      expect(toSortedUsers([only], { direction: "desc", key: "createdAt" })).toEqual([only]);
    });
  });
});

describe("toUserSortParam", () => {
  it.each<[UserSort, string]>([
    [{ direction: "asc", key: "username" }, "usuario"],
    [{ direction: "desc", key: "username" }, "-usuario"],
    [{ direction: "asc", key: "email" }, "email"],
    [{ direction: "desc", key: "email" }, "-email"],
    [{ direction: "asc", key: "createdAt" }, "registro"],
    [{ direction: "desc", key: "createdAt" }, "-registro"],
  ])("turns %o into %s", (sort, param) => {
    expect(toUserSortParam(sort)).toBe(param);
  });
});

describe("toUserSort", () => {
  it.each<[string, UserSort]>([
    ["usuario", { direction: "asc", key: "username" }],
    ["-usuario", { direction: "desc", key: "username" }],
    ["email", { direction: "asc", key: "email" }],
    ["-email", { direction: "desc", key: "email" }],
    ["registro", { direction: "asc", key: "createdAt" }],
    ["-registro", { direction: "desc", key: "createdAt" }],
  ])("reads %s", (param, sort) => {
    expect(toUserSort(param)).toEqual(sort);
  });

  it.each(ALL_SORTS)("round-trips %o through the orden value", (sort) => {
    expect(toUserSort(toUserSortParam(sort))).toEqual(sort);
  });

  it("gives the default for a missing value", () => {
    expect(toUserSort(null)).toEqual(DEFAULT_USER_SORT);
    expect(toUserSort(undefined)).toEqual(DEFAULT_USER_SORT);
  });

  it.each([
    "",
    "-",
    "--usuario",
    "+registro",
    "registro-",
    "username",
    "createdAt",
    "-createdAt",
    "nombre",
    "alta",
    "asc",
    "desc",
    "usuario,email",
  ])("gives the default for the unknown value %j", (param) => {
    expect(toUserSort(param)).toEqual(DEFAULT_USER_SORT);
  });
});

describe("toAccountDateLabel", () => {
  const originalTimeZone = process.env.TZ;

  afterEach(() => {
    if (originalTimeZone === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = originalTimeZone;
    }
  });

  it.each<[string, string]>([
    ["2026-11-30T12:00:00Z", "30 nov 2026"],
    ["2026-12-01T12:00:00Z", "1 dic 2026"],
    ["2027-01-05T12:00:00Z", "5 ene 2027"],
    ["2026-02-09T12:00:00Z", "9 feb 2026"],
    ["2026-03-15T12:00:00Z", "15 mar 2026"],
    ["2026-04-01T12:00:00Z", "1 abr 2026"],
    ["2026-05-02T12:00:00Z", "2 may 2026"],
    ["2026-06-03T12:00:00Z", "3 jun 2026"],
    ["2026-07-04T12:00:00Z", "4 jul 2026"],
    ["2026-08-05T12:00:00Z", "5 ago 2026"],
    ["2026-10-06T12:00:00Z", "6 oct 2026"],
  ])("labels %s as %s", (iso, label) => {
    expect(toAccountDateLabel(new Date(iso))).toBe(label);
  });

  it("writes the day without a leading zero and the month without a dot", () => {
    const label = toAccountDateLabel(new Date("2026-12-07T12:00:00Z"));

    expect(label).toBe("7 dic 2026");
    expect(label).not.toMatch(/^0/);
    expect(label).not.toContain(".");
    expect(label).toBe(label.toLowerCase());
  });

  it("uses Madrid's calendar day across midnight UTC in winter (UTC+1)", () => {
    expect(toAccountDateLabel(new Date("2026-11-30T22:59:59Z"))).toBe("30 nov 2026");
    expect(toAccountDateLabel(new Date("2026-11-30T23:00:00Z"))).toBe("1 dic 2026");
    expect(toAccountDateLabel(new Date("2026-11-30T23:30:00Z"))).toBe("1 dic 2026");
  });

  it("rolls the year over on Madrid's new year's eve", () => {
    expect(toAccountDateLabel(new Date("2026-12-31T22:59:59Z"))).toBe("31 dic 2026");
    expect(toAccountDateLabel(new Date("2026-12-31T23:30:00Z"))).toBe("1 ene 2027");
  });

  it("uses Madrid's calendar day in summer (UTC+2)", () => {
    expect(toAccountDateLabel(new Date("2026-07-31T21:59:59Z"))).toBe("31 jul 2026");
    expect(toAccountDateLabel(new Date("2026-07-31T22:30:00Z"))).toBe("1 ago 2026");
  });

  it("gives the same labels in UTC, Pacific/Kiritimati (UTC+14) and Pacific/Pago_Pago (UTC-11)", () => {
    const instants = [
      "2026-11-30T23:30:00Z",
      "2026-11-30T22:59:59Z",
      "2026-12-31T23:30:00Z",
      "2026-07-31T22:30:00Z",
      "2027-01-05T00:30:00Z",
    ].map((iso) => new Date(iso));
    const expected = ["1 dic 2026", "30 nov 2026", "1 ene 2027", "1 ago 2026", "5 ene 2027"];

    for (const timeZone of ["UTC", "Pacific/Kiritimati", "Pacific/Pago_Pago", "Europe/Madrid"]) {
      process.env.TZ = timeZone;
      expect(instants.map((instant) => toAccountDateLabel(instant))).toEqual(expected);
    }
  });
});
