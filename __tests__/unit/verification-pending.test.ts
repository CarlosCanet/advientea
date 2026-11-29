// @vitest-environment node
import { createHmac } from "node:crypto";
import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";

import {
  toNewVerificationPending,
  toResendCooldownSeconds,
  toResendsLeft,
  toVerificationPending,
  toVerificationPendingCookieValue,
  VERIFICATION_PENDING_COOKIE,
  VERIFICATION_PENDING_PATH,
  type VerificationPending,
} from "@/lib/verification-pending";

const { cookies } = vi.hoisted(() => ({ cookies: vi.fn() }));

vi.mock("next/headers", () => ({ cookies, headers: vi.fn() }));

const SECRET = "unit-test-secret";
const OTHER_SECRET = "another-unit-test-secret";
const MISSING_SECRET = "BETTER_AUTH_SECRET is not set: the pending verification cookie cannot be signed.";
const NOW = Date.UTC(2026, 10, 29, 10, 0, 0);
const HOUR_MS = 60 * 60 * 1000;
const EMAIL = "ana@example.com";

const PENDING: VerificationPending = { email: EMAIL, expiresAt: NOW + HOUR_MS, resends: 0, sentAt: NOW };

function toBase64Url(text: string) {
  return Buffer.from(text, "utf8").toString("base64url");
}

function toSignature(payload: string, secret = SECRET) {
  return createHmac("sha256", secret).update(`verification-pending:${payload}`).digest("base64url");
}

/** A cookie value with a valid signature over whatever JSON text it is given. */
function signedJson(json: string, secret = SECRET) {
  const payload = toBase64Url(json);
  return `${payload}.${toSignature(payload, secret)}`;
}

function signedObject(value: unknown, secret = SECRET) {
  return signedJson(JSON.stringify(value), secret);
}

/** The cookie value the spec describes, built here without the module under test. */
function expectedCookieValue(pending: VerificationPending, secret = SECRET) {
  const { email, expiresAt, resends, sentAt } = pending;
  return signedObject({ email, expiresAt, resends, sentAt }, secret);
}

type CookieStore = {
  delete: ReturnType<typeof vi.fn>;
  get: ReturnType<typeof vi.fn>;
  getAll: ReturnType<typeof vi.fn>;
  has: ReturnType<typeof vi.fn>;
  set: ReturnType<typeof vi.fn>;
};

/** What cookies() answers: the request's cookies, and a set that records what the action writes. */
function stubCookieStore(values: Record<string, string> = {}): CookieStore {
  const store: CookieStore = {
    delete: vi.fn(),
    get: vi.fn((name: string) => (name in values ? { name, value: values[name] } : undefined)),
    getAll: vi.fn(() => Object.entries(values).map(([name, value]) => ({ name, value }))),
    has: vi.fn((name: string) => name in values),
    set: vi.fn(),
  };
  cookies.mockResolvedValue(store);
  return store;
}

/** cookies().set takes (name, value, options) or one object; both are read the same here. */
function toWrittenCookie(call: unknown[]) {
  const [first, second, third] = call;
  if (typeof first === "object" && first !== null) {
    const { name, value, ...options } = first as Record<string, unknown>;
    return { name, options, value };
  }
  return { name: first, options: (third ?? {}) as Record<string, unknown>, value: second };
}

/** The module loaded anew, so that it reads the environment as the test set it, at load or at call. */
async function loadModule() {
  vi.resetModules();
  return import("@/lib/verification-pending");
}

/** A deterministic pseudo-random generator, so a failing input can be reproduced. */
function toRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("constants", () => {
  it("names the cookie advientea-verification and scopes it to /check-email", () => {
    expect(VERIFICATION_PENDING_COOKIE).toBe("advientea-verification");
    expect(VERIFICATION_PENDING_PATH).toBe("/check-email");
  });
});

describe("toNewVerificationPending", () => {
  it("starts a pending verification that was just sent, with no resends, for one hour", () => {
    expect(toNewVerificationPending(EMAIL, NOW)).toStrictEqual({
      email: EMAIL,
      expiresAt: NOW + HOUR_MS,
      resends: 0,
      sentAt: NOW,
    });
  });

  it.each([["  Ana@Example.COM  "], ["ANA@EXAMPLE.COM"], ["\tana@example.com\n"]])(
    "keeps the email %j trimmed and in lower case",
    (email) => {
      expect(toNewVerificationPending(email, NOW).email).toBe(EMAIL);
    },
  );

  it("counts from the time it is given", () => {
    const later = NOW + 12_345;

    expect(toNewVerificationPending(EMAIL, later)).toStrictEqual({
      email: EMAIL,
      expiresAt: later + HOUR_MS,
      resends: 0,
      sentAt: later,
    });
  });
});

describe("toVerificationPendingCookieValue", () => {
  it("is base64url of the JSON payload, a dot, and base64url of its HMAC-SHA256 with the prefix", () => {
    expect(toVerificationPendingCookieValue(PENDING, SECRET)).toBe(expectedCookieValue(PENDING));
  });

  it("serialises exactly email, expiresAt, resends and sentAt, in that order", () => {
    const [payload] = toVerificationPendingCookieValue(PENDING, SECRET).split(".");

    expect(Buffer.from(payload, "base64url").toString("utf8")).toBe(
      `{"email":"${EMAIL}","expiresAt":${NOW + HOUR_MS},"resends":0,"sentAt":${NOW}}`,
    );
  });

  it("writes the keys in that order whatever order the object has", () => {
    const shuffled = Object.fromEntries([
      ["sentAt", NOW],
      ["resends", 2],
      ["expiresAt", NOW + HOUR_MS],
      ["email", EMAIL],
    ]) as unknown as VerificationPending;

    expect(toVerificationPendingCookieValue(shuffled, SECRET)).toBe(expectedCookieValue(shuffled));
  });

  it("leaves out anything else the object carries", () => {
    const withExtra = { ...PENDING, password: "Secreto123!" } as VerificationPending;

    expect(toVerificationPendingCookieValue(withExtra, SECRET)).toBe(expectedCookieValue(PENDING));
  });

  it("needs no cookie encoding: only base64url characters around one dot, and no padding", () => {
    for (const email of ["a@b.c", "ab@b.c", "abc@b.c", "ana.maria+te@example.com", "ñandú@example.com"]) {
      const value = toVerificationPendingCookieValue({ ...PENDING, email }, SECRET);

      expect(value).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
      expect(value).not.toContain("=");
      expect(encodeURIComponent(value)).toBe(value);
    }
  });

  it("signs with the secret it is given", () => {
    const value = toVerificationPendingCookieValue(PENDING, OTHER_SECRET);

    expect(value).toBe(expectedCookieValue(PENDING, OTHER_SECRET));
    expect(value).not.toBe(expectedCookieValue(PENDING, SECRET));
  });

  it("puts a 43-character signature, the base64url of 32 bytes", () => {
    const [, signature] = toVerificationPendingCookieValue(PENDING, SECRET).split(".");

    expect(signature).toHaveLength(43);
  });
});

describe("toVerificationPending", () => {
  describe("a valid value", () => {
    it("gives back the pending verification it was made from", () => {
      const value = toVerificationPendingCookieValue(PENDING, SECRET);

      expect(toVerificationPending(value, SECRET, NOW)).toStrictEqual(PENDING);
    });

    it("reads a value built to the spec without the module", () => {
      expect(toVerificationPending(expectedCookieValue(PENDING), SECRET, NOW)).toStrictEqual(PENDING);
    });

    it.each([[0], [1], [2], [3]])("accepts %s resends", (resends) => {
      const pending = { ...PENDING, resends };

      expect(toVerificationPending(expectedCookieValue(pending), SECRET, NOW)).toStrictEqual(pending);
    });

    it("round-trips an email outside ASCII", () => {
      const pending = { ...PENDING, email: "ñandú@example.com" };

      expect(toVerificationPending(toVerificationPendingCookieValue(pending, SECRET), SECRET, NOW)).toStrictEqual(
        pending,
      );
    });

    it("still holds one millisecond before it expires", () => {
      const value = toVerificationPendingCookieValue(PENDING, SECRET);

      expect(toVerificationPending(value, SECRET, PENDING.expiresAt - 1)).toStrictEqual(PENDING);
    });

    it("holds at any time before it expires, even before it was sent", () => {
      const value = toVerificationPendingCookieValue(PENDING, SECRET);

      expect(toVerificationPending(value, SECRET, NOW - 5_000)).toStrictEqual(PENDING);
    });
  });

  describe("expiry", () => {
    it("is gone at the very millisecond it expires", () => {
      const value = toVerificationPendingCookieValue(PENDING, SECRET);

      expect(toVerificationPending(value, SECRET, PENDING.expiresAt)).toBeUndefined();
    });

    it.each([[1], [1000], [HOUR_MS]])("is gone %s ms after it expires", (late) => {
      const value = toVerificationPendingCookieValue(PENDING, SECRET);

      expect(toVerificationPending(value, SECRET, PENDING.expiresAt + late)).toBeUndefined();
    });
  });

  describe("a missing value", () => {
    it.each<[string, null | string | undefined]>([
      ["null", null],
      ["undefined", undefined],
      ["the empty string", ""],
    ])("gives undefined for %s", (_label, value) => {
      expect(toVerificationPending(value, SECRET, NOW)).toBeUndefined();
    });
  });

  describe("the shape of the value", () => {
    const valid = expectedCookieValue(PENDING);
    const [payload, signature] = valid.split(".");

    it.each<[string, string]>([
      ["no dot", `${payload}${signature}`],
      ["only the payload", payload],
      ["two dots", `${payload}.${signature}.${signature}`],
      ["a trailing dot", `${valid}.`],
      ["a leading dot", `.${valid}`],
      ["an empty payload", `.${signature}`],
      ["an empty signature", `${payload}.`],
      ["a lone dot", "."],
      ["two dots alone", ".."],
      ["a dot inside the payload, signed as a whole", `${payload.slice(0, 5)}.${payload.slice(5)}.${signature}`],
    ])("gives undefined with %s", (_label, value) => {
      expect(toVerificationPending(value, SECRET, NOW)).toBeUndefined();
    });

    it("gives undefined when the signature is right but split over a second dot", () => {
      const json = JSON.stringify(PENDING);
      const encoded = toBase64Url(json);
      const value = `${encoded.slice(0, 4)}.${encoded.slice(4)}.${toSignature(encoded)}`;

      expect(toVerificationPending(value, SECRET, NOW)).toBeUndefined();
    });
  });

  describe("the signature", () => {
    const valid = expectedCookieValue(PENDING);
    const [payload, signature] = valid.split(".");

    it("gives undefined when the payload was changed after signing", () => {
      const forged = toBase64Url(JSON.stringify({ ...PENDING, email: "luis@example.com" }));

      expect(toVerificationPending(`${forged}.${signature}`, SECRET, NOW)).toBeUndefined();
    });

    it("gives undefined when the resends were wound back after signing", () => {
      const used = { ...PENDING, resends: 3 };
      const [, usedSignature] = expectedCookieValue(used).split(".");
      const rewound = toBase64Url(JSON.stringify({ ...used, resends: 0 }));

      expect(toVerificationPending(`${rewound}.${usedSignature}`, SECRET, NOW)).toBeUndefined();
    });

    it("gives undefined when one character of the signature changes", () => {
      // The first character, whose bits all count: the last one of 43 carries two unused bits.
      const first = signature[0] === "A" ? "B" : "A";

      expect(toVerificationPending(`${payload}.${first}${signature.slice(1)}`, SECRET, NOW)).toBeUndefined();
    });

    it("gives undefined when one character of the payload changes", () => {
      const first = payload[0] === "e" ? "f" : "e";

      expect(toVerificationPending(`${first}${payload.slice(1)}.${signature}`, SECRET, NOW)).toBeUndefined();
    });

    it("gives undefined for a value signed with another secret", () => {
      expect(toVerificationPending(expectedCookieValue(PENDING, OTHER_SECRET), SECRET, NOW)).toBeUndefined();
    });

    it("gives undefined for a signature without the verification-pending prefix", () => {
      const unprefixed = createHmac("sha256", SECRET).update(payload).digest("base64url");

      expect(toVerificationPending(`${payload}.${unprefixed}`, SECRET, NOW)).toBeUndefined();
    });

    it("gives undefined for the right HMAC written in hex", () => {
      const hex = createHmac("sha256", SECRET).update(`verification-pending:${payload}`).digest("hex");

      expect(toVerificationPending(`${payload}.${hex}`, SECRET, NOW)).toBeUndefined();
    });

    it.each<[string, string]>([
      ["shorter", signature.slice(0, -1)],
      ["much shorter", signature.slice(0, 4)],
      ["one character", "A"],
      ["longer", `${signature}A`],
      ["twice as long", `${signature}${signature}`],
    ])("gives undefined, without throwing, for a %s signature", (_label, tampered) => {
      expect(() => toVerificationPending(`${payload}.${tampered}`, SECRET, NOW)).not.toThrow();
      expect(toVerificationPending(`${payload}.${tampered}`, SECRET, NOW)).toBeUndefined();
    });
  });

  describe("the payload, correctly signed", () => {
    it.each<[string, string]>([
      ["text that is not JSON", "not json"],
      ["truncated JSON", JSON.stringify(PENDING).slice(0, -1)],
      ["an empty payload text", ""],
      ["JSON null", "null"],
      ["a JSON array", JSON.stringify([EMAIL, NOW + HOUR_MS, 0, NOW])],
      ["a JSON string", JSON.stringify(EMAIL)],
      ["a JSON number", "42"],
      ["JSON true", "true"],
      ["an empty object", "{}"],
      ["an expiry too large to be finite", `{"email":"${EMAIL}","expiresAt":1e400,"resends":0,"sentAt":${NOW}}`],
      [
        "a send time too large to be finite",
        `{"email":"${EMAIL}","expiresAt":${NOW + HOUR_MS},"resends":0,"sentAt":1e400}`,
      ],
      [
        "an own __proto__ key",
        `{"email":"${EMAIL}","expiresAt":${NOW + HOUR_MS},"resends":0,"sentAt":${NOW},"__proto__":{}}`,
      ],
    ])("gives undefined for %s", (_label, json) => {
      expect(toVerificationPending(signedJson(json), SECRET, NOW)).toBeUndefined();
    });

    it("gives undefined for a payload that is not base64url at all", () => {
      const payload = "!!!not*base64url!!!";

      expect(toVerificationPending(`${payload}.${toSignature(payload)}`, SECRET, NOW)).toBeUndefined();
    });

    const without = (key: keyof VerificationPending) =>
      Object.fromEntries(Object.entries(PENDING).filter(([name]) => name !== key));
    const withoutEmail = without("email");
    const withoutExpiresAt = without("expiresAt");
    const withoutResends = without("resends");
    const withoutSentAt = without("sentAt");

    it.each<[string, unknown]>([
      ["no email", withoutEmail],
      ["no expiresAt", withoutExpiresAt],
      ["no resends", withoutResends],
      ["no sentAt", withoutSentAt],
      ["an empty email", { ...PENDING, email: "" }],
      ["a numeric email", { ...PENDING, email: 42 }],
      ["a null email", { ...PENDING, email: null }],
      ["an email in an array", { ...PENDING, email: [EMAIL] }],
      ["an email object", { ...PENDING, email: { value: EMAIL } }],
      ["an expiresAt as a string", { ...PENDING, expiresAt: String(NOW + HOUR_MS) }],
      ["an expiresAt with a fraction", { ...PENDING, expiresAt: NOW + HOUR_MS + 0.5 }],
      ["a null expiresAt", { ...PENDING, expiresAt: null }],
      ["a boolean expiresAt", { ...PENDING, expiresAt: true }],
      ["a sentAt as a string", { ...PENDING, sentAt: String(NOW) }],
      ["a sentAt with a fraction", { ...PENDING, sentAt: NOW + 0.25 }],
      ["a null sentAt", { ...PENDING, sentAt: null }],
      ["a sentAt that is NaN in JSON", { ...PENDING, sentAt: Number.NaN }],
      ["negative resends", { ...PENDING, resends: -1 }],
      ["more resends than allowed", { ...PENDING, resends: 4 }],
      ["far more resends than allowed", { ...PENDING, resends: 1000 }],
      ["resends with a fraction", { ...PENDING, resends: 1.5 }],
      ["resends as a string", { ...PENDING, resends: "1" }],
      ["null resends", { ...PENDING, resends: null }],
      ["boolean resends", { ...PENDING, resends: false }],
      ["an extra key", { ...PENDING, role: "ADMIN" }],
      ["an extra key with an undefined-looking value", { ...PENDING, extra: null }],
      ["an extra constructor key", { ...PENDING, constructor: 1 }],
    ])("gives undefined for %s", (_label, value) => {
      expect(toVerificationPending(signedObject(value), SECRET, NOW)).toBeUndefined();
    });
  });

  describe("arbitrary input", () => {
    const random = toRandom(20261129);
    const ALPHABET = 'ABCxyz019-_.=+/ !"{}:,ñ€😀\u0000';

    function randomString(maxLength: number) {
      const length = Math.floor(random() * maxLength);
      return Array.from({ length }, () => [...ALPHABET][Math.floor(random() * [...ALPHABET].length)]).join("");
    }

    const INPUTS = [
      ...Array.from({ length: 200 }, () => randomString(80)),
      ...Array.from({ length: 100 }, () => `${randomString(40)}.${randomString(50)}`),
      // Garbage under a valid signature reaches the JSON parser and the shape check.
      ...Array.from({ length: 100 }, () => signedJson(randomString(60))),
      ...Array.from({ length: 50 }, () => {
        const payload = toBase64Url(randomString(60));
        return `${payload}.${toSignature(payload)}`;
      }),
      "a".repeat(100_000),
      `${"a".repeat(50_000)}.${"b".repeat(50_000)}`,
      "\u0000.\u0000",
      "😀.😀",
    ];

    it("never throws and gives undefined for every one of them", () => {
      for (const input of INPUTS) {
        expect(() => toVerificationPending(input, SECRET, NOW), JSON.stringify(input.slice(0, 120))).not.toThrow();
        expect(toVerificationPending(input, SECRET, NOW), JSON.stringify(input.slice(0, 120))).toBeUndefined();
      }
    });
  });
});

describe("toResendCooldownSeconds", () => {
  it.each<[string, number, number]>([
    ["right after the send", 0, 60],
    ["one millisecond later", 1, 60],
    ["one second later", 1000, 59],
    ["half a second later", 500, 60],
    ["59 seconds later", 59_000, 1],
    ["59.5 seconds later", 59_500, 1],
    ["one millisecond before the minute", 59_999, 1],
    ["exactly one minute later", 60_000, 0],
    ["a minute and a millisecond later", 60_001, 0],
    ["an hour later", HOUR_MS, 0],
    ["five seconds before the send, by a clock that lags", -5_000, 65],
  ])("is %s seconds %s", (_label, elapsed, seconds) => {
    expect(toResendCooldownSeconds({ ...PENDING, sentAt: NOW }, NOW + elapsed)).toBe(seconds);
  });

  it("counts from the last send, not from the start", () => {
    const resent = { ...PENDING, resends: 1, sentAt: NOW + 10 * 60 * 1000 };

    expect(toResendCooldownSeconds(resent, resent.sentAt + 30_000)).toBe(30);
  });
});

describe("toResendsLeft", () => {
  it.each<[number, number]>([
    [0, 3],
    [1, 2],
    [2, 1],
    [3, 0],
    [4, 0],
    [10, 0],
  ])("leaves %s resends used with %s left", (resends, left) => {
    expect(toResendsLeft({ ...PENDING, resends })).toBe(left);
  });
});

describe("readVerificationPending", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("BETTER_AUTH_SECRET", SECRET);
  });

  it("reads the advientea-verification cookie and gives back its pending verification", async () => {
    const store = stubCookieStore({ [VERIFICATION_PENDING_COOKIE]: expectedCookieValue(PENDING) });
    const { readVerificationPending } = await loadModule();

    expect(await readVerificationPending(NOW)).toStrictEqual(PENDING);
    expect(store.get).toHaveBeenCalledWith("advientea-verification");
  });

  it("gives undefined without the cookie", async () => {
    stubCookieStore({});
    const { readVerificationPending } = await loadModule();

    expect(await readVerificationPending(NOW)).toBeUndefined();
  });

  it("ignores a valid value under another cookie name", async () => {
    stubCookieStore({ "advientea-guest": expectedCookieValue(PENDING), other: expectedCookieValue(PENDING) });
    const { readVerificationPending } = await loadModule();

    expect(await readVerificationPending(NOW)).toBeUndefined();
  });

  it("gives undefined once the pending verification has expired, at the time it is given", async () => {
    stubCookieStore({ [VERIFICATION_PENDING_COOKIE]: expectedCookieValue(PENDING) });
    const { readVerificationPending } = await loadModule();

    expect(await readVerificationPending(PENDING.expiresAt - 1)).toStrictEqual(PENDING);
    expect(await readVerificationPending(PENDING.expiresAt)).toBeUndefined();
  });

  it("checks the signature with BETTER_AUTH_SECRET", async () => {
    stubCookieStore({ [VERIFICATION_PENDING_COOKIE]: expectedCookieValue(PENDING, OTHER_SECRET) });
    const { readVerificationPending } = await loadModule();

    expect(await readVerificationPending(NOW)).toBeUndefined();

    vi.stubEnv("BETTER_AUTH_SECRET", OTHER_SECRET);
    const reloaded = await loadModule();
    expect(await reloaded.readVerificationPending(NOW)).toStrictEqual(PENDING);
  });

  it.each([
    ["a tampered value", `${expectedCookieValue(PENDING)}x`],
    ["garbage", "garbage"],
  ])("gives undefined, without throwing, for %s", async (_label, value) => {
    stubCookieStore({ [VERIFICATION_PENDING_COOKIE]: value });
    const { readVerificationPending } = await loadModule();

    await expect(readVerificationPending(NOW)).resolves.toBeUndefined();
  });

  it("throws when BETTER_AUTH_SECRET is not set", async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", undefined);
    stubCookieStore({ [VERIFICATION_PENDING_COOKIE]: expectedCookieValue(PENDING) });
    const { readVerificationPending } = await loadModule();

    await expect(readVerificationPending(NOW)).rejects.toThrow(new Error(MISSING_SECRET));
  });
});

describe("writeVerificationPending", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("BETTER_AUTH_SECRET", SECRET);
    vi.stubEnv("NODE_ENV", "test");
  });

  async function write(pending: VerificationPending, now: number) {
    const store = stubCookieStore();
    const { writeVerificationPending } = await loadModule();
    await writeVerificationPending(pending, now);
    expect(store.set).toHaveBeenCalledOnce();
    return toWrittenCookie(store.set.mock.calls[0]);
  }

  it("sets the advientea-verification cookie to the signed value", async () => {
    const cookie = await write(PENDING, NOW);

    expect(cookie.name).toBe("advientea-verification");
    expect(cookie.value).toBe(expectedCookieValue(PENDING));
  });

  it("writes a value that reads back as the same pending verification", async () => {
    const pending = { ...PENDING, resends: 2, sentAt: NOW + 120_000 };

    const cookie = await write(pending, NOW + 120_000);

    expect(toVerificationPending(cookie.value as string, SECRET, NOW + 120_000)).toStrictEqual(pending);
  });

  it("makes it httpOnly, lax, for /check-email only, living until the pending verification expires", async () => {
    const cookie = await write(PENDING, NOW);

    expect(cookie.options).toStrictEqual({
      httpOnly: true,
      maxAge: 3600,
      path: "/check-email",
      sameSite: "lax",
      secure: false,
    });
  });

  it.each<[string, number, number]>([
    ["an hour", HOUR_MS, 3600],
    ["half an hour", HOUR_MS / 2, 1800],
    ["a second and a half, rounded up", 1500, 2],
    ["one millisecond, rounded up", 1, 1],
    ["nothing", 0, 0],
    ["less than nothing", -5000, 0],
  ])("gives a maxAge of what is left, %s: %s s", async (_label, left, maxAge) => {
    const cookie = await write(PENDING, PENDING.expiresAt - left);

    expect(cookie.options.maxAge).toBe(maxAge);
  });

  it("marks it secure in production", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const cookie = await write(PENDING, NOW);

    expect(cookie.options.secure).toBe(true);
  });

  it.each([["development"], ["test"]])("leaves it not secure in %s", async (env) => {
    vi.stubEnv("NODE_ENV", env);

    const cookie = await write(PENDING, NOW);

    expect(cookie.options.secure).toBe(false);
  });

  it("signs with BETTER_AUTH_SECRET", async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", OTHER_SECRET);

    const cookie = await write(PENDING, NOW);

    expect(cookie.value).toBe(expectedCookieValue(PENDING, OTHER_SECRET));
  });

  it("throws when BETTER_AUTH_SECRET is not set, and writes nothing", async () => {
    vi.stubEnv("BETTER_AUTH_SECRET", undefined);
    const store = stubCookieStore();
    const { writeVerificationPending } = await loadModule();

    await expect(writeVerificationPending(PENDING, NOW)).rejects.toThrow(new Error(MISSING_SECRET));
    expect(store.set).not.toHaveBeenCalled();
  });
});

describe("logging", () => {
  let spies: Array<MockInstance<(...args: unknown[]) => void>>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("BETTER_AUTH_SECRET", SECRET);
    spies = (["debug", "error", "info", "log", "warn"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    );
  });

  afterEach(() => {
    for (const spy of spies) {
      spy.mockRestore();
    }
  });

  it("never logs the email or the cookie value, whether the value is good, bad or written", async () => {
    const value = expectedCookieValue(PENDING);
    stubCookieStore({ [VERIFICATION_PENDING_COOKIE]: value });
    const { readVerificationPending, writeVerificationPending } = await loadModule();

    await readVerificationPending(NOW);
    await readVerificationPending(PENDING.expiresAt);
    toVerificationPending(`${value}x`, SECRET, NOW);
    toVerificationPending(signedObject({ ...PENDING, resends: 9 }), SECRET, NOW);
    await writeVerificationPending(PENDING, NOW);

    const logged = spies
      .flatMap((spy) => spy.mock.calls.flat())
      .map((arg) => (typeof arg === "string" ? arg : inspect(arg, { depth: 10 })))
      .join("\n");
    expect(logged).not.toContain(EMAIL);
    expect(logged).not.toContain(value);
    expect(logged).not.toContain(value.split(".")[0]);
  });
});
