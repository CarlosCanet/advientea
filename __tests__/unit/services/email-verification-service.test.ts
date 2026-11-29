// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";

import { sendExistingAccountEmail, sendVerificationEmail } from "@/lib/services/email-verification-service";

const { captureException, flush, sendEmail, toEmailVerificationEmail, toExistingAccountEmail } = vi.hoisted(() => ({
  captureException: vi.fn(),
  flush: vi.fn().mockResolvedValue(true),
  sendEmail: vi.fn(),
  toEmailVerificationEmail: vi.fn(),
  toExistingAccountEmail: vi.fn(),
}));

vi.mock("@sentry/nextjs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@sentry/nextjs")>()),
  captureException,
  flush,
}));
vi.mock("@/lib/email", () => ({ sendEmail }));
vi.mock("@/lib/email-templates/verify-email", () => ({ toEmailVerificationEmail }));
vi.mock("@/lib/email-templates/existing-account", () => ({ toExistingAccountEmail }));

const TOKEN = "eyJhbGciOiJIUzI1NiJ9.eyJlbWFpbCI6ImFuYSJ9.Zq81SignatureNobodyMayLog42";
const VERIFY_URL = `https://adviente.carlosca.net/api/auth/verify-email?token=${TOKEN}&callbackURL=%2Fsign-in%3Femail-verified%3Dok`;
const APP_URL = "https://adviente.carlosca.net";
const ADDRESS = "ana.verifica@example.com";
const NAME = "Ana García";
const USER = { email: ADDRESS, name: NAME };
const VERIFY_EMAIL = {
  html: "<p>Contenido-html-de-verificacion</p>",
  subject: "Asunto-de-verificacion",
  text: "Contenido-texto-de-verificacion",
};
const EXISTING_EMAIL = {
  html: "<p>Contenido-html-de-cuenta-existente</p>",
  subject: "Asunto-de-cuenta-existente",
  text: "Contenido-texto-de-cuenta-existente",
};
const CONSOLE_METHODS = ["debug", "error", "info", "log", "trace", "warn"] as const;

type ConsoleMethod = (typeof CONSOLE_METHODS)[number];

let consoleSpies: Record<ConsoleMethod, MockInstance>;

function toLoggedText(value: unknown): string {
  if (value instanceof Error) {
    return [value.name, value.message, value.stack ?? "", toLoggedText(value.cause)].join(" ");
  }
  if (typeof value === "string") {
    return value;
  }
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

function allLoggedText() {
  return CONSOLE_METHODS.flatMap((method) => consoleSpies[method].mock.calls.flat().map(toLoggedText)).join("\n");
}

function totalConsoleCalls() {
  return CONSOLE_METHODS.reduce((total, method) => total + consoleSpies[method].mock.calls.length, 0);
}

/** One console.error call, exactly the prefix and the error, and nothing else written anywhere. */
function expectOneFailureLog(prefix: string, error: unknown) {
  expect(consoleSpies.error.mock.calls).toEqual([[prefix, error]]);
  expect(totalConsoleCalls()).toBe(1);
}

/** One Sentry report: the error itself, tagged with the prefix, and no other data. */
function expectOneReport(prefix: string, error: unknown) {
  expect(captureException.mock.calls).toEqual([[error, { tags: { where: prefix } }]]);
}

function expectNothingSensitiveLogged(...secrets: string[]) {
  const logged = allLoggedText();
  for (const secret of [ADDRESS, ...secrets]) {
    expect(logged).not.toContain(secret);
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  captureException.mockReset();
  toEmailVerificationEmail.mockReset().mockResolvedValue(VERIFY_EMAIL);
  toExistingAccountEmail.mockReset().mockResolvedValue(EXISTING_EMAIL);
  sendEmail.mockReset().mockResolvedValue(undefined);
  consoleSpies = {} as Record<ConsoleMethod, MockInstance>;
  for (const method of CONSOLE_METHODS) {
    consoleSpies[method] = vi.spyOn(console, method).mockImplementation(() => {});
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

const GREETINGS: Array<[string, unknown, string]> = [
  ["a non-empty username", "anita", "anita"],
  ["no username", undefined, NAME],
  ["a null username", null, NAME],
  ["an empty username", "", NAME],
  ["a numeric username", 42, NAME],
  ["an object as username", { value: "anita" }, NAME],
  ["a boolean username", true, NAME],
];

describe("sendVerificationEmail", () => {
  const PREFIX = "[sendVerificationEmail] failed";
  const sensitive = [VERIFY_URL, TOKEN, VERIFY_EMAIL.html, VERIFY_EMAIL.subject, VERIFY_EMAIL.text];

  describe("on success", () => {
    it.each(GREETINGS)("greets the user, with %s, by the right name", async (_label, username, expected) => {
      await sendVerificationEmail({ url: VERIFY_URL, user: { ...USER, username } });

      expect(toEmailVerificationEmail.mock.calls).toEqual([[{ url: VERIFY_URL, username: expected }]]);
    });

    it("never hands the address to the template", async () => {
      await sendVerificationEmail({ url: VERIFY_URL, user: USER });

      expect(JSON.stringify(toEmailVerificationEmail.mock.calls)).not.toContain(ADDRESS);
    });

    it("sends exactly the template's html, subject and text to the user's address", async () => {
      await sendVerificationEmail({ url: VERIFY_URL, user: { ...USER, username: "anita" } });

      expect(sendEmail.mock.calls).toEqual([[{ ...VERIFY_EMAIL, to: ADDRESS }]]);
      expect(Object.keys(sendEmail.mock.calls[0][0]).toSorted()).toEqual(["html", "subject", "text", "to"]);
    });

    it("waits for the send before resolving", async () => {
      let finishSend: () => void = () => {};
      sendEmail.mockReturnValue(
        new Promise<void>((resolve) => {
          finishSend = resolve;
        }),
      );
      let settled = false;

      const pending = sendVerificationEmail({ url: VERIFY_URL, user: USER }).then(() => {
        settled = true;
      });
      for (let i = 0; i < 5; i++) {
        await Promise.resolve();
      }

      expect(settled).toBe(false);
      finishSend();
      await pending;
      expect(settled).toBe(true);
    });

    it("resolves undefined and logs nothing", async () => {
      await expect(sendVerificationEmail({ url: VERIFY_URL, user: USER })).resolves.toBeUndefined();

      expect(totalConsoleCalls()).toBe(0);
    });

    it("reports nothing to Sentry", async () => {
      await sendVerificationEmail({ url: VERIFY_URL, user: USER });

      expect(captureException).not.toHaveBeenCalled();
    });

    it("sends no existing-account email", async () => {
      await sendVerificationEmail({ url: VERIFY_URL, user: USER });

      expect(toExistingAccountEmail).not.toHaveBeenCalled();
    });
  });

  describe.each<[string, () => void, unknown]>([
    [
      "the send rejects",
      () => sendEmail.mockRejectedValue(new Error("Resend unavailable")),
      new Error("Resend unavailable"),
    ],
    ["the send rejects with a string", () => sendEmail.mockRejectedValue("timeout"), "timeout"],
    [
      "the send throws synchronously",
      () =>
        sendEmail.mockImplementation(() => {
          throw new Error("missing RESEND_API_KEY");
        }),
      new Error("missing RESEND_API_KEY"),
    ],
    [
      "the template rejects",
      () => toEmailVerificationEmail.mockRejectedValue(new Error("template broke")),
      new Error("template broke"),
    ],
    [
      "the template throws synchronously",
      () =>
        toEmailVerificationEmail.mockImplementation(() => {
          throw new Error("template broke");
        }),
      new Error("template broke"),
    ],
  ])("when %s", (label, arrange, expectedError) => {
    beforeEach(() => {
      arrange();
    });

    it("resolves undefined instead of failing", async () => {
      await expect(sendVerificationEmail({ url: VERIFY_URL, user: USER })).resolves.toBeUndefined();
    });

    it("logs the error once, with the exact prefix", async () => {
      await sendVerificationEmail({ url: VERIFY_URL, user: USER });

      expectOneFailureLog(PREFIX, expectedError);
    });

    it("reports the error to Sentry once, tagged with the exact prefix", async () => {
      await sendVerificationEmail({ url: VERIFY_URL, user: USER });

      expectOneReport(PREFIX, expectedError);
    });

    it("logs neither the url, nor the token, nor the address, nor the content", async () => {
      await sendVerificationEmail({ url: VERIFY_URL, user: USER });

      expectNothingSensitiveLogged(...sensitive);
    });

    if (label.startsWith("the template")) {
      it("sends nothing", async () => {
        await sendVerificationEmail({ url: VERIFY_URL, user: USER });

        expect(sendEmail).not.toHaveBeenCalled();
      });
    }
  });
});

describe("sendExistingAccountEmail", () => {
  const PREFIX = "[sendExistingAccountEmail] failed";
  const sensitive = [EXISTING_EMAIL.html, EXISTING_EMAIL.subject, EXISTING_EMAIL.text];

  describe("on success", () => {
    it.each(GREETINGS)("greets the user, with %s, by the right name", async (_label, username, expected) => {
      await sendExistingAccountEmail({ appUrl: APP_URL, user: { ...USER, username } });

      expect(toExistingAccountEmail.mock.calls).toEqual([[{ appUrl: APP_URL, username: expected }]]);
    });

    it("never hands the address to the template", async () => {
      await sendExistingAccountEmail({ appUrl: APP_URL, user: USER });

      expect(JSON.stringify(toExistingAccountEmail.mock.calls)).not.toContain(ADDRESS);
    });

    it("sends exactly the template's html, subject and text to the user's address", async () => {
      await sendExistingAccountEmail({ appUrl: APP_URL, user: { ...USER, username: "anita" } });

      expect(sendEmail.mock.calls).toEqual([[{ ...EXISTING_EMAIL, to: ADDRESS }]]);
      expect(Object.keys(sendEmail.mock.calls[0][0]).toSorted()).toEqual(["html", "subject", "text", "to"]);
    });

    it("resolves undefined and logs nothing", async () => {
      await expect(sendExistingAccountEmail({ appUrl: APP_URL, user: USER })).resolves.toBeUndefined();

      expect(totalConsoleCalls()).toBe(0);
    });

    it("reports nothing to Sentry", async () => {
      await sendExistingAccountEmail({ appUrl: APP_URL, user: USER });

      expect(captureException).not.toHaveBeenCalled();
    });

    it("sends no verification email", async () => {
      await sendExistingAccountEmail({ appUrl: APP_URL, user: USER });

      expect(toEmailVerificationEmail).not.toHaveBeenCalled();
    });
  });

  describe.each<[string, () => void, unknown]>([
    [
      "the send rejects",
      () => sendEmail.mockRejectedValue(new Error("Resend unavailable")),
      new Error("Resend unavailable"),
    ],
    ["the send rejects with a string", () => sendEmail.mockRejectedValue("timeout"), "timeout"],
    [
      "the send throws synchronously",
      () =>
        sendEmail.mockImplementation(() => {
          throw new Error("missing RESEND_API_KEY");
        }),
      new Error("missing RESEND_API_KEY"),
    ],
    [
      "the template rejects",
      () => toExistingAccountEmail.mockRejectedValue(new Error("template broke")),
      new Error("template broke"),
    ],
  ])("when %s", (label, arrange, expectedError) => {
    beforeEach(() => {
      arrange();
    });

    it("resolves undefined instead of failing", async () => {
      await expect(sendExistingAccountEmail({ appUrl: APP_URL, user: USER })).resolves.toBeUndefined();
    });

    it("logs the error once, with the exact prefix", async () => {
      await sendExistingAccountEmail({ appUrl: APP_URL, user: USER });

      expectOneFailureLog(PREFIX, expectedError);
    });

    it("reports the error to Sentry once, tagged with the exact prefix", async () => {
      await sendExistingAccountEmail({ appUrl: APP_URL, user: USER });

      expectOneReport(PREFIX, expectedError);
    });

    it("logs neither the address nor the content", async () => {
      await sendExistingAccountEmail({ appUrl: APP_URL, user: USER });

      expectNothingSensitiveLogged(...sensitive);
    });

    if (label.startsWith("the template")) {
      it("sends nothing", async () => {
        await sendExistingAccountEmail({ appUrl: APP_URL, user: USER });

        expect(sendEmail).not.toHaveBeenCalled();
      });
    }
  });
});
