import { APIError } from "better-auth/api";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";
import { z } from "zod";

import type { ResendVerificationActionResponse } from "@/lib/types";

import {
  requestPasswordResetAction,
  resendVerificationEmailAction,
  resetPasswordAction,
  signin,
  signup,
  updateUserProfile,
} from "@/app/actions/authActions";
import { Prisma } from "@/generated/prisma/client";
import { auth } from "@/lib/auth";
import { deleteAsset, uploadImage } from "@/lib/cloudinary";
import { editUser, isUsernameTaken, requireSession } from "@/lib/dal";
import { RateLimitError, UnauthenticatedError } from "@/lib/errors";
import { resetPasswordFormSchema } from "@/lib/schemas/auth";
import { assertWithinRateLimit, getClientIP, getRateLimitRemaining } from "@/lib/services/rate-limit-service";
import { createUser } from "@/lib/services/user-service";
import {
  readVerificationPending,
  type VerificationPending,
  writeVerificationPending,
} from "@/lib/verification-pending";

const { captureException, flush } = vi.hoisted(() => ({
  captureException: vi.fn(),
  flush: vi.fn().mockResolvedValue(true),
}));

vi.mock("@sentry/nextjs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@sentry/nextjs")>()),
  captureException,
  flush,
}));
vi.mock("@/lib/services/rate-limit-service", () => ({
  assertWithinRateLimit: vi.fn(),
  getClientIP: vi.fn(),
  getRateLimitRemaining: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({
  auth: {
    api: {
      changePassword: vi.fn(),
      getSession: vi.fn().mockResolvedValue(null),
      requestPasswordReset: vi.fn(),
      resetPassword: vi.fn(),
      sendVerificationEmail: vi.fn(),
      signInEmail: vi.fn(),
      signOut: vi.fn(),
      signUpEmail: vi.fn(),
    },
  },
}));
// The cookie is read and written through these two; the pure helpers of the module stay real.
vi.mock("@/lib/verification-pending", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/verification-pending")>()),
  readVerificationPending: vi.fn(),
  writeVerificationPending: vi.fn(),
}));
vi.mock("@/lib/services/user-service", () => ({ createUser: vi.fn() }));
vi.mock("@/lib/cloudinary", () => ({ deleteAsset: vi.fn(), uploadImage: vi.fn() }));
vi.mock("@/lib/dal", () => ({
  changeUserRole: vi.fn(),
  consumeRateLimit: vi.fn(),
  editUser: vi.fn(),
  isUsernameTaken: vi.fn(),
  requireRole: vi.fn(),
  requireSession: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("next/navigation", () => ({
  // Like Next.js: redirect never returns, it throws an error the framework recognises.
  redirect: vi.fn((url: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { digest: `NEXT_REDIRECT;replace;${url};307;` });
  }),
}));
vi.mock("next/headers", () => ({
  cookies: vi.fn().mockResolvedValue({ get: () => undefined, getAll: () => [], has: () => false }),
  headers: vi.fn().mockResolvedValue(new Headers()),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const TOO_MANY = "Demasiados intentos. Espera unos minutos y vuelve a intentarlo.";
const TOO_MANY_HOUR = "Demasiados intentos. Vuelve a intentarlo dentro de una hora.";
const WRONG_CREDENTIALS = "Usuario o contraseña incorrectos";
const SIGNIN_FAILED = "No se pudo iniciar sesión. Inténtalo de nuevo.";
const SIGNUP_FAILED = "No se pudo crear la cuenta. Inténtalo de nuevo.";
// Gone with the /check-email page: neither may come back in any answer.
const OLD_SIGNUP_SENT = "Te hemos enviado un correo para confirmar tu email";
const OLD_EMAIL_NOT_VERIFIED = "Todavía no has confirmado tu email";
const VERIFY_CALLBACK_URL = "/sign-in?email-verified=ok";
const CHECK_EMAIL = "/check-email";
const NOW = Date.UTC(2026, 10, 29, 10, 0, 0);
const HOUR_MS = 60 * 60 * 1000;

// What the rate limiter throws when it cannot decide: no secret, or the database is down.
const LIMITER_FAILURES: Array<[string, Error]> = [
  ["the secret is missing", new Error("BETTER_AUTH_SECRET is not set")],
  ["the database fails", new Error("Can't reach database server")],
];
const EMAIL = "ana@example.com";
const IP = "203.0.113.7";
/** What toNewVerificationPending gives for EMAIL at NOW. */
const NEW_PENDING: VerificationPending = { email: EMAIL, expiresAt: NOW + HOUR_MS, resends: 0, sentAt: NOW };

function signinForm(email = EMAIL, password = "Contraseña1!") {
  const formData = new FormData();
  formData.append("email", email);
  formData.append("password", password);
  return formData;
}

function signupForm(fields: Partial<Record<"email" | "password" | "passwordConfirmation" | "username", string>> = {}) {
  const formData = new FormData();
  const values = {
    email: EMAIL,
    password: "Secreto123!",
    passwordConfirmation: "Secreto123!",
    username: "Ana",
    ...fields,
  };
  for (const [key, value] of Object.entries(values)) {
    formData.append(key, value);
  }
  return formData;
}

/** Everything handed to console.warn and console.error, rendered the way a log line would show it. */
function loggedText(...spies: Array<{ mock: { calls: unknown[][] } }>) {
  return spies
    .flatMap((spy) => spy.mock.calls.flat())
    .map((arg) => (typeof arg === "string" ? arg : inspect(arg, { depth: 10 })))
    .join("\n");
}

let warn: MockInstance<typeof console.warn>;
let error: MockInstance<typeof console.error>;

/** The redirect's own error, as Next.js would receive it: its digest names the target. */
function expectRedirectTo(thrown: unknown, url: string) {
  expect(thrown).toMatchObject({ digest: expect.stringContaining(`;${url};`), message: "NEXT_REDIRECT" });
}

beforeEach(() => {
  vi.clearAllMocks();
  // Only Date is frozen: the pending verification is stamped with Date.now().
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  error = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(getClientIP).mockResolvedValue(IP);
  vi.mocked(assertWithinRateLimit).mockResolvedValue(undefined);
  // No rule left to bound it: the cookie's own count decides, as before the server's budget was read.
  vi.mocked(getRateLimitRemaining).mockResolvedValue(Number.POSITIVE_INFINITY);
  vi.mocked(readVerificationPending).mockResolvedValue(undefined);
  vi.mocked(writeVerificationPending).mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  warn.mockRestore();
  error.mockRestore();
});

describe("signin", () => {
  it("checks the signin rate limit with the form's email and the client ip", async () => {
    vi.mocked(auth.api.signInEmail).mockResolvedValue({} as never);

    await signin(null, signinForm()).catch(() => undefined);

    expect(getClientIP).toHaveBeenCalled();
    expect(assertWithinRateLimit).toHaveBeenCalledOnce();
    expect(assertWithinRateLimit).toHaveBeenCalledWith("signin", { email: EMAIL, ip: IP });
  });

  it("checks the rate limit before asking better-auth to sign in", async () => {
    vi.mocked(auth.api.signInEmail).mockResolvedValue({} as never);

    await signin(null, signinForm()).catch(() => undefined);

    expect(auth.api.signInEmail).toHaveBeenCalledOnce();
    expect(vi.mocked(assertWithinRateLimit).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(auth.api.signInEmail).mock.invocationCallOrder[0],
    );
  });

  it("passes the ip as null when the request has none", async () => {
    vi.mocked(getClientIP).mockResolvedValue(null);
    vi.mocked(auth.api.signInEmail).mockResolvedValue({} as never);

    await signin(null, signinForm()).catch(() => undefined);

    expect(assertWithinRateLimit).toHaveBeenCalledWith("signin", { email: EMAIL, ip: null });
  });

  it("refuses a rate-limited attempt without signing in or redirecting", async () => {
    vi.mocked(assertWithinRateLimit).mockRejectedValue(new RateLimitError(TOO_MANY));

    const result = await signin(null, signinForm());

    expect(result).toEqual({
      errors: { password: [TOO_MANY] },
      inputs: { email: EMAIL },
      message: TOO_MANY,
      success: false,
    });
    expect(auth.api.signInEmail).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
    expect(writeVerificationPending).not.toHaveBeenCalled();
  });

  it("answers with the message the rate limiter threw", async () => {
    const thrown = "Mensaje de prueba del limitador";
    vi.mocked(assertWithinRateLimit).mockRejectedValue(new RateLimitError(thrown));

    const result = await signin(null, signinForm());

    expect(result).toEqual({
      errors: { password: [thrown] },
      inputs: { email: EMAIL },
      message: thrown,
      success: false,
    });
  });

  it("keeps the email and the ip out of the logs when an attempt is rate-limited", async () => {
    vi.mocked(assertWithinRateLimit).mockRejectedValue(new RateLimitError(TOO_MANY));

    await signin(null, signinForm());

    const logged = loggedText(warn, error);
    expect(logged).not.toContain(EMAIL);
    expect(logged).not.toContain(IP);
  });

  describe.each(LIMITER_FAILURES)("when the rate limiter fails because %s", (_reason, failure) => {
    beforeEach(() => {
      vi.mocked(assertWithinRateLimit).mockRejectedValue(failure);
    });

    it("fails closed: never asks better-auth, never redirects, answers the generic message", async () => {
      const result = await signin(null, signinForm());

      expect(result).toEqual({
        errors: { password: [SIGNIN_FAILED] },
        inputs: { email: EMAIL },
        message: SIGNIN_FAILED,
        success: false,
      });
      expect(auth.api.signInEmail).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();
    });

    it("reports the failure to Sentry as the rate limit check failing", async () => {
      await signin(null, signinForm());

      expect(captureException.mock.calls).toEqual([[failure, { tags: { where: "[signin] rate limit check failed" } }]]);
    });

    it("logs the failure with console.error, without the email or the ip", async () => {
      await signin(null, signinForm());

      expect(error).toHaveBeenCalled();
      const logged = loggedText(warn, error);
      expect(logged).not.toContain(EMAIL);
      expect(logged).not.toContain(IP);
    });
  });

  it("answers wrong credentials as before", async () => {
    vi.mocked(auth.api.signInEmail).mockRejectedValue(
      new APIError("UNAUTHORIZED", { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" }),
    );

    const result = await signin(null, signinForm());

    expect(result).toEqual({
      errors: { password: [WRONG_CREDENTIALS] },
      inputs: { email: EMAIL },
      message: WRONG_CREDENTIALS,
      success: false,
    });
    expect(redirect).not.toHaveBeenCalled();
    expect(writeVerificationPending).not.toHaveBeenCalled();
  });

  describe.each<[string, APIError]>([
    [
      "INVALID_EMAIL_OR_PASSWORD",
      new APIError("UNAUTHORIZED", { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" }),
    ],
    ["INVALID_EMAIL", new APIError("BAD_REQUEST", { code: "INVALID_EMAIL", message: "Invalid email" })],
    ["PASSWORD_TOO_LONG", new APIError("BAD_REQUEST", { code: "PASSWORD_TOO_LONG", message: "Password too long" })],
  ])("when better-auth rejects the attempt with a 4xx %s", (code, rejection) => {
    beforeEach(() => {
      vi.mocked(auth.api.signInEmail).mockRejectedValue(rejection);
    });

    it("logs it as an expected rejection with console.warn and its code, not console.error", async () => {
      await signin(null, signinForm());

      expect(warn.mock.calls).toStrictEqual([[`[signin] rejected: ${code}`]]);
      expect(error).not.toHaveBeenCalled();
    });

    it("reports nothing to Sentry", async () => {
      await signin(null, signinForm());

      expect(captureException).not.toHaveBeenCalled();
    });

    it("never redirects and keeps the email and the ip out of the logs", async () => {
      const result = await signin(null, signinForm());

      expect(result.success).toBe(false);
      expect(redirect).not.toHaveBeenCalled();
      const logged = loggedText(warn, error);
      expect(logged).not.toContain(EMAIL);
      expect(logged).not.toContain(IP);
    });
  });

  describe.each<[string, unknown]>([
    ["a 5xx better-auth error", new APIError("INTERNAL_SERVER_ERROR", { message: "Something went wrong" })],
    [
      "a 5xx better-auth error that carries a code",
      new APIError("INTERNAL_SERVER_ERROR", { code: "FAILED_TO_CREATE_SESSION", message: "Failed to create session" }),
    ],
    ["an unexpected error", new Error("Can't reach database server")],
    [
      "an error that is not an APIError but carries the wrong-credentials code",
      Object.assign(new Error("Invalid email or password"), { body: { code: "INVALID_EMAIL_OR_PASSWORD" } }),
    ],
  ])("when signing in fails with %s", (_reason, failure) => {
    beforeEach(() => {
      vi.mocked(auth.api.signInEmail).mockRejectedValue(failure);
    });

    it("logs it with console.error and the exact prefix, and no rejection warning", async () => {
      await signin(null, signinForm());

      expect(error.mock.calls).toStrictEqual([["[signin] unexpected error", failure]]);
      expect(warn).not.toHaveBeenCalled();
    });

    it("reports it to Sentry, tagged with the exact prefix", async () => {
      await signin(null, signinForm());

      expect(captureException.mock.calls).toEqual([[failure, { tags: { where: "[signin] unexpected error" } }]]);
    });

    it("never redirects", async () => {
      const result = await signin(null, signinForm());

      expect(result.success).toBe(false);
      expect(redirect).not.toHaveBeenCalled();
    });
  });

  it("keeps the email and the ip out of the logs on wrong credentials", async () => {
    vi.mocked(auth.api.signInEmail).mockRejectedValue(
      new APIError("UNAUTHORIZED", { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" }),
    );

    await signin(null, signinForm());

    const logged = loggedText(warn, error);
    expect(logged).not.toContain(EMAIL);
    expect(logged).not.toContain(IP);
  });

  it("asks better-auth with the request's own headers and the verification callback", async () => {
    const requestHeaders = new Headers({ host: "staging-adviente.vercel.app", "x-test": "request-headers" });
    vi.mocked(headers).mockResolvedValueOnce(requestHeaders as Awaited<ReturnType<typeof headers>>);
    vi.mocked(auth.api.signInEmail).mockResolvedValue({} as never);

    await signin(null, signinForm()).catch(() => undefined);

    expect(auth.api.signInEmail).toHaveBeenCalledOnce();
    const [argument] = vi.mocked(auth.api.signInEmail).mock.calls[0];
    expect(argument?.body).toEqual(
      expect.objectContaining({ callbackURL: VERIFY_CALLBACK_URL, email: EMAIL, password: "Contraseña1!" }),
    );
    expect(argument?.headers).toBe(requestHeaders);
  });

  describe("when the account has not confirmed its email", () => {
    beforeEach(() => {
      vi.mocked(auth.api.signInEmail).mockRejectedValue(
        new APIError("FORBIDDEN", { code: "EMAIL_NOT_VERIFIED", message: "Email not verified" }),
      );
    });

    it("remembers the email in a new pending verification cookie", async () => {
      await signin(null, signinForm()).catch(() => undefined);

      expect(vi.mocked(writeVerificationPending).mock.calls).toStrictEqual([[NEW_PENDING, NOW]]);
    });

    it("keeps the email in the cookie in lower case, whatever case it was typed in", async () => {
      await signin(null, signinForm("Ana@Example.COM")).catch(() => undefined);

      expect(writeVerificationPending).toHaveBeenCalledOnce();
      expect(vi.mocked(writeVerificationPending).mock.calls[0][0]).toStrictEqual(NEW_PENDING);
    });

    it("redirects to exactly /check-email, letting the redirect's own error reach Next.js", async () => {
      const thrown = await signin(null, signinForm()).then(
        () => undefined,
        (reason: unknown) => reason,
      );

      expectRedirectTo(thrown, CHECK_EMAIL);
      expect(vi.mocked(redirect).mock.calls).toStrictEqual([[CHECK_EMAIL]]);
    });

    it("writes the cookie before redirecting", async () => {
      await signin(null, signinForm()).catch(() => undefined);

      expect(writeVerificationPending).toHaveBeenCalledOnce();
      expect(redirect).toHaveBeenCalledOnce();
      expect(vi.mocked(writeVerificationPending).mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(redirect).mock.invocationCallOrder[0],
      );
    });

    it("logs it as an expected rejection with console.warn, not console.error", async () => {
      await signin(null, signinForm()).catch(() => undefined);

      expect(warn.mock.calls).toStrictEqual([["[signin] rejected: email not verified"]]);
      expect(error).not.toHaveBeenCalled();
      expect(captureException).not.toHaveBeenCalled();
    });

    it("keeps the email and the ip out of the logs", async () => {
      await signin(null, signinForm()).catch(() => undefined);

      const logged = loggedText(warn, error);
      expect(logged).not.toContain(EMAIL);
      expect(logged).not.toContain(IP);
    });

    describe("when the cookie cannot be written", () => {
      const failure = new Error("cookie store unavailable");

      beforeEach(() => {
        vi.mocked(writeVerificationPending).mockRejectedValue(failure);
      });

      it("answers the generic sign-in error on the password field, never the old message, and never redirects", async () => {
        const result = await signin(null, signinForm());

        expect(result).toEqual({
          errors: { password: [SIGNIN_FAILED] },
          inputs: { email: EMAIL },
          message: SIGNIN_FAILED,
          success: false,
        });
        expect(JSON.stringify(result)).not.toContain(OLD_EMAIL_NOT_VERIFIED);
        expect(redirect).not.toHaveBeenCalled();
      });

      it("logs the failure with console.error and the exact prefix", async () => {
        await signin(null, signinForm());

        expect(error).toHaveBeenCalledWith("[signin] could not save the pending verification", failure);
      });

      it("reports the failure to Sentry, tagged with the exact prefix", async () => {
        await signin(null, signinForm());

        expect(captureException).toHaveBeenCalledWith(failure, {
          tags: { where: "[signin] could not save the pending verification" },
        });
      });

      it("keeps the email and the ip out of the logs", async () => {
        await signin(null, signinForm());

        const logged = loggedText(warn, error);
        expect(logged).not.toContain(EMAIL);
        expect(logged).not.toContain(IP);
      });
    });
  });

  it("answers an unknown email exactly like a wrong password", async () => {
    vi.mocked(auth.api.signInEmail).mockRejectedValue(
      new APIError("UNAUTHORIZED", { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" }),
    );

    const result = await signin(null, signinForm("nadie@example.com"));

    expect(result).toEqual({
      errors: { password: [WRONG_CREDENTIALS] },
      inputs: { email: "nadie@example.com" },
      message: WRONG_CREDENTIALS,
      success: false,
    });
  });

  it("signs in with the form's email and password and redirects home", async () => {
    vi.mocked(auth.api.signInEmail).mockResolvedValue({} as never);

    await expect(signin(null, signinForm(EMAIL, "Contraseña1!"))).rejects.toThrow("NEXT_REDIRECT");

    expect(auth.api.signInEmail).toHaveBeenCalledWith(
      expect.objectContaining({ body: expect.objectContaining({ email: EMAIL, password: "Contraseña1!" }) }),
    );
    expect(redirect).toHaveBeenCalledWith("/");
    expect(writeVerificationPending).not.toHaveBeenCalled();
  });

  describe("sends back the email exactly as typed on every failure, never the password", () => {
    // Spaces and case kept: the form refills the field with it, so it must be what the user typed.
    const TYPED_EMAIL = "  Ana@Example.COM ";
    const TYPED_PASSWORD = "Clave-Muy-Secreta-77";

    const FAILURES: Array<[string, () => void]> = [
      [
        "the attempt is rate-limited",
        () => vi.mocked(assertWithinRateLimit).mockRejectedValue(new RateLimitError(TOO_MANY)),
      ],
      ...LIMITER_FAILURES.map(([reason, failure]): [string, () => void] => [
        `the rate limiter fails because ${reason}`,
        () => vi.mocked(assertWithinRateLimit).mockRejectedValue(failure),
      ]),
      [
        "the pending verification cookie cannot be written",
        () => {
          vi.mocked(auth.api.signInEmail).mockRejectedValue(
            new APIError("FORBIDDEN", { code: "EMAIL_NOT_VERIFIED", message: "Email not verified" }),
          );
          vi.mocked(writeVerificationPending).mockRejectedValue(new Error("cookie store unavailable"));
        },
      ],
      [
        "the credentials are wrong",
        () =>
          vi
            .mocked(auth.api.signInEmail)
            .mockRejectedValue(
              new APIError("UNAUTHORIZED", { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" }),
            ),
      ],
      [
        "better-auth refuses with any other error",
        () =>
          vi
            .mocked(auth.api.signInEmail)
            .mockRejectedValue(new APIError("INTERNAL_SERVER_ERROR", { message: "Something went wrong" })),
      ],
    ];

    it.each(FAILURES)("when %s", async (_case, arrange) => {
      arrange();

      const result = await signin(null, signinForm(TYPED_EMAIL, TYPED_PASSWORD));

      expect(result.success).toBe(false);
      expect(result.inputs).toStrictEqual({ email: TYPED_EMAIL });
      expect(JSON.stringify(result)).not.toContain(TYPED_PASSWORD);
      expect(redirect).not.toHaveBeenCalled();
    });
  });
});

describe("signup", () => {
  type CreatedUser = Awaited<ReturnType<typeof createUser>>;
  /** What signupForm() types in the two fields the form refills; never the passwords. */
  const TYPED_INPUTS = { email: EMAIL, username: "Ana" };

  function avatarFile() {
    return new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], "avatar.png", {
      type: "image/png",
    });
  }

  beforeEach(() => {
    vi.mocked(createUser).mockResolvedValue({ id: "new-user-id" } as unknown as CreatedUser);
    vi.mocked(isUsernameTaken).mockResolvedValue(false);
  });

  it("answers an invalid form with the validation errors and consumes no rate limit", async () => {
    const result = await signup(null, signupForm({ password: "corta", passwordConfirmation: "Otra123!" }));

    expect(result.success).toBe(false);
    expect(result.message).toBe("Hay errores en el formulario");
    expect(result.errors?.properties).toBeDefined();
    expect(getClientIP).not.toHaveBeenCalled();
    expect(assertWithinRateLimit).not.toHaveBeenCalled();
    expect(createUser).not.toHaveBeenCalled();
  });

  describe("sends back only the email and the username of an invalid form, as typed", () => {
    const WEAK = "corta#Zq";
    const STRONG = "Secreto123!Largo";
    const OTHER = "Distinto456!Largo";

    it.each<[string, Partial<Record<"email" | "password" | "passwordConfirmation" | "username", string>>]>([
      [
        "a weak password",
        { email: "  Ana@Example.COM ", password: WEAK, passwordConfirmation: WEAK, username: " Ana " },
      ],
      ["a confirmation that does not match", { password: STRONG, passwordConfirmation: OTHER, username: "  Ana  " }],
      ["a malformed email", { email: " ana.sin.arroba ", password: STRONG, passwordConfirmation: STRONG }],
      ["a username too short", { password: STRONG, passwordConfirmation: STRONG, username: " A " }],
    ])("with %s", async (_reason, fields) => {
      const form = signupForm(fields);

      const result = await signup(null, form);

      expect(result.success).toBe(false);
      expect(result.inputs).toStrictEqual({ email: form.get("email"), username: form.get("username") });
      const answered = JSON.stringify(result);
      for (const password of [form.get("password"), form.get("passwordConfirmation")] as string[]) {
        expect(answered).not.toContain(password);
        expect(answered).not.toContain(password.trim());
      }
      expect(createUser).not.toHaveBeenCalled();
    });
  });

  describe("sends back the email and the username exactly as typed when a valid form fails, never the passwords", () => {
    // Spaces and case kept: the form refills the fields with them, so they must be what the user typed.
    const TYPED_EMAIL = "  Ana@Example.COM ";
    const TYPED_USERNAME = "  Ana ";
    const TYPED_PASSWORD = "Clave-Muy-Secreta-77";

    const FAILURES: Array<[string, () => void]> = [
      [
        "the ip is over its limit",
        () => vi.mocked(assertWithinRateLimit).mockRejectedValueOnce(new RateLimitError(TOO_MANY_HOUR)),
      ],
      [
        "the email is over its limit",
        () =>
          vi
            .mocked(assertWithinRateLimit)
            .mockResolvedValueOnce(undefined)
            .mockRejectedValueOnce(new RateLimitError(TOO_MANY_HOUR)),
      ],
      ...LIMITER_FAILURES.map(([reason, failure]): [string, () => void] => [
        `the rate limiter fails because ${reason}`,
        () => vi.mocked(assertWithinRateLimit).mockRejectedValue(failure),
      ]),
      [
        "the username check fails",
        () => vi.mocked(isUsernameTaken).mockRejectedValue(new Error("Can't reach database server")),
      ],
      [
        "better-auth refuses to create the account",
        () =>
          vi
            .mocked(createUser)
            .mockRejectedValue(new APIError("UNPROCESSABLE_ENTITY", { code: "FAILED_TO_CREATE_USER" })),
      ],
      [
        "creating the account fails unexpectedly",
        () => vi.mocked(createUser).mockRejectedValue(new Error("Can't reach database server")),
      ],
      [
        "the pending verification cookie cannot be written",
        () => vi.mocked(writeVerificationPending).mockRejectedValue(new Error("cookie store unavailable")),
      ],
    ];

    it.each(FAILURES)("when %s", async (_case, arrange) => {
      arrange();
      const form = signupForm({
        email: TYPED_EMAIL,
        password: TYPED_PASSWORD,
        passwordConfirmation: TYPED_PASSWORD,
        username: TYPED_USERNAME,
      });

      const result = await signup(null, form);

      expect(result.success).toBe(false);
      expect(result.inputs).toStrictEqual({ email: TYPED_EMAIL, username: TYPED_USERNAME });
      expect(JSON.stringify(result)).not.toContain(TYPED_PASSWORD);
      expect(result).not.toHaveProperty("inputs.password");
      expect(result).not.toHaveProperty("inputs.passwordConfirmation");
      expect(redirect).not.toHaveBeenCalled();
    });
  });

  describe("the rate limit, in two checks around the username", () => {
    it("checks the ip alone first and the email alone afterwards, each once", async () => {
      await signup(null, signupForm()).catch(() => undefined);

      expect(getClientIP).toHaveBeenCalled();
      expect(vi.mocked(assertWithinRateLimit).mock.calls).toStrictEqual([
        ["signup", { ip: IP }],
        ["signup", { email: EMAIL }],
      ]);
    });

    it("checks the email as the form schema leaves it", async () => {
      await signup(null, signupForm({ email: `  ${EMAIL}  ` })).catch(() => undefined);

      expect(vi.mocked(assertWithinRateLimit).mock.calls).toStrictEqual([
        ["signup", { ip: IP }],
        ["signup", { email: EMAIL }],
      ]);
    });

    it("passes the ip as null when the request has none", async () => {
      vi.mocked(getClientIP).mockResolvedValue(null);

      await signup(null, signupForm()).catch(() => undefined);

      expect(vi.mocked(assertWithinRateLimit).mock.calls).toStrictEqual([
        ["signup", { ip: null }],
        ["signup", { email: EMAIL }],
      ]);
    });

    it("goes ip limit, username check, email limit, then creates the account", async () => {
      await signup(null, signupForm()).catch(() => undefined);

      const [ipCheck, emailCheck] = vi.mocked(assertWithinRateLimit).mock.invocationCallOrder;
      const usernameCheck = vi.mocked(isUsernameTaken).mock.invocationCallOrder[0];
      const created = vi.mocked(createUser).mock.invocationCallOrder[0];
      expect(createUser).toHaveBeenCalledOnce();
      expect(ipCheck).toBeLessThan(usernameCheck);
      expect(usernameCheck).toBeLessThan(emailCheck);
      expect(emailCheck).toBeLessThan(created);
    });

    describe("when the ip is over its limit", () => {
      beforeEach(() => {
        vi.mocked(assertWithinRateLimit).mockRejectedValueOnce(new RateLimitError(TOO_MANY_HOUR));
      });

      it("answers the limiter's message and goes no further: no username check, no email limit, no account", async () => {
        const result = await signup(null, signupForm());

        expect(result).toEqual({
          errors: { errors: [TOO_MANY_HOUR] },
          inputs: TYPED_INPUTS,
          message: TOO_MANY_HOUR,
          success: false,
        });
        expect(vi.mocked(assertWithinRateLimit).mock.calls).toStrictEqual([["signup", { ip: IP }]]);
        expect(isUsernameTaken).not.toHaveBeenCalled();
        expect(createUser).not.toHaveBeenCalled();
        expect(writeVerificationPending).not.toHaveBeenCalled();
        expect(redirect).not.toHaveBeenCalled();
      });
    });

    describe("when the email is over its limit", () => {
      beforeEach(() => {
        vi.mocked(assertWithinRateLimit)
          .mockResolvedValueOnce(undefined)
          .mockRejectedValueOnce(new RateLimitError(TOO_MANY_HOUR));
      });

      it("answers the limiter's message after checking the username, and creates no account", async () => {
        const result = await signup(null, signupForm());

        expect(result).toEqual({
          errors: { errors: [TOO_MANY_HOUR] },
          inputs: TYPED_INPUTS,
          message: TOO_MANY_HOUR,
          success: false,
        });
        expect(vi.mocked(isUsernameTaken).mock.calls).toStrictEqual([["Ana"]]);
        expect(createUser).not.toHaveBeenCalled();
        expect(writeVerificationPending).not.toHaveBeenCalled();
        expect(redirect).not.toHaveBeenCalled();
      });

      it("keeps the email and the ip out of the logs", async () => {
        await signup(null, signupForm());

        const logged = loggedText(warn, error);
        expect(logged).not.toContain(EMAIL);
        expect(logged).not.toContain(IP);
      });
    });

    it("answers and logs a refusal of the ip and one of the email the very same way", async () => {
      vi.mocked(assertWithinRateLimit).mockRejectedValueOnce(new RateLimitError(TOO_MANY_HOUR));
      const byIp = await signup(null, signupForm());
      const ipLogs = { errors: [...error.mock.calls], warnings: [...warn.mock.calls] };
      warn.mockClear();
      error.mockClear();
      vi.mocked(assertWithinRateLimit)
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new RateLimitError(TOO_MANY_HOUR));

      const byEmail = await signup(null, signupForm());

      expect(byEmail).toStrictEqual(byIp);
      expect({ errors: error.mock.calls, warnings: warn.mock.calls }).toEqual(ipLogs);
    });

    it.each(LIMITER_FAILURES)(
      "fails closed with the generic message when the email check fails because %s",
      async (_reason, failure) => {
        vi.mocked(assertWithinRateLimit).mockResolvedValueOnce(undefined).mockRejectedValueOnce(failure);

        const result = await signup(null, signupForm());

        expect(result).toEqual({
          errors: { errors: [SIGNUP_FAILED] },
          inputs: TYPED_INPUTS,
          message: SIGNUP_FAILED,
          success: false,
        });
        expect(createUser).not.toHaveBeenCalled();
        expect(writeVerificationPending).not.toHaveBeenCalled();
        expect(redirect).not.toHaveBeenCalled();
        expect(error).toHaveBeenCalled();
        const logged = loggedText(warn, error);
        expect(logged).not.toContain(EMAIL);
        expect(logged).not.toContain(IP);
      },
    );
  });

  it("refuses a rate-limited attempt without creating the account or uploading anything", async () => {
    vi.mocked(assertWithinRateLimit).mockRejectedValue(new RateLimitError(TOO_MANY_HOUR));

    const result = await signup(null, signupForm());

    expect(result).toEqual({
      errors: { errors: [TOO_MANY_HOUR] },
      inputs: TYPED_INPUTS,
      message: TOO_MANY_HOUR,
      success: false,
    });
    expect(createUser).not.toHaveBeenCalled();
    expect(uploadImage).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
    expect(writeVerificationPending).not.toHaveBeenCalled();
  });

  it("answers with the message the rate limiter threw", async () => {
    const thrown = "Mensaje de prueba del limitador";
    vi.mocked(assertWithinRateLimit).mockRejectedValue(new RateLimitError(thrown));

    const result = await signup(null, signupForm());

    expect(result).toEqual({ errors: { errors: [thrown] }, inputs: TYPED_INPUTS, message: thrown, success: false });
  });

  it("keeps the email and the ip out of the logs when an attempt is rate-limited", async () => {
    vi.mocked(assertWithinRateLimit).mockRejectedValue(new RateLimitError(TOO_MANY_HOUR));

    await signup(null, signupForm());

    const logged = loggedText(warn, error);
    expect(logged).not.toContain(EMAIL);
    expect(logged).not.toContain(IP);
  });

  describe.each(LIMITER_FAILURES)("when the rate limiter fails because %s", (_reason, failure) => {
    beforeEach(() => {
      vi.mocked(assertWithinRateLimit).mockRejectedValue(failure);
    });

    it("fails closed: creates no account, uploads nothing, never redirects, answers the generic message", async () => {
      const result = await signup(null, signupForm());

      expect(result).toEqual({
        errors: { errors: [SIGNUP_FAILED] },
        inputs: TYPED_INPUTS,
        message: SIGNUP_FAILED,
        success: false,
      });
      expect(createUser).not.toHaveBeenCalled();
      expect(uploadImage).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();
      expect(writeVerificationPending).not.toHaveBeenCalled();
    });

    it("keeps the email and the ip out of the logs", async () => {
      await signup(null, signupForm());

      const logged = loggedText(warn, error);
      expect(logged).not.toContain(EMAIL);
      expect(logged).not.toContain(IP);
    });
  });

  it("creates the account with exactly the form's data and the request's own headers", async () => {
    const requestHeaders = new Headers({ host: "staging-adviente.vercel.app", "x-test": "request-headers" });
    vi.mocked(headers).mockResolvedValueOnce(requestHeaders as Awaited<ReturnType<typeof headers>>);

    await signup(null, signupForm()).catch(() => undefined);

    expect(createUser).toHaveBeenCalledOnce();
    const [input] = vi.mocked(createUser).mock.calls[0] as unknown as [Record<string, unknown>];
    expect(input).toEqual({ email: EMAIL, headers: requestHeaders, password: "Secreto123!", username: "Ana" });
    expect(input.headers).toBe(requestHeaders);
  });

  it("ignores an image sent with the form: uploads nothing and creates the account without one", async () => {
    const form = signupForm();
    form.append("image", avatarFile());

    await expect(signup(null, form)).rejects.toThrow("NEXT_REDIRECT");

    expect(vi.mocked(redirect).mock.calls).toStrictEqual([[CHECK_EMAIL]]);
    expect(uploadImage).not.toHaveBeenCalled();
    expect(deleteAsset).not.toHaveBeenCalled();
    expect(vi.mocked(createUser).mock.calls[0][0]).not.toHaveProperty("image");
  });

  describe("when the account is created", () => {
    it("remembers the email in a new pending verification cookie", async () => {
      await signup(null, signupForm()).catch(() => undefined);

      expect(vi.mocked(writeVerificationPending).mock.calls).toStrictEqual([[NEW_PENDING, NOW]]);
    });

    it("keeps the email in the cookie trimmed and in lower case", async () => {
      await signup(null, signupForm({ email: "  Ana@Example.COM  " })).catch(() => undefined);

      expect(writeVerificationPending).toHaveBeenCalledOnce();
      expect(vi.mocked(writeVerificationPending).mock.calls[0][0]).toStrictEqual(NEW_PENDING);
    });

    it("redirects to exactly /check-email, letting the redirect's own error reach Next.js", async () => {
      const thrown = await signup(null, signupForm()).then(
        () => undefined,
        (reason: unknown) => reason,
      );

      expectRedirectTo(thrown, CHECK_EMAIL);
      expect(vi.mocked(redirect).mock.calls).toStrictEqual([[CHECK_EMAIL]]);
    });

    it("writes the cookie once the account is created, and redirects once the cookie is written", async () => {
      await signup(null, signupForm()).catch(() => undefined);

      const written = vi.mocked(writeVerificationPending).mock.invocationCallOrder[0];
      expect(vi.mocked(createUser).mock.invocationCallOrder[0]).toBeLessThan(written);
      expect(written).toBeLessThan(vi.mocked(redirect).mock.invocationCallOrder[0]);
    });

    it("never answers success: it only redirects, and opens no session", async () => {
      const outcome = await signup(null, signupForm()).then(
        (result) => ({ result, thrown: undefined }),
        (thrown: unknown) => ({ result: undefined, thrown }),
      );

      expect(outcome.result).toBeUndefined();
      expectRedirectTo(outcome.thrown, CHECK_EMAIL);
      expect(JSON.stringify(outcome)).not.toContain(OLD_SIGNUP_SENT);
      expect(auth.api.signInEmail).not.toHaveBeenCalled();
    });

    it("treats a new email and one that already has an account the very same way", async () => {
      vi.mocked(createUser).mockResolvedValueOnce({ id: "new-user-id" } as unknown as CreatedUser);
      const fresh = await signup(null, signupForm()).catch((reason: unknown) => reason);
      // better-auth answers a duplicate email with a synthetic user it never stores.
      vi.mocked(createUser).mockResolvedValueOnce({ id: "synthetic-id" } as unknown as CreatedUser);
      const duplicate = await signup(null, signupForm()).catch((reason: unknown) => reason);

      expect(duplicate).toStrictEqual(fresh);
      expectRedirectTo(fresh, CHECK_EMAIL);
      expect(vi.mocked(redirect).mock.calls).toStrictEqual([[CHECK_EMAIL], [CHECK_EMAIL]]);
      expect(vi.mocked(writeVerificationPending).mock.calls).toStrictEqual([
        [NEW_PENDING, NOW],
        [NEW_PENDING, NOW],
      ]);
    });

    it("keeps the email and the ip out of the logs", async () => {
      await signup(null, signupForm()).catch(() => undefined);

      const logged = loggedText(warn, error);
      expect(logged).not.toContain(EMAIL);
      expect(logged).not.toContain(IP);
    });
  });

  describe("when the pending verification cookie cannot be written", () => {
    const failure = new Error("cookie store unavailable");

    beforeEach(() => {
      vi.mocked(writeVerificationPending).mockRejectedValue(failure);
    });

    it("answers the generic message and never redirects", async () => {
      const result = await signup(null, signupForm());

      expect(result).toEqual({
        errors: { errors: [SIGNUP_FAILED] },
        inputs: TYPED_INPUTS,
        message: SIGNUP_FAILED,
        success: false,
      });
      expect(redirect).not.toHaveBeenCalled();
    });

    it("logs it exactly like any other unexpected error", async () => {
      vi.mocked(createUser).mockRejectedValueOnce(failure);
      await signup(null, signupForm());
      const unexpected = { errors: [...error.mock.calls], warnings: [...warn.mock.calls] };
      warn.mockClear();
      error.mockClear();

      await signup(null, signupForm());

      expect(error).toHaveBeenCalled();
      expect({ errors: error.mock.calls, warnings: warn.mock.calls }).toEqual(unexpected);
    });

    it("keeps the email and the ip out of the logs", async () => {
      await signup(null, signupForm());

      const logged = loggedText(warn, error);
      expect(logged).not.toContain(EMAIL);
      expect(logged).not.toContain(IP);
    });
  });

  describe("when creating the account fails unexpectedly", () => {
    const failure = new Error("Can't reach database server");

    beforeEach(() => {
      vi.mocked(createUser).mockRejectedValue(failure);
    });

    it("logs it with console.error and the exact prefix", async () => {
      await signup(null, signupForm());

      expect(error).toHaveBeenCalledWith("[signup] unexpected error", failure);
    });

    it("reports it to Sentry, tagged with the exact prefix", async () => {
      await signup(null, signupForm());

      expect(captureException.mock.calls).toEqual([[failure, { tags: { where: "[signup] unexpected error" } }]]);
    });
  });

  describe.each<[string, Error]>([
    [
      "a duplicate email error, which better-auth no longer throws",
      new APIError("UNPROCESSABLE_ENTITY", {
        code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL",
        message: "User already exists. Use another email.",
      }),
    ],
    ["another better-auth error", new APIError("UNPROCESSABLE_ENTITY", { code: "FAILED_TO_CREATE_USER" })],
    ["an unexpected error", new Error("Can't reach database server")],
  ])("when creating the account fails with %s", (_reason, failure) => {
    beforeEach(() => {
      vi.mocked(createUser).mockRejectedValue(failure);
    });

    it("answers the generic message, never the old duplicate message", async () => {
      const result = await signup(null, signupForm());

      expect(result).toEqual({
        errors: { errors: [SIGNUP_FAILED] },
        inputs: TYPED_INPUTS,
        message: SIGNUP_FAILED,
        success: false,
      });
      expect(JSON.stringify(result)).not.toContain("Ya existe una cuenta");
      expect(redirect).not.toHaveBeenCalled();
      expect(writeVerificationPending).not.toHaveBeenCalled();
    });

    it("keeps the email and the ip out of the logs", async () => {
      await signup(null, signupForm());

      const logged = loggedText(warn, error);
      expect(logged).not.toContain(EMAIL);
      expect(logged).not.toContain(IP);
    });
  });

  describe("with a username that is already taken", () => {
    const USERNAME_TAKEN = "Ese nombre de usuario ya está cogido. Elige otro.";
    const USERNAME = "AnaPublica";
    /** The message shows once, under the username field, and the form gets back what was typed but the passwords. */
    function takenAnswer(email: string = EMAIL, username: string = USERNAME) {
      return {
        errors: { errors: [], properties: { username: { errors: [USERNAME_TAKEN] } } },
        inputs: { email, username },
        message: USERNAME_TAKEN,
        success: false,
      };
    }

    beforeEach(() => {
      vi.mocked(isUsernameTaken).mockResolvedValue(true);
    });

    it("answers exactly the taken-username message, on the username field only, with the email and the username", async () => {
      const result = await signup(null, signupForm({ username: USERNAME }));

      expect(result).toStrictEqual(takenAnswer());
    });

    it("sends back the email and the username as validated, never the passwords", async () => {
      const result = await signup(null, signupForm({ email: "  Ana@Example.COM  ", username: `  ${USERNAME} ` }));

      expect(result).toStrictEqual(takenAnswer("Ana@Example.COM", USERNAME));
      const answered = JSON.stringify(result);
      expect(answered).not.toContain("Secreto123!");
      expect(result).not.toHaveProperty("inputs.password");
      expect(result).not.toHaveProperty("inputs.passwordConfirmation");
    });

    it("answers a new email and a registered one the very same way, but for the email typed", async () => {
      const fresh = await signup(null, signupForm({ email: "nueva@example.com", username: USERNAME }));
      const registered = await signup(null, signupForm({ email: EMAIL, username: USERNAME }));

      expect(fresh).toStrictEqual(takenAnswer("nueva@example.com"));
      expect(registered).toStrictEqual(takenAnswer(EMAIL));
    });

    it("checks the username as the form gives it", async () => {
      await signup(null, signupForm({ username: USERNAME }));

      expect(vi.mocked(isUsernameTaken).mock.calls).toStrictEqual([[USERNAME]]);
    });

    it("creates no account, uploads nothing and never redirects", async () => {
      await signup(null, signupForm({ username: USERNAME }));

      expect(createUser).not.toHaveBeenCalled();
      expect(auth.api.signUpEmail).not.toHaveBeenCalled();
      expect(uploadImage).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();
      expect(writeVerificationPending).not.toHaveBeenCalled();
    });

    it("still consumes the ip limit first, so probing usernames costs attempts", async () => {
      await signup(null, signupForm({ username: USERNAME }));

      expect(vi.mocked(assertWithinRateLimit).mock.calls[0]).toStrictEqual(["signup", { ip: IP }]);
      expect(vi.mocked(assertWithinRateLimit).mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(isUsernameTaken).mock.invocationCallOrder[0],
      );
    });

    it("never spends the email's limit, so taken usernames cannot lock an email out", async () => {
      for (let attempt = 0; attempt < 4; attempt++) {
        await signup(null, signupForm({ username: USERNAME }));
      }

      expect(vi.mocked(assertWithinRateLimit).mock.calls).toStrictEqual(
        Array.from({ length: 4 }, () => ["signup", { ip: IP }]),
      );
      for (const [, subject] of vi.mocked(assertWithinRateLimit).mock.calls) {
        expect(subject).not.toHaveProperty("email");
      }
    });

    it("logs it as an expected rejection with console.warn, without the username or the email", async () => {
      await signup(null, signupForm({ username: USERNAME }));

      expect(warn.mock.calls).toStrictEqual([["[signup] rejected: username taken"]]);
      expect(error).not.toHaveBeenCalled();
      const logged = loggedText(warn, error);
      expect(logged).not.toContain(USERNAME);
      expect(logged).not.toContain(EMAIL);
      expect(logged).not.toContain(IP);
    });
  });

  it("never checks the username when the form is invalid or the attempt is rate-limited", async () => {
    await signup(null, signupForm({ password: "corta", passwordConfirmation: "Otra123!" }));
    vi.mocked(assertWithinRateLimit).mockRejectedValueOnce(new RateLimitError(TOO_MANY_HOUR));
    await signup(null, signupForm());

    expect(isUsernameTaken).not.toHaveBeenCalled();
    expect(createUser).not.toHaveBeenCalled();
  });

  it("checks a free username after the ip limit, before the email limit and before creating the account", async () => {
    await signup(null, signupForm()).catch(() => undefined);

    expect(vi.mocked(isUsernameTaken).mock.calls).toStrictEqual([["Ana"]]);
    const checked = vi.mocked(isUsernameTaken).mock.invocationCallOrder[0];
    const [ipCheck, emailCheck] = vi.mocked(assertWithinRateLimit).mock.invocationCallOrder;
    expect(ipCheck).toBeLessThan(checked);
    expect(checked).toBeLessThan(emailCheck);
    expect(checked).toBeLessThan(vi.mocked(createUser).mock.invocationCallOrder[0]);
  });

  it("answers the generic message and creates nothing when the username check fails", async () => {
    vi.mocked(isUsernameTaken).mockRejectedValue(new Error("Can't reach database server"));

    const result = await signup(null, signupForm());

    expect(result).toEqual({
      errors: { errors: [SIGNUP_FAILED] },
      inputs: TYPED_INPUTS,
      message: SIGNUP_FAILED,
      success: false,
    });
    expect(vi.mocked(assertWithinRateLimit).mock.calls).toStrictEqual([["signup", { ip: IP }]]);
    expect(createUser).not.toHaveBeenCalled();
    expect(writeVerificationPending).not.toHaveBeenCalled();
    const logged = loggedText(warn, error);
    expect(logged).not.toContain(EMAIL);
  });

  it("echoes only the email and the username as typed when the form is invalid, never a password", async () => {
    const result = await signup(
      null,
      signupForm({ email: EMAIL, password: "corta", passwordConfirmation: "corta", username: "Ana" }),
    );

    expect(result.success).toBe(false);
    expect(result.errors?.properties).toBeDefined();
    expect(result.inputs).toStrictEqual({ email: EMAIL, username: "Ana" });
    expect(JSON.stringify(result.inputs)).not.toContain("corta");
  });

  it("echoes the email and the username when creating the account fails unexpectedly", async () => {
    vi.mocked(createUser).mockRejectedValue(new Error("Can't reach database server"));

    const result = await signup(null, signupForm());

    expect(result.success).toBe(false);
    expect(result.inputs).toStrictEqual(TYPED_INPUTS);
  });
});

describe("requestPasswordResetAction", () => {
  const INVALID_EMAIL = "Introduce un email correcto.";
  const FORM_ERRORS = "Hay errores en el formulario";
  const RESET_FAILED = "No se pudo enviar el enlace. Inténtalo de nuevo.";
  const RESET_SENT =
    "Si existe una cuenta con ese email, te hemos enviado un enlace para elegir una contraseña nueva. Revisa también la carpeta de spam.";
  const SUCCESS = { message: RESET_SENT, success: true };
  const UNKNOWN_EMAIL = "nadie@example.com";
  const MALFORMED_EMAIL = "ana.sin.arroba.example.com";
  const PADDED_EMAIL = `  ${EMAIL}  `;
  // better-auth resolves for an unknown email too; whatever it answers, the action must not tell them apart.
  const AUTH_ANSWERS: Array<[string, unknown]> = [
    ["an account exists", { status: true }],
    [
      "no account exists",
      { message: "If this email exists in our system, check your email for the reset link", status: true },
    ],
  ];

  let log: MockInstance<typeof console.log>;
  let info: MockInstance<typeof console.info>;
  let debug: MockInstance<typeof console.debug>;

  function resetForm(email: string = EMAIL) {
    const formData = new FormData();
    formData.append("email", email);
    return formData;
  }

  /** Neither the address as typed nor trimmed shows up in anything written to the console. */
  function expectEmailNotLogged(email: string) {
    const logged = loggedText(warn, error, log, info, debug);
    expect(logged).not.toContain(email);
    expect(logged).not.toContain(email.trim());
  }

  function expectNoNavigation() {
    expect(redirect).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  }

  beforeEach(() => {
    log = vi.spyOn(console, "log").mockImplementation(() => {});
    info = vi.spyOn(console, "info").mockImplementation(() => {});
    debug = vi.spyOn(console, "debug").mockImplementation(() => {});
    vi.mocked(auth.api.requestPasswordReset).mockResolvedValue({ status: true } as never);
  });

  afterEach(() => {
    log.mockRestore();
    info.mockRestore();
    debug.mockRestore();
  });

  describe.each([
    ["a malformed email", MALFORMED_EMAIL],
    ["a blank email", ""],
    ["an email of spaces only", "   "],
  ])("with %s", (_reason, email) => {
    it("answers the field errors, the form's input as typed and the form message", async () => {
      const result = await requestPasswordResetAction(null, resetForm(email));

      expect(result).toEqual({
        errors: { email: [INVALID_EMAIL] },
        inputs: { email },
        message: FORM_ERRORS,
        success: false,
      });
    });

    it("checks no rate limit, never asks better-auth and never navigates", async () => {
      await requestPasswordResetAction(null, resetForm(email));

      expect(getClientIP).not.toHaveBeenCalled();
      expect(assertWithinRateLimit).not.toHaveBeenCalled();
      expect(auth.api.requestPasswordReset).not.toHaveBeenCalled();
      expectNoNavigation();
    });
  });

  it("answers a form without an email field as a blank email", async () => {
    const result = await requestPasswordResetAction(null, new FormData());

    expect(result).toEqual({
      errors: { email: [INVALID_EMAIL] },
      inputs: { email: "" },
      message: FORM_ERRORS,
      success: false,
    });
    expect(assertWithinRateLimit).not.toHaveBeenCalled();
    expect(auth.api.requestPasswordReset).not.toHaveBeenCalled();
  });

  it("keeps a malformed email out of every log", async () => {
    await requestPasswordResetAction(null, resetForm(MALFORMED_EMAIL));

    expectEmailNotLogged(MALFORMED_EMAIL);
  });

  it("checks the passwordReset rate limit once, with the trimmed email and the client ip", async () => {
    await requestPasswordResetAction(null, resetForm(PADDED_EMAIL));

    expect(getClientIP).toHaveBeenCalled();
    expect(vi.mocked(assertWithinRateLimit).mock.calls).toStrictEqual([["passwordReset", { email: EMAIL, ip: IP }]]);
  });

  it("passes the ip as null when the request has none", async () => {
    vi.mocked(getClientIP).mockResolvedValue(null);

    await requestPasswordResetAction(null, resetForm());

    expect(vi.mocked(assertWithinRateLimit).mock.calls).toStrictEqual([["passwordReset", { email: EMAIL, ip: null }]]);
  });

  it("checks the rate limit before asking better-auth for the link", async () => {
    await requestPasswordResetAction(null, resetForm());

    expect(auth.api.requestPasswordReset).toHaveBeenCalledOnce();
    expect(vi.mocked(assertWithinRateLimit).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(auth.api.requestPasswordReset).mock.invocationCallOrder[0],
    );
  });

  it("asks better-auth with exactly the trimmed email, the reset page and the request's own headers", async () => {
    const requestHeaders = new Headers({ host: "staging-adviente.vercel.app", "x-test": "request-headers" });
    vi.mocked(headers).mockResolvedValueOnce(requestHeaders as Awaited<ReturnType<typeof headers>>);

    await requestPasswordResetAction(null, resetForm(PADDED_EMAIL));

    expect(vi.mocked(auth.api.requestPasswordReset).mock.calls).toStrictEqual([
      [{ body: { email: EMAIL, redirectTo: "/reset-password" }, headers: requestHeaders }],
    ]);
    expect(vi.mocked(auth.api.requestPasswordReset).mock.calls[0][0]?.headers).toBe(requestHeaders);
  });

  describe("when the attempt is rate-limited", () => {
    beforeEach(() => {
      vi.mocked(assertWithinRateLimit).mockRejectedValue(new RateLimitError(TOO_MANY_HOUR));
    });

    it("answers the limiter's message with the form's input as typed and never asks better-auth", async () => {
      const result = await requestPasswordResetAction(null, resetForm(PADDED_EMAIL));

      expect(result).toEqual({ inputs: { email: PADDED_EMAIL }, message: TOO_MANY_HOUR, success: false });
      expect(auth.api.requestPasswordReset).not.toHaveBeenCalled();
      expectNoNavigation();
    });

    it("answers with whatever message the rate limiter threw", async () => {
      const thrown = "Mensaje de prueba del limitador";
      vi.mocked(assertWithinRateLimit).mockRejectedValue(new RateLimitError(thrown));

      const result = await requestPasswordResetAction(null, resetForm());

      expect(result).toEqual({ inputs: { email: EMAIL }, message: thrown, success: false });
    });

    it("logs it as an expected rejection with console.warn, not console.error", async () => {
      await requestPasswordResetAction(null, resetForm());

      expect(warn).toHaveBeenCalledWith("[requestPasswordResetAction] rejected: rate limit");
      expect(error).not.toHaveBeenCalled();
    });

    it("keeps the email out of every log", async () => {
      await requestPasswordResetAction(null, resetForm(PADDED_EMAIL));

      expectEmailNotLogged(PADDED_EMAIL);
    });
  });

  describe.each(LIMITER_FAILURES)("when the rate limiter fails because %s", (_reason, failure) => {
    beforeEach(() => {
      vi.mocked(assertWithinRateLimit).mockRejectedValue(failure);
    });

    it("fails closed: never asks better-auth, answers the generic message with the form's input", async () => {
      const result = await requestPasswordResetAction(null, resetForm(PADDED_EMAIL));

      expect(result).toEqual({ inputs: { email: PADDED_EMAIL }, message: RESET_FAILED, success: false });
      expect(auth.api.requestPasswordReset).not.toHaveBeenCalled();
      expectNoNavigation();
    });

    it("logs the failure with console.error", async () => {
      await requestPasswordResetAction(null, resetForm());

      expect(error).toHaveBeenCalledWith("[requestPasswordResetAction] unexpected error", failure);
    });

    it("keeps the email out of every log", async () => {
      await requestPasswordResetAction(null, resetForm(PADDED_EMAIL));

      expectEmailNotLogged(PADDED_EMAIL);
    });
  });

  describe("when better-auth fails", () => {
    const failure = new Error("Resend is down");

    beforeEach(() => {
      vi.mocked(auth.api.requestPasswordReset).mockRejectedValue(failure);
    });

    it("answers the generic message with the form's input as typed", async () => {
      const result = await requestPasswordResetAction(null, resetForm(PADDED_EMAIL));

      expect(result).toEqual({ inputs: { email: PADDED_EMAIL }, message: RESET_FAILED, success: false });
      expectNoNavigation();
    });

    it("logs the failure with console.error", async () => {
      await requestPasswordResetAction(null, resetForm());

      expect(error).toHaveBeenCalledWith("[requestPasswordResetAction] unexpected error", failure);
    });

    it("keeps the email out of every log", async () => {
      await requestPasswordResetAction(null, resetForm(PADDED_EMAIL));

      expectEmailNotLogged(PADDED_EMAIL);
    });
  });

  it("answers exactly the success message, without inputs or errors, and never navigates", async () => {
    const result = await requestPasswordResetAction(null, resetForm());

    expect(result).toStrictEqual(SUCCESS);
    expectNoNavigation();
  });

  it.each(AUTH_ANSWERS)("answers the success message when %s", async (_reason, answer) => {
    vi.mocked(auth.api.requestPasswordReset).mockResolvedValue(answer as never);

    const result = await requestPasswordResetAction(null, resetForm(UNKNOWN_EMAIL));

    expect(result).toStrictEqual(SUCCESS);
  });

  it("gives a known and an unknown email the very same answer", async () => {
    vi.mocked(auth.api.requestPasswordReset).mockResolvedValueOnce(AUTH_ANSWERS[0][1] as never);
    const known = await requestPasswordResetAction(null, resetForm(EMAIL));
    vi.mocked(auth.api.requestPasswordReset).mockResolvedValueOnce(AUTH_ANSWERS[1][1] as never);
    const unknown = await requestPasswordResetAction(null, resetForm(UNKNOWN_EMAIL));

    expect(unknown).toStrictEqual(known);
    expect(known).toStrictEqual(SUCCESS);
  });

  it("keeps the email out of every log on success", async () => {
    await requestPasswordResetAction(null, resetForm(PADDED_EMAIL));

    expectEmailNotLogged(PADDED_EMAIL);
  });
});

describe("resetPasswordAction", () => {
  const FORM_ERRORS = "Hay errores en el formulario";
  const LINK_INVALID = "El enlace no es válido. Pide uno nuevo.";
  const LINK_REJECTED = "El enlace no es válido o ha caducado. Pide uno nuevo.";
  const RESET_FAILED = "No se pudo cambiar la contraseña. Inténtalo de nuevo.";
  const PASSWORDS_DIFFER = "Las contraseñas no coinciden.";
  const PASSWORD_TOO_SHORT = "La contraseña debe ser de al menos 8 caracteres.";
  const SIGN_IN_AFTER_RESET = "/sign-in?password-reset=ok";
  const TOKEN = "rst7Kq2ZxV9pLm4Wn8Tb";
  const PADDED_TOKEN = `  ${TOKEN}  `;
  const NEW_PASSWORD = "Nuev4Clave!Ana";
  const OTHER_PASSWORD = "Distint4Clave!Luis";
  const WEAK_PASSWORD = "Zq9!x";
  type ResetField = "newPassword" | "newPasswordConfirmation" | "token";

  let log: MockInstance<typeof console.log>;
  let info: MockInstance<typeof console.info>;
  let debug: MockInstance<typeof console.debug>;

  function resetValues(fields: Partial<Record<ResetField, string>> = {}): Record<ResetField, string> {
    return { newPassword: NEW_PASSWORD, newPasswordConfirmation: NEW_PASSWORD, token: TOKEN, ...fields };
  }

  function resetForm(fields: Partial<Record<ResetField, string>> = {}) {
    const formData = new FormData();
    for (const [key, value] of Object.entries(resetValues(fields))) {
      formData.append(key, value);
    }
    return formData;
  }

  /** The field errors the real form schema gives for those values. */
  function fieldErrorsFor(values: Partial<Record<ResetField, string>>) {
    const parsed = resetPasswordFormSchema.safeParse(values);
    if (parsed.success) {
      throw new Error("these values are valid: the test expects them to fail");
    }
    return z.flattenError(parsed.error).fieldErrors;
  }

  /** Neither the token nor any password, as typed or trimmed, shows up in anything written to the console. */
  function expectSecretsNotLogged(...extra: string[]) {
    const logged = loggedText(warn, error, log, info, debug);
    for (const secret of [TOKEN, NEW_PASSWORD, OTHER_PASSWORD, WEAK_PASSWORD, ...extra]) {
      expect(logged).not.toContain(secret);
      expect(logged).not.toContain(secret.trim());
    }
  }

  function expectNoNavigation() {
    expect(redirect).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  }

  beforeEach(() => {
    log = vi.spyOn(console, "log").mockImplementation(() => {});
    info = vi.spyOn(console, "info").mockImplementation(() => {});
    debug = vi.spyOn(console, "debug").mockImplementation(() => {});
    vi.mocked(auth.api.resetPassword).mockResolvedValue({ status: true } as never);
  });

  afterEach(() => {
    log.mockRestore();
    info.mockRestore();
    debug.mockRestore();
  });

  describe.each<[string, Partial<Record<ResetField, string>>, ResetField, string]>([
    ["a blank token", { token: "" }, "token", LINK_INVALID],
    ["a token of spaces only", { token: "   " }, "token", LINK_INVALID],
    ["a blank new password", { newPassword: "", newPasswordConfirmation: "" }, "newPassword", PASSWORD_TOO_SHORT],
    [
      "a new password that breaks the password rules",
      { newPassword: WEAK_PASSWORD, newPasswordConfirmation: WEAK_PASSWORD },
      "newPassword",
      PASSWORD_TOO_SHORT,
    ],
    [
      "a confirmation that does not match",
      { newPasswordConfirmation: OTHER_PASSWORD },
      "newPasswordConfirmation",
      PASSWORDS_DIFFER,
    ],
  ])("with %s", (_reason, fields, field, fieldMessage) => {
    it("answers the schema's field errors and the form message", async () => {
      const result = await resetPasswordAction(null, resetForm(fields));

      expect(result).toEqual({ errors: fieldErrorsFor(resetValues(fields)), message: FORM_ERRORS, success: false });
      expect(result.errors?.[field]).toContain(fieldMessage);
    });

    it("never sends back the form's inputs", async () => {
      const result = await resetPasswordAction(null, resetForm(fields));

      expect(result).not.toHaveProperty("inputs");
    });

    it("never asks better-auth, checks no rate limit and never navigates", async () => {
      await resetPasswordAction(null, resetForm(fields));

      expect(auth.api.resetPassword).not.toHaveBeenCalled();
      expect(assertWithinRateLimit).not.toHaveBeenCalled();
      expectNoNavigation();
    });

    it("keeps the token and the passwords out of every log", async () => {
      await resetPasswordAction(null, resetForm(fields));

      expectSecretsNotLogged();
    });
  });

  it("answers a form without any field with the token and password errors, without inputs", async () => {
    const result = await resetPasswordAction(null, new FormData());

    expect(result).toEqual({
      errors: fieldErrorsFor({ newPassword: "", newPasswordConfirmation: "", token: "" }),
      message: FORM_ERRORS,
      success: false,
    });
    expect(result.errors?.token).toEqual([LINK_INVALID]);
    expect(result.errors?.newPassword).toContain(PASSWORD_TOO_SHORT);
    expect(result).not.toHaveProperty("inputs");
    expect(auth.api.resetPassword).not.toHaveBeenCalled();
    expectNoNavigation();
  });

  it("asks better-auth once with exactly the new password and the trimmed token", async () => {
    await resetPasswordAction(null, resetForm({ token: PADDED_TOKEN })).catch(() => undefined);

    expect(vi.mocked(auth.api.resetPassword).mock.calls).toStrictEqual([
      [{ body: { newPassword: NEW_PASSWORD, token: TOKEN } }],
    ]);
  });

  it("hands better-auth the new password as the form schema leaves it", async () => {
    const padded = `  ${NEW_PASSWORD} `;

    await resetPasswordAction(null, resetForm({ newPassword: padded, newPasswordConfirmation: padded })).catch(
      () => undefined,
    );

    expect(vi.mocked(auth.api.resetPassword).mock.calls).toStrictEqual([
      [{ body: { newPassword: NEW_PASSWORD, token: TOKEN } }],
    ]);
  });

  describe.each([
    ["INVALID_TOKEN", "Invalid token"],
    ["USER_NOT_FOUND", "User not found"],
  ])("when better-auth rejects the link with %s", (code, authMessage) => {
    beforeEach(() => {
      vi.mocked(auth.api.resetPassword).mockRejectedValue(new APIError("BAD_REQUEST", { code, message: authMessage }));
    });

    it("answers the rejected-link error on the token field, without inputs", async () => {
      const result = await resetPasswordAction(null, resetForm());

      expect(result).toStrictEqual({ errors: { token: [LINK_REJECTED] }, message: LINK_REJECTED, success: false });
    });

    it("logs it as an expected rejection with console.warn, not console.error", async () => {
      await resetPasswordAction(null, resetForm());

      expect(warn.mock.calls).toStrictEqual([["[resetPasswordAction] rejected: invalid token"]]);
      expect(error).not.toHaveBeenCalled();
    });

    it("never navigates", async () => {
      await resetPasswordAction(null, resetForm());

      expectNoNavigation();
    });

    it("keeps the token and the passwords out of every log", async () => {
      await resetPasswordAction(null, resetForm({ token: PADDED_TOKEN }));

      expectSecretsNotLogged(PADDED_TOKEN);
    });
  });

  describe.each<[string, Error]>([
    [
      "another better-auth error",
      new APIError("BAD_REQUEST", { code: "PASSWORD_TOO_SHORT", message: "Password too short" }),
    ],
    ["an unexpected error", new Error("Can't reach database server")],
    [
      "an error that is not an APIError but carries the invalid-token code",
      Object.assign(new Error("Invalid token"), { body: { code: "INVALID_TOKEN" } }),
    ],
  ])("when better-auth fails with %s", (_reason, failure) => {
    beforeEach(() => {
      vi.mocked(auth.api.resetPassword).mockRejectedValue(failure);
    });

    it("answers exactly the generic message", async () => {
      const result = await resetPasswordAction(null, resetForm());

      expect(result).toStrictEqual({ message: RESET_FAILED, success: false });
    });

    it("logs the failure with console.error, and no rejection warning", async () => {
      await resetPasswordAction(null, resetForm());

      expect(error.mock.calls).toStrictEqual([["[resetPasswordAction] unexpected error", failure]]);
      expect(warn).not.toHaveBeenCalled();
    });

    it("never navigates", async () => {
      await resetPasswordAction(null, resetForm());

      expectNoNavigation();
    });

    it("keeps the token and the passwords out of every log", async () => {
      await resetPasswordAction(null, resetForm({ token: PADDED_TOKEN }));

      expectSecretsNotLogged(PADDED_TOKEN);
    });
  });

  describe("when better-auth changes the password", () => {
    it("redirects to exactly the sign-in page with the reset notice", async () => {
      await expect(resetPasswordAction(null, resetForm())).rejects.toThrow("NEXT_REDIRECT");

      expect(vi.mocked(redirect).mock.calls).toStrictEqual([[SIGN_IN_AFTER_RESET]]);
    });

    it("lets the redirect's own error reach Next.js instead of swallowing it", async () => {
      await expect(resetPasswordAction(null, resetForm())).rejects.toMatchObject({
        digest: expect.stringContaining(SIGN_IN_AFTER_RESET),
      });
    });

    it("redirects only after better-auth has changed the password", async () => {
      await resetPasswordAction(null, resetForm()).catch(() => undefined);

      expect(auth.api.resetPassword).toHaveBeenCalledOnce();
      expect(redirect).toHaveBeenCalledOnce();
      expect(vi.mocked(auth.api.resetPassword).mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(redirect).mock.invocationCallOrder[0],
      );
    });

    it("checks no rate limit and revalidates nothing", async () => {
      await resetPasswordAction(null, resetForm()).catch(() => undefined);

      expect(getClientIP).not.toHaveBeenCalled();
      expect(assertWithinRateLimit).not.toHaveBeenCalled();
      expect(revalidatePath).not.toHaveBeenCalled();
    });

    it("logs no error and keeps the token and the passwords out of every log", async () => {
      await resetPasswordAction(null, resetForm({ token: PADDED_TOKEN })).catch(() => undefined);

      expect(error).not.toHaveBeenCalled();
      expectSecretsNotLogged(PADDED_TOKEN);
    });
  });
});

describe("resendVerificationEmailAction", () => {
  const EXPIRED = "Esta página ha caducado. Inicia sesión con tu email y tu contraseña y te enviaremos otro enlace.";
  const WAIT = "Espera a que termine la cuenta atrás para pedir otro enlace.";
  const RESEND_FAILED = "No se pudo reenviar el enlace. Inténtalo de nuevo.";
  const RESENT = "Te hemos enviado un enlace nuevo. Si no lo ves, revisa la carpeta de spam.";
  const SESSION_COOKIE = "advientea.session_token=signed-session-value";
  const PENDING_COOKIE = "advientea-verification=signed-pending-value";
  const COOKIE_HEADER = `${SESSION_COOKIE}; ${PENDING_COOKIE}`;
  const INITIAL: ResendVerificationActionResponse = { cooldownSeconds: 0, message: "", resendsLeft: 3, success: false };

  let log: MockInstance<typeof console.log>;
  let info: MockInstance<typeof console.info>;
  let debug: MockInstance<typeof console.debug>;
  let requestHeaders: Headers;

  /** A pending verification for EMAIL whose last send was 61 s ago, past the countdown, with half an hour left. */
  function pendingOf(fields: Partial<VerificationPending> = {}): VerificationPending {
    return { email: EMAIL, expiresAt: NOW + 30 * 60 * 1000, resends: 0, sentAt: NOW - 61_000, ...fields };
  }

  function usePending(pending: undefined | VerificationPending) {
    vi.mocked(readVerificationPending).mockResolvedValue(pending);
  }

  function resend(prevState: ResendVerificationActionResponse = INITIAL, formData: FormData = new FormData()) {
    return resendVerificationEmailAction(prevState, formData);
  }

  function expectNothingConsumedOrSent() {
    expect(assertWithinRateLimit).not.toHaveBeenCalled();
    expect(auth.api.sendVerificationEmail).not.toHaveBeenCalled();
    expect(writeVerificationPending).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  }

  /** The one call to better-auth, with its headers read back whatever form they were handed in. */
  function sentToBetterAuth() {
    expect(auth.api.sendVerificationEmail).toHaveBeenCalledOnce();
    const [argument] = vi.mocked(auth.api.sendVerificationEmail).mock.calls[0] as unknown as [
      { body: unknown; headers: HeadersInit },
    ];
    return { argument, headers: new Headers(argument.headers) };
  }

  function expectNothingSecretLogged() {
    const logged = loggedText(warn, error, log, info, debug);
    for (const secret of [EMAIL, IP, COOKIE_HEADER, "signed-session-value", "signed-pending-value"]) {
      expect(logged).not.toContain(secret);
    }
  }

  beforeEach(() => {
    log = vi.spyOn(console, "log").mockImplementation(() => {});
    info = vi.spyOn(console, "info").mockImplementation(() => {});
    debug = vi.spyOn(console, "debug").mockImplementation(() => {});
    requestHeaders = new Headers({
      cookie: COOKIE_HEADER,
      host: "staging-adviente.vercel.app",
      "user-agent": "vitest",
      "x-real-ip": IP,
      "x-test": "request-headers",
    });
    vi.mocked(headers).mockResolvedValue(requestHeaders as Awaited<ReturnType<typeof headers>>);
    usePending(pendingOf());
    vi.mocked(auth.api.sendVerificationEmail).mockResolvedValue({ status: true } as never);
  });

  afterEach(() => {
    log.mockRestore();
    info.mockRestore();
    debug.mockRestore();
    vi.mocked(headers).mockResolvedValue(new Headers() as Awaited<ReturnType<typeof headers>>);
  });

  it("reads the pending verification once, at the current time", async () => {
    await resend();

    expect(vi.mocked(readVerificationPending).mock.calls).toStrictEqual([[NOW]]);
  });

  describe("the resends the server still allows", () => {
    const LOOKUP_FAILED = "[resendVerificationEmailAction] could not read the resend limit";

    function serverAllows(left: number) {
      vi.mocked(getRateLimitRemaining).mockResolvedValue(left);
    }

    it("are read once for verificationResend, with the pending email and the client ip", async () => {
      await resend();

      expect(vi.mocked(getRateLimitRemaining).mock.calls).toStrictEqual([
        ["verificationResend", { email: EMAIL, ip: IP }],
      ]);
    });

    it("are read with the ip as null when the request has none", async () => {
      vi.mocked(getClientIP).mockResolvedValue(null);

      await resend();

      expect(vi.mocked(getRateLimitRemaining).mock.calls).toStrictEqual([
        ["verificationResend", { email: EMAIL, ip: null }],
      ]);
    });

    it("are read before the rate limit is consumed", async () => {
      await resend();

      expect(vi.mocked(getRateLimitRemaining).mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(assertWithinRateLimit).mock.invocationCallOrder[0],
      );
    });

    it("are not read without a valid pending verification", async () => {
      usePending(undefined);

      await resend();

      expect(getRateLimitRemaining).not.toHaveBeenCalled();
    });

    describe("2. when the server allows none, though the cookie still has some", () => {
      const EXHAUSTED = { cooldownSeconds: 0, message: TOO_MANY_HOUR, resendsLeft: 0, success: false };

      beforeEach(() => {
        serverAllows(0);
      });

      it.each([0, 1, 2])("answers too many attempts with %s resends used", async (resends) => {
        usePending(pendingOf({ resends }));

        expect(await resend()).toStrictEqual(EXHAUSTED);
      });

      it("answers it even while the countdown is still running", async () => {
        usePending(pendingOf({ sentAt: NOW - 5_000 }));

        expect(await resend()).toStrictEqual(EXHAUSTED);
      });

      it("logs it as the same expected rejection, with console.warn", async () => {
        await resend();

        expect(warn.mock.calls).toStrictEqual([["[resendVerificationEmailAction] rejected: too many resends"]]);
        expect(error).not.toHaveBeenCalled();
      });

      it("consumes no rate limit, never asks better-auth and writes no cookie", async () => {
        await resend();

        expectNothingConsumedOrSent();
      });
    });

    describe("3. while the countdown runs", () => {
      it.each<[number, number, number]>([
        [0, 1, 1],
        [0, 2, 2],
        [0, 5, 3],
        [2, 3, 1],
        [1, 1, 1],
      ])("with %s resends used and %s allowed by the server, answers %s left", async (resends, left, resendsLeft) => {
        usePending(pendingOf({ resends, sentAt: NOW - 10_000 }));
        serverAllows(left);

        expect(await resend()).toStrictEqual({ cooldownSeconds: 50, message: WAIT, resendsLeft, success: false });
        expectNothingConsumedOrSent();
      });
    });

    // Once the rate limit has passed, this attempt is already counted on the server, so one fewer is left there.
    const AFTER_THE_LIMIT_PASSED = [
      [0, 1, 0],
      [0, 2, 1],
      [0, 3, 2],
      [0, 5, 3],
      [1, 5, 2],
      [2, 3, 1],
      [2, 2, 1],
      [1, 2, 1],
      [0, Number.POSITIVE_INFINITY, 3],
    ] satisfies Array<[number, number, number]>;

    describe("6. when better-auth fails, after the rate limit counted the attempt", () => {
      beforeEach(() => {
        vi.mocked(auth.api.sendVerificationEmail).mockRejectedValue(new Error("Resend is down"));
      });

      it.each<[number, number, number]>(AFTER_THE_LIMIT_PASSED)(
        "with %s resends used and %s allowed by the server before it, answers %s left",
        async (resends, left, resendsLeft) => {
          usePending(pendingOf({ resends }));
          serverAllows(left);

          expect(await resend()).toStrictEqual({
            cooldownSeconds: 0,
            message: RESEND_FAILED,
            resendsLeft,
            success: false,
          });
        },
      );

      it("still leaves the cookie as it was", async () => {
        serverAllows(2);

        await resend();

        expect(writeVerificationPending).not.toHaveBeenCalled();
      });
    });

    describe("6. when the cookie cannot be rewritten, after the rate limit counted the attempt", () => {
      beforeEach(() => {
        vi.mocked(writeVerificationPending).mockRejectedValue(new Error("cookie store unavailable"));
      });

      it.each<[number, number, number]>(AFTER_THE_LIMIT_PASSED)(
        "with %s resends used and %s allowed by the server before it, answers %s left",
        async (resends, left, resendsLeft) => {
          usePending(pendingOf({ resends }));
          serverAllows(left);

          expect(await resend()).toStrictEqual({
            cooldownSeconds: 0,
            message: RESEND_FAILED,
            resendsLeft,
            success: false,
          });
        },
      );
    });

    describe("6. when the rate limiter fails unexpectedly, so nothing is known to be counted", () => {
      beforeEach(() => {
        vi.mocked(assertWithinRateLimit).mockRejectedValue(new Error("Can't reach database server"));
      });

      it.each<[number, number, number]>([
        [0, 1, 1],
        [0, 2, 2],
        [0, 5, 3],
        [1, 5, 2],
        [2, 3, 1],
        [1, 1, 1],
        [0, Number.POSITIVE_INFINITY, 3],
      ])("with %s resends used and %s allowed by the server, answers %s left", async (resends, left, resendsLeft) => {
        usePending(pendingOf({ resends }));
        serverAllows(left);

        expect(await resend()).toStrictEqual({
          cooldownSeconds: 0,
          message: RESEND_FAILED,
          resendsLeft,
          success: false,
        });
      });
    });

    it("4. still answers nothing left when the rate limit refuses", async () => {
      vi.mocked(assertWithinRateLimit).mockRejectedValue(new RateLimitError(TOO_MANY_HOUR));
      serverAllows(2);

      expect(await resend()).toStrictEqual({
        cooldownSeconds: 0,
        message: TOO_MANY_HOUR,
        resendsLeft: 0,
        success: false,
      });
    });

    describe("7. when the link is sent", () => {
      it.each<[number, number, number]>([
        [0, 3, 2],
        [0, 2, 1],
        [0, 1, 0],
        [1, 1, 0],
        [1, 5, 1],
        [2, 3, 0],
        [0, Number.POSITIVE_INFINITY, 2],
      ])(
        "with %s resends used and %s allowed by the server before it, answers %s left",
        async (resends, left, resendsLeft) => {
          usePending(pendingOf({ resends }));
          serverAllows(left);

          expect(await resend()).toStrictEqual({ cooldownSeconds: 60, message: RESENT, resendsLeft, success: true });
        },
      );

      it("still rewrites the cookie with one resend more, whatever the server allows", async () => {
        const pending = pendingOf({ resends: 0 });
        usePending(pending);
        serverAllows(1);

        await resend();

        expect(vi.mocked(writeVerificationPending).mock.calls).toStrictEqual([
          [{ ...pending, resends: 1, sentAt: NOW }, NOW],
        ]);
      });
    });

    describe("when they cannot be read", () => {
      const failure = new Error("Can't reach database server");

      beforeEach(() => {
        vi.mocked(getRateLimitRemaining).mockRejectedValue(failure);
      });

      it("logs it with console.error and the exact prefix, and goes on to send the link", async () => {
        usePending(pendingOf({ resends: 1 }));

        expect(await resend()).toStrictEqual({ cooldownSeconds: 60, message: RESENT, resendsLeft: 1, success: true });
        expect(error.mock.calls).toStrictEqual([[LOOKUP_FAILED, failure]]);
        expect(vi.mocked(assertWithinRateLimit).mock.calls).toStrictEqual([
          ["verificationResend", { email: EMAIL, ip: IP }],
        ]);
        expect(auth.api.sendVerificationEmail).toHaveBeenCalledOnce();
      });

      it.each<[number, number]>([
        [0, 2],
        [2, 0],
      ])("answers the cookie's own count on success, %s resends used leaving %s", async (resends, resendsLeft) => {
        usePending(pendingOf({ resends }));

        expect(await resend()).toStrictEqual({ cooldownSeconds: 60, message: RESENT, resendsLeft, success: true });
      });

      it("2. still refuses by the cookie's own count, consuming nothing", async () => {
        usePending(pendingOf({ resends: 3 }));

        expect(await resend()).toStrictEqual({
          cooldownSeconds: 0,
          message: TOO_MANY_HOUR,
          resendsLeft: 0,
          success: false,
        });
        expectNothingConsumedOrSent();
      });

      it("3. answers the cookie's own count while the countdown runs", async () => {
        usePending(pendingOf({ resends: 1, sentAt: NOW - 10_000 }));

        expect(await resend()).toStrictEqual({ cooldownSeconds: 50, message: WAIT, resendsLeft: 2, success: false });
        expect(error.mock.calls).toStrictEqual([[LOOKUP_FAILED, failure]]);
      });

      it.each<[string, () => void]>([
        [
          "better-auth fails",
          () => vi.mocked(auth.api.sendVerificationEmail).mockRejectedValue(new Error("Resend is down")),
        ],
        [
          "the cookie cannot be rewritten",
          () => vi.mocked(writeVerificationPending).mockRejectedValue(new Error("cookie store unavailable")),
        ],
        [
          "the rate limiter fails unexpectedly",
          () => vi.mocked(assertWithinRateLimit).mockRejectedValue(new Error("Can't reach database server")),
        ],
      ])("6. answers the cookie's own count, with nothing taken off, when %s", async (_label, arrange) => {
        arrange();
        usePending(pendingOf({ resends: 1 }));

        expect(await resend()).toStrictEqual({
          cooldownSeconds: 0,
          message: RESEND_FAILED,
          resendsLeft: 2,
          success: false,
        });
      });

      it("keeps the email, the ip and the cookies out of every log", async () => {
        await resend();

        expectNothingSecretLogged();
      });
    });
  });

  describe("1. without a valid pending verification", () => {
    beforeEach(() => {
      usePending(undefined);
    });

    it("answers that the page has expired", async () => {
      expect(await resend()).toStrictEqual({
        cooldownSeconds: 0,
        expired: true,
        message: EXPIRED,
        resendsLeft: 0,
        success: false,
      });
    });

    it("logs it as an expected rejection with console.warn, not console.error", async () => {
      await resend();

      expect(warn.mock.calls).toStrictEqual([["[resendVerificationEmailAction] rejected: no pending verification"]]);
      expect(error).not.toHaveBeenCalled();
    });

    it("consumes no rate limit, never asks better-auth, writes no cookie and never redirects", async () => {
      await resend();

      expectNothingConsumedOrSent();
    });
  });

  describe("2. when every resend of the pending verification is used", () => {
    const EXHAUSTED = { cooldownSeconds: 0, message: TOO_MANY_HOUR, resendsLeft: 0, success: false };

    beforeEach(() => {
      usePending(pendingOf({ resends: 3 }));
    });

    it("answers too many attempts, with nothing left", async () => {
      expect(await resend()).toStrictEqual(EXHAUSTED);
    });

    it("answers it even while the countdown is still running", async () => {
      usePending(pendingOf({ resends: 3, sentAt: NOW - 5_000 }));

      expect(await resend()).toStrictEqual(EXHAUSTED);
      expect(warn.mock.calls).toStrictEqual([["[resendVerificationEmailAction] rejected: too many resends"]]);
    });

    it("logs it as an expected rejection with console.warn, not console.error", async () => {
      await resend();

      expect(warn.mock.calls).toStrictEqual([["[resendVerificationEmailAction] rejected: too many resends"]]);
      expect(error).not.toHaveBeenCalled();
    });

    it("consumes no rate limit, never asks better-auth and writes no cookie", async () => {
      await resend();

      expectNothingConsumedOrSent();
    });
  });

  describe("3. while the countdown runs", () => {
    it.each<[string, number, number, number, number]>([
      ["right after the last send", 0, 0, 60, 3],
      ["10 s after the last send", 10_000, 0, 50, 3],
      ["59.5 s after the last send, rounded up", 59_500, 1, 1, 2],
      ["30 s after the second resend", 30_000, 2, 30, 1],
    ])("answers to wait %s", async (_label, elapsed, resends, cooldownSeconds, resendsLeft) => {
      usePending(pendingOf({ resends, sentAt: NOW - elapsed }));

      expect(await resend()).toStrictEqual({ cooldownSeconds, message: WAIT, resendsLeft, success: false });
    });

    it("logs it as an expected rejection with console.warn, not console.error", async () => {
      usePending(pendingOf({ sentAt: NOW - 10_000 }));

      await resend();

      expect(warn.mock.calls).toStrictEqual([["[resendVerificationEmailAction] rejected: cooldown"]]);
      expect(error).not.toHaveBeenCalled();
    });

    it("consumes no rate limit, never asks better-auth and writes no cookie", async () => {
      usePending(pendingOf({ sentAt: NOW - 10_000 }));

      await resend();

      expectNothingConsumedOrSent();
    });

    it("lets the resend through exactly one minute after the last send", async () => {
      usePending(pendingOf({ sentAt: NOW - 60_000 }));

      expect(await resend()).toStrictEqual({ cooldownSeconds: 60, message: RESENT, resendsLeft: 2, success: true });
      expect(auth.api.sendVerificationEmail).toHaveBeenCalledOnce();
    });
  });

  describe("4. the rate limit", () => {
    it("is checked once for verificationResend, with the pending email and the client ip", async () => {
      await resend();

      expect(vi.mocked(assertWithinRateLimit).mock.calls).toStrictEqual([
        ["verificationResend", { email: EMAIL, ip: IP }],
      ]);
    });

    it("gets the ip as null when the request has none", async () => {
      vi.mocked(getClientIP).mockResolvedValue(null);

      await resend();

      expect(vi.mocked(assertWithinRateLimit).mock.calls).toStrictEqual([
        ["verificationResend", { email: EMAIL, ip: null }],
      ]);
    });

    it("is checked before better-auth is asked", async () => {
      await resend();

      expect(vi.mocked(assertWithinRateLimit).mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(auth.api.sendVerificationEmail).mock.invocationCallOrder[0],
      );
    });

    describe("when the attempt is rate-limited", () => {
      beforeEach(() => {
        vi.mocked(assertWithinRateLimit).mockRejectedValue(new RateLimitError(TOO_MANY_HOUR));
      });

      it("answers the limiter's message with nothing left", async () => {
        expect(await resend()).toStrictEqual({
          cooldownSeconds: 0,
          message: TOO_MANY_HOUR,
          resendsLeft: 0,
          success: false,
        });
      });

      it("answers with whatever message the rate limiter threw", async () => {
        const thrown = "Mensaje de prueba del limitador";
        vi.mocked(assertWithinRateLimit).mockRejectedValue(new RateLimitError(thrown));

        expect(await resend()).toStrictEqual({ cooldownSeconds: 0, message: thrown, resendsLeft: 0, success: false });
      });

      it("logs it as an expected rejection with console.warn, not console.error", async () => {
        await resend();

        expect(warn.mock.calls).toStrictEqual([["[resendVerificationEmailAction] rejected: rate limit"]]);
        expect(error).not.toHaveBeenCalled();
      });

      it("never asks better-auth and writes no cookie", async () => {
        await resend();

        expect(auth.api.sendVerificationEmail).not.toHaveBeenCalled();
        expect(writeVerificationPending).not.toHaveBeenCalled();
      });
    });

    describe.each(LIMITER_FAILURES)("when the rate limiter fails because %s", (_reason, failure) => {
      beforeEach(() => {
        vi.mocked(assertWithinRateLimit).mockRejectedValue(failure);
      });

      it.each<[number, number]>([
        [0, 3],
        [1, 2],
        [2, 1],
      ])("fails closed with the generic answer, %s resends used leaving %s", async (resends, resendsLeft) => {
        usePending(pendingOf({ resends }));

        expect(await resend()).toStrictEqual({
          cooldownSeconds: 0,
          message: RESEND_FAILED,
          resendsLeft,
          success: false,
        });
      });

      it("logs the failure with console.error and the exact prefix", async () => {
        await resend();

        expect(error.mock.calls).toStrictEqual([["[resendVerificationEmailAction] unexpected error", failure]]);
      });

      it("never asks better-auth and writes no cookie", async () => {
        await resend();

        expect(auth.api.sendVerificationEmail).not.toHaveBeenCalled();
        expect(writeVerificationPending).not.toHaveBeenCalled();
      });
    });
  });

  describe("5. asking better-auth", () => {
    it("sends the pending email with the sign-in callback, and nothing else", async () => {
      await resend();

      const { argument } = sentToBetterAuth();
      expect(Object.keys(argument).toSorted()).toEqual(["body", "headers"]);
      expect(argument.body).toStrictEqual({ callbackURL: VERIFY_CALLBACK_URL, email: EMAIL });
    });

    it("hands better-auth every request header but the cookie, so it never sees a session", async () => {
      await resend();

      const { headers: sent } = sentToBetterAuth();
      expect(sent.has("cookie")).toBe(false);
      expect(sent.get("host")).toBe("staging-adviente.vercel.app");
      expect([...sent.entries()]).toEqual([...requestHeaders.entries()].filter(([name]) => name !== "cookie"));
    });

    it("copies the request headers instead of changing them", async () => {
      await resend();

      const { argument } = sentToBetterAuth();
      expect(argument.headers).not.toBe(requestHeaders);
      expect(requestHeaders.get("cookie")).toBe(COOKIE_HEADER);
    });

    it("takes nothing from the form or the previous state", async () => {
      const form = new FormData();
      form.append("email", "luis@example.com");
      form.append("callbackURL", "https://evil.example");
      const prevState: ResendVerificationActionResponse = {
        cooldownSeconds: 0,
        message: "anterior",
        resendsLeft: 99,
        success: true,
      };

      const result = await resend(prevState, form);

      expect(sentToBetterAuth().argument.body).toStrictEqual({ callbackURL: VERIFY_CALLBACK_URL, email: EMAIL });
      expect(vi.mocked(assertWithinRateLimit).mock.calls).toStrictEqual([
        ["verificationResend", { email: EMAIL, ip: IP }],
      ]);
      expect(result).toStrictEqual({ cooldownSeconds: 60, message: RESENT, resendsLeft: 2, success: true });
    });
  });

  describe.each<[string, Error]>([
    [
      "a better-auth error",
      new APIError("BAD_REQUEST", {
        code: "VERIFICATION_EMAIL_NOT_ENABLED",
        message: "Verification email isn't enabled",
      }),
    ],
    ["an unexpected error", new Error("Can't reach database server")],
  ])("6. when better-auth fails with %s", (_reason, failure) => {
    beforeEach(() => {
      vi.mocked(auth.api.sendVerificationEmail).mockRejectedValue(failure);
    });

    it.each<[number, number]>([
      [0, 3],
      [2, 1],
    ])("answers the generic failure, %s resends used leaving %s", async (resends, resendsLeft) => {
      usePending(pendingOf({ resends }));

      expect(await resend()).toStrictEqual({ cooldownSeconds: 0, message: RESEND_FAILED, resendsLeft, success: false });
    });

    it("logs the failure with console.error and the exact prefix", async () => {
      await resend();

      expect(error.mock.calls).toStrictEqual([["[resendVerificationEmailAction] unexpected error", failure]]);
    });

    it("leaves the cookie as it was and never redirects", async () => {
      await resend();

      expect(writeVerificationPending).not.toHaveBeenCalled();
      expect(redirect).not.toHaveBeenCalled();
    });
  });

  describe("7. when better-auth has sent the link", () => {
    it("rewrites the cookie with one resend more, sent now, for the same email and expiry", async () => {
      const pending = pendingOf({ resends: 1, sentAt: NOW - 5 * 60 * 1000 });
      usePending(pending);

      await resend();

      expect(vi.mocked(writeVerificationPending).mock.calls).toStrictEqual([
        [{ email: EMAIL, expiresAt: pending.expiresAt, resends: 2, sentAt: NOW }, NOW],
      ]);
    });

    it("rewrites the cookie only after better-auth has answered", async () => {
      await resend();

      expect(writeVerificationPending).toHaveBeenCalledOnce();
      expect(vi.mocked(auth.api.sendVerificationEmail).mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(writeVerificationPending).mock.invocationCallOrder[0],
      );
    });

    it.each<[number, number]>([
      [0, 2],
      [1, 1],
      [2, 0],
    ])("with %s resends used, answers that a link was sent, leaving %s", async (resends, resendsLeft) => {
      usePending(pendingOf({ resends }));

      expect(await resend()).toStrictEqual({ cooldownSeconds: 60, message: RESENT, resendsLeft, success: true });
    });

    it("never redirects", async () => {
      await resend();

      expect(redirect).not.toHaveBeenCalled();
    });

    describe("when the cookie cannot be rewritten", () => {
      const failure = new Error("cookie store unavailable");

      beforeEach(() => {
        vi.mocked(writeVerificationPending).mockRejectedValue(failure);
      });

      it.each<[number, number]>([
        [0, 3],
        [2, 1],
      ])("answers the generic failure, %s resends used leaving %s", async (resends, resendsLeft) => {
        usePending(pendingOf({ resends }));

        expect(await resend()).toStrictEqual({
          cooldownSeconds: 0,
          message: RESEND_FAILED,
          resendsLeft,
          success: false,
        });
      });

      it("logs the failure with console.error and the exact prefix", async () => {
        await resend();

        expect(error).toHaveBeenCalledWith("[resendVerificationEmailAction] unexpected error", failure);
      });
    });
  });

  describe("logging", () => {
    it.each<[string, () => void]>([
      ["no pending verification", () => usePending(undefined)],
      ["every resend used", () => usePending(pendingOf({ resends: 3 }))],
      ["the countdown running", () => usePending(pendingOf({ sentAt: NOW }))],
      [
        "the rate limit refusing",
        () => vi.mocked(assertWithinRateLimit).mockRejectedValue(new RateLimitError(TOO_MANY_HOUR)),
      ],
      [
        "the rate limiter failing",
        () => vi.mocked(assertWithinRateLimit).mockRejectedValue(new Error("Can't reach database server")),
      ],
      ["better-auth failing", () => vi.mocked(auth.api.sendVerificationEmail).mockRejectedValue(new Error("down"))],
      ["the cookie failing", () => vi.mocked(writeVerificationPending).mockRejectedValue(new Error("no cookies"))],
      ["the server allowing no more resends", () => vi.mocked(getRateLimitRemaining).mockResolvedValue(0)],
      [
        "the server's resend count failing",
        () => vi.mocked(getRateLimitRemaining).mockRejectedValue(new Error("Can't reach database server")),
      ],
      ["a successful resend", () => undefined],
    ])("keeps the email, the ip and the cookies out of every log with %s", async (_label, arrange) => {
      arrange();

      await resend();

      expectNothingSecretLogged();
    });
  });
});

describe("updateUserProfile", () => {
  const USER_ID = "user-1";
  const OLD_AVATAR = "advientea-local/avatars/old";
  const NEW_AVATAR = "advientea-local/avatars/new";
  const PROFILE_FAILED = "No se pudo actualizar el perfil. Inténtalo de nuevo.";
  const INITIAL_STATE = { message: "", success: false };
  const session = {
    isAuth: true as const,
    role: "USER" as const,
    user: { email: EMAIL, id: USER_ID, image: OLD_AVATAR, name: "Ana", username: "Ana" },
    userId: USER_ID,
  };
  type Session = Awaited<ReturnType<typeof requireSession>>;
  type ProfileField = "currentPassword" | "newPassword" | "newPasswordConfirmation" | "username";

  function avatarFile() {
    return new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], "avatar.png", {
      type: "image/png",
    });
  }

  /** A profile form as the page sends it: the password fields always present, empty when unchanged. */
  function profileForm(fields: Partial<Record<ProfileField, string>> = {}, image: File = avatarFile()) {
    const formData = new FormData();
    const values = { currentPassword: "", newPassword: "", newPasswordConfirmation: "", username: "Ana", ...fields };
    for (const [key, value] of Object.entries(values)) {
      formData.append(key, value);
    }
    formData.append("image", image);
    return formData;
  }

  function passwordChangeForm(image?: File) {
    return profileForm(
      { currentPassword: "Actual123!", newPassword: "Nueva123!", newPasswordConfirmation: "Nueva123!" },
      image,
    );
  }

  function expectNothingChanged() {
    expect(uploadImage).not.toHaveBeenCalled();
    expect(auth.api.changePassword).not.toHaveBeenCalled();
    expect(editUser).not.toHaveBeenCalled();
    expect(deleteAsset).not.toHaveBeenCalled();
  }

  beforeEach(() => {
    vi.mocked(requireSession).mockResolvedValue(session as unknown as Session);
    vi.mocked(uploadImage).mockResolvedValue(NEW_AVATAR);
    vi.mocked(auth.api.changePassword).mockResolvedValue({ token: null, user: {} } as never);
    vi.mocked(editUser).mockResolvedValue({ id: USER_ID, image: NEW_AVATAR, username: "Ana" } as never);
  });

  it("checks the changePassword rate limit with the session's user id only, when the password changes", async () => {
    await updateUserProfile(INITIAL_STATE, passwordChangeForm()).catch(() => undefined);

    expect(vi.mocked(assertWithinRateLimit).mock.calls).toStrictEqual([["changePassword", { userId: USER_ID }]]);
  });

  it("checks the rate limit before uploading the avatar and before changing the password", async () => {
    await updateUserProfile(INITIAL_STATE, passwordChangeForm()).catch(() => undefined);

    const limiterCall = vi.mocked(assertWithinRateLimit).mock.invocationCallOrder[0];
    expect(uploadImage).toHaveBeenCalled();
    expect(auth.api.changePassword).toHaveBeenCalled();
    expect(limiterCall).toBeLessThan(vi.mocked(uploadImage).mock.invocationCallOrder[0]);
    expect(limiterCall).toBeLessThan(vi.mocked(auth.api.changePassword).mock.invocationCallOrder[0]);
  });

  it("never checks the rate limit for a profile update that keeps the password", async () => {
    await updateUserProfile(INITIAL_STATE, profileForm({ username: "Ana María" })).catch(() => undefined);

    expect(uploadImage).toHaveBeenCalled();
    expect(assertWithinRateLimit).not.toHaveBeenCalled();
  });

  it("never checks the rate limit when only the current password is filled in", async () => {
    await updateUserProfile(INITIAL_STATE, profileForm({ currentPassword: "Actual123!" })).catch(() => undefined);

    expect(assertWithinRateLimit).not.toHaveBeenCalled();
  });

  it.each([
    [
      "the new password is too weak",
      { currentPassword: "Actual123!", newPassword: "corta", newPasswordConfirmation: "corta" },
    ],
    [
      "the confirmation does not match",
      { currentPassword: "Actual123!", newPassword: "Nueva123!", newPasswordConfirmation: "Otra123!" },
    ],
    ["the current password is missing", { newPassword: "Nueva123!", newPasswordConfirmation: "Nueva123!" }],
  ])("never checks the rate limit for an invalid form: %s", async (_reason, fields) => {
    const result = await updateUserProfile(INITIAL_STATE, profileForm(fields));

    expect(result.success).toBe(false);
    expect(assertWithinRateLimit).not.toHaveBeenCalled();
    expectNothingChanged();
  });

  it("never checks the rate limit without a session", async () => {
    vi.mocked(requireSession).mockRejectedValue(new UnauthenticatedError());

    await updateUserProfile(INITIAL_STATE, passwordChangeForm()).catch(() => undefined);

    expect(assertWithinRateLimit).not.toHaveBeenCalled();
    expectNothingChanged();
  });

  describe("when the attempt is rate-limited", () => {
    beforeEach(() => {
      vi.mocked(assertWithinRateLimit).mockRejectedValue(new RateLimitError(TOO_MANY));
    });

    it("answers with the limiter's message and changes nothing: no upload, no password, no user, no delete", async () => {
      const result = await updateUserProfile(INITIAL_STATE, passwordChangeForm());

      expect(result).toEqual({ inputs: { username: "Ana" }, message: TOO_MANY, success: false });
      expectNothingChanged();
    });

    it("answers with whatever message the rate limiter threw", async () => {
      const thrown = "Mensaje de prueba del limitador";
      vi.mocked(assertWithinRateLimit).mockRejectedValue(new RateLimitError(thrown));

      const result = await updateUserProfile(INITIAL_STATE, passwordChangeForm());

      expect(result).toEqual({ inputs: { username: "Ana" }, message: thrown, success: false });
    });

    it("logs it as an expected rejection with console.warn, not console.error", async () => {
      await updateUserProfile(INITIAL_STATE, passwordChangeForm());

      expect(warn).toHaveBeenCalled();
      const warned = loggedText(warn);
      expect(warned).toContain("[updateUserProfile] rejected");
      expect(warned).toContain("RateLimitError");
      expect(warned).toContain(TOO_MANY);
      expect(error).not.toHaveBeenCalled();
    });
  });

  describe.each(LIMITER_FAILURES)("when the rate limiter fails because %s", (_reason, failure) => {
    beforeEach(() => {
      vi.mocked(assertWithinRateLimit).mockRejectedValue(failure);
    });

    it("answers the generic message and changes nothing", async () => {
      const result = await updateUserProfile(INITIAL_STATE, passwordChangeForm());

      expect(result).toMatchObject({ inputs: { username: "Ana" }, message: PROFILE_FAILED, success: false });
      expect(result.inputs).toStrictEqual({ username: "Ana" });
      expectNothingChanged();
    });

    it("logs the failure with console.error", async () => {
      await updateUserProfile(INITIAL_STATE, passwordChangeForm());

      expect(error).toHaveBeenCalled();
    });
  });

  describe("sends back the username exactly as typed on every failure, never a password or the image", () => {
    const CURRENT = "Actual123!Secreto";
    const NEW = "Nueva123!Secreto";
    const OTHER = "Otra456!Secreto";
    const WEAK = "corta#Zq";
    // Spaces kept: the form refills the field with it, so it must be what the user typed.
    const TYPED_USERNAME = "  Ana María ";
    const PASSWORD_CHANGE = { currentPassword: CURRENT, newPassword: NEW, newPasswordConfirmation: NEW };

    function usernameTakenError() {
      return new Prisma.PrismaClientKnownRequestError("Unique constraint failed on the fields: (`username`)", {
        clientVersion: "test",
        code: "P2002",
        meta: { target: ["username"] },
      });
    }

    function takeUsername() {
      vi.mocked(isUsernameTaken).mockResolvedValue(true);
      vi.mocked(editUser).mockRejectedValue(usernameTakenError());
    }

    beforeEach(() => {
      vi.mocked(isUsernameTaken).mockResolvedValue(false);
    });

    async function toOutcome(form: FormData) {
      return updateUserProfile(INITIAL_STATE, form).then(
        (result) => ({ result, thrown: undefined }),
        (thrown: unknown) => ({ result: undefined, thrown }),
      );
    }

    function expectNoSecretIn(answer: unknown) {
      const answered = JSON.stringify(answer ?? {});
      for (const secret of [CURRENT, NEW, OTHER, WEAK]) {
        expect(answered).not.toContain(secret);
      }
      expect(answered).not.toContain("avatar.png");
    }

    it.each<[string, Partial<Record<ProfileField, string>>, () => void]>([
      [
        "a new password that breaks the rules",
        { currentPassword: CURRENT, newPassword: WEAK, newPasswordConfirmation: WEAK },
        () => undefined,
      ],
      [
        "a confirmation that does not match",
        { currentPassword: CURRENT, newPassword: NEW, newPasswordConfirmation: OTHER },
        () => undefined,
      ],
      ["a new password without the current one", { newPassword: NEW, newPasswordConfirmation: NEW }, () => undefined],
      ["a username too short", { ...PASSWORD_CHANGE, username: " A " }, () => undefined],
      [
        "a rate-limited password change",
        PASSWORD_CHANGE,
        () => vi.mocked(assertWithinRateLimit).mockRejectedValue(new RateLimitError(TOO_MANY)),
      ],
      [
        "a failing rate limiter",
        PASSWORD_CHANGE,
        () => vi.mocked(assertWithinRateLimit).mockRejectedValue(new Error("Can't reach database server")),
      ],
      [
        "a wrong current password",
        PASSWORD_CHANGE,
        () =>
          vi
            .mocked(auth.api.changePassword)
            .mockRejectedValue(new APIError("BAD_REQUEST", { code: "INVALID_PASSWORD", message: "Invalid password" })),
      ],
      [
        "a session that expired while changing the password",
        PASSWORD_CHANGE,
        () => vi.mocked(auth.api.changePassword).mockRejectedValue(new APIError("UNAUTHORIZED")),
      ],
      [
        "a password change that fails unexpectedly",
        PASSWORD_CHANGE,
        () => vi.mocked(auth.api.changePassword).mockRejectedValue(new Error("Can't reach database server")),
      ],
      [
        "an avatar that cannot be uploaded",
        {},
        () => vi.mocked(uploadImage).mockRejectedValue(new Error("Cloudinary unavailable")),
      ],
      ["a username already taken", {}, takeUsername],
      [
        "a profile that cannot be saved",
        {},
        () => vi.mocked(editUser).mockRejectedValue(new Error("Can't reach database server")),
      ],
      [
        "a changed password but a profile that cannot be saved",
        PASSWORD_CHANGE,
        () => vi.mocked(editUser).mockRejectedValue(new Error("Can't reach database server")),
      ],
      ["a changed password but a username already taken", PASSWORD_CHANGE, takeUsername],
    ])("with %s", async (_label, fields, arrange) => {
      arrange();
      const form = profileForm({ username: TYPED_USERNAME, ...fields });

      const outcome = await toOutcome(form);

      expect(outcome.thrown).toBeUndefined();
      expect(outcome.result?.success).toBe(false);
      expect(outcome.result?.inputs).toStrictEqual({ username: fields.username ?? TYPED_USERNAME });
      expectNoSecretIn(outcome.result);
    });

    it("with an expired session: any answer carries the username as typed", async () => {
      vi.mocked(requireSession).mockRejectedValue(new UnauthenticatedError());
      const form = profileForm({ username: TYPED_USERNAME, ...PASSWORD_CHANGE });

      const outcome = await toOutcome(form);

      expectNoSecretIn(outcome.result);
      if (outcome.result) {
        expect(outcome.result.success).toBe(false);
        expect(outcome.result.inputs).toStrictEqual({ username: TYPED_USERNAME });
      }
    });

    it("with a saved profile and password: any inputs it answers carry only the username, as typed", async () => {
      const form = profileForm({ username: TYPED_USERNAME, ...PASSWORD_CHANGE });

      const outcome = await toOutcome(form);

      expectNoSecretIn(outcome.result);
      if (outcome.result && "inputs" in outcome.result && outcome.result.inputs !== undefined) {
        expect(outcome.result.inputs).toStrictEqual({ username: TYPED_USERNAME });
      }
    });
  });
  describe("answers", () => {
    const PROFILE_UPDATED = "Perfil actualizado";
    const WRONG_CURRENT_PASSWORD = "La contraseña actual no es correcta.";
    const USERNAME_TAKEN = "Ese nombre de usuario ya está en uso.";
    const PASSWORD_CHANGED_PREFIX = "Contraseña actualizada, pero el resto del perfil no se pudo guardar: ";

    function uniqueViolation() {
      return new Prisma.PrismaClientKnownRequestError("Unique constraint failed on the fields: (`username`)", {
        clientVersion: "7",
        code: "P2002",
      });
    }

    it("answers success when the profile is saved without a password change", async () => {
      const result = await updateUserProfile(INITIAL_STATE, profileForm({ username: "Ana María" }));

      expect(result).toStrictEqual({ message: PROFILE_UPDATED, success: true });
    });

    it("answers success when the profile and the password are saved", async () => {
      const result = await updateUserProfile(INITIAL_STATE, passwordChangeForm());

      expect(result).toStrictEqual({ message: PROFILE_UPDATED, success: true });
    });

    it("marks the current password field when better-auth says it is wrong", async () => {
      vi.mocked(auth.api.changePassword).mockRejectedValue(
        new APIError("BAD_REQUEST", { code: "INVALID_PASSWORD", message: "Invalid password" }),
      );

      const result = await updateUserProfile(INITIAL_STATE, passwordChangeForm());

      expect(result).toStrictEqual({
        errors: { errors: [], properties: { currentPassword: { errors: [WRONG_CURRENT_PASSWORD] } } },
        inputs: { username: "Ana" },
        message: WRONG_CURRENT_PASSWORD,
        success: false,
      });
    });

    it("marks the username field when the username is taken and the password was not touched", async () => {
      vi.mocked(editUser).mockRejectedValue(uniqueViolation());

      const result = await updateUserProfile(INITIAL_STATE, profileForm({ username: "Bea" }));

      expect(result.success).toBe(false);
      expect(result.message).toBe(USERNAME_TAKEN);
      expect(result.errors?.properties?.username?.errors).toStrictEqual([USERNAME_TAKEN]);
      expect(result).not.toHaveProperty("passwordChanged");
      expect(result).not.toHaveProperty("inputs.currentPassword");
      expect(result).not.toHaveProperty("inputs.newPassword");
      expect(result).not.toHaveProperty("inputs.newPasswordConfirmation");
    });

    it("says the password was changed when the username is taken after the password change", async () => {
      vi.mocked(editUser).mockRejectedValue(uniqueViolation());

      const result = await updateUserProfile(INITIAL_STATE, passwordChangeForm());

      expect(auth.api.changePassword).toHaveBeenCalled();
      expect(result.success).toBe(false);
      expect(result.passwordChanged).toBe(true);
      expect(result.message.startsWith(PASSWORD_CHANGED_PREFIX)).toBe(true);
      expect(result.message.endsWith(USERNAME_TAKEN)).toBe(true);
      expect(result.errors?.properties?.username?.errors).toStrictEqual([USERNAME_TAKEN]);
      expect(result).not.toHaveProperty("inputs.currentPassword");
      expect(result).not.toHaveProperty("inputs.newPassword");
      expect(result).not.toHaveProperty("inputs.newPasswordConfirmation");
    });

    it("answers the generic message without field errors when saving the user fails otherwise", async () => {
      vi.mocked(editUser).mockRejectedValue(new Error("Can't reach database server"));

      const result = await updateUserProfile(INITIAL_STATE, profileForm({ username: "Bea" }));

      expect(result).toStrictEqual({ inputs: { username: "Bea" }, message: PROFILE_FAILED, success: false });
    });

    it("answers the generic message with the password prefix when saving the user fails after the password change", async () => {
      vi.mocked(editUser).mockRejectedValue(new Error("Can't reach database server"));

      const result = await updateUserProfile(INITIAL_STATE, passwordChangeForm());

      expect(result.success).toBe(false);
      expect(result.passwordChanged).toBe(true);
      expect(result.message.startsWith(PASSWORD_CHANGED_PREFIX)).toBe(true);
      expect(result.message.endsWith(PROFILE_FAILED)).toBe(true);
      expect(result).not.toHaveProperty("errors");
      expect(result).not.toHaveProperty("inputs.currentPassword");
      expect(result).not.toHaveProperty("inputs.newPassword");
      expect(result).not.toHaveProperty("inputs.newPasswordConfirmation");
    });

    it("never echoes the passwords of an invalid form", async () => {
      const result = await updateUserProfile(
        INITIAL_STATE,
        profileForm({ currentPassword: "Actual123!", newPassword: "corta", newPasswordConfirmation: "corta" }),
      );

      expect(result.success).toBe(false);
      expect(result).not.toHaveProperty("inputs.currentPassword");
      expect(result).not.toHaveProperty("inputs.newPassword");
      expect(result).not.toHaveProperty("inputs.newPasswordConfirmation");
      expect(JSON.stringify(result)).not.toContain("Actual123!");
    });
  });
});
