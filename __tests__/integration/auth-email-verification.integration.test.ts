// @vitest-environment node
import { hashPassword } from "better-auth/crypto";
import { createHmac } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";

import { prisma } from "@/lib/prisma";
import { resetDatabase } from "@/lib/tests/test-utils";

type AfterTask = (() => unknown) | Promise<unknown>;

const mocks = vi.hoisted(() => {
  const recordedTasks: AfterTask[] = [];
  // The request the code under test believes it is serving; each test sets it.
  const request = { headers: new Headers() };
  // The browser's cookies: what cookies().set writes, cookies().get reads back.
  const cookieJar = new Map<string, string>();
  return {
    after: vi.fn((task: AfterTask) => {
      recordedTasks.push(task);
    }),
    cookieJar,
    headers: vi.fn(async () => request.headers),
    markEmailVerified: vi.fn(),
    recordedTasks,
    // Like Next.js: redirect never returns, it throws an error the framework recognises.
    redirect: vi.fn((url: string) => {
      throw Object.assign(new Error("NEXT_REDIRECT"), { digest: `NEXT_REDIRECT;replace;${url};307;` });
    }),
    request,
    sendEmail: vi.fn(),
    sendExistingAccountEmail: vi.fn(),
    sendResetPasswordEmail: vi.fn(),
    sendVerificationEmail: vi.fn(),
  };
});

// after() and headers() need a Next.js request scope; here after() only records the task so a test decides when it
// runs, and headers() answers the request the test set up.
vi.mock("next/server", async (importOriginal) => {
  const original = await importOriginal<typeof import("next/server")>();
  return { ...original, after: mocks.after };
});
type CookieName = string | { name: string };
vi.mock("next/headers", () => {
  const toCookieName = (name: CookieName) => (typeof name === "string" ? name : name.name);
  return {
    cookies: vi.fn(async () => ({
      delete: (name: CookieName) => {
        mocks.cookieJar.delete(toCookieName(name));
      },
      get: (name: CookieName) => {
        const value = mocks.cookieJar.get(toCookieName(name));
        return value === undefined ? undefined : { name: toCookieName(name), value };
      },
      getAll: () => [...mocks.cookieJar].map(([name, value]) => ({ name, value })),
      has: (name: CookieName) => mocks.cookieJar.has(toCookieName(name)),
      // Next.js takes (name, value, options) or a single object.
      set: (first: string | { name: string; value: string }, second?: string) => {
        if (typeof first === "string") {
          mocks.cookieJar.set(first, second ?? "");
        } else {
          mocks.cookieJar.set(first.name, first.value);
        }
      },
    })),
    headers: mocks.headers,
  };
});
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/cloudinary", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/cloudinary")>()),
  deleteAsset: vi.fn(),
  uploadImage: vi.fn(),
}));
// Nothing may reach Resend from here: the services are spied on, and sendEmail too in case anything bypasses them.
vi.mock("@/lib/email", () => ({ sendEmail: mocks.sendEmail }));
vi.mock("@/lib/services/email-verification-service", () => ({
  sendExistingAccountEmail: mocks.sendExistingAccountEmail,
  sendVerificationEmail: mocks.sendVerificationEmail,
}));
vi.mock("@/lib/services/password-reset-service", () => ({ sendResetPasswordEmail: mocks.sendResetPasswordEmail }));
// The real markEmailVerified, behind a spy a test can make fail.
vi.mock("@/lib/dal/dal-user", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/dal/dal-user")>();
  mocks.markEmailVerified.mockImplementation(original.markEmailVerified);
  return { ...original, markEmailVerified: mocks.markEmailVerified };
});

// The setup file loads @/lib/auth (through the seed) before these mocks apply, so the cached module keeps the real
// after(); a fresh copy picks up the mocks, and the actions loaded after it share that copy.
let auth: (typeof import("@/lib/auth"))["auth"];
let signin: (typeof import("@/app/actions/authActions"))["signin"];
let signup: (typeof import("@/app/actions/authActions"))["signup"];
let resetPasswordAction: (typeof import("@/app/actions/authActions"))["resetPasswordAction"];
let resendVerificationEmailAction: (typeof import("@/app/actions/authActions"))["resendVerificationEmailAction"];
let pendingCookie: typeof import("@/lib/verification-pending");
let getRateLimitRemaining: (typeof import("@/lib/services/rate-limit-service"))["getRateLimitRemaining"];

beforeAll(async () => {
  vi.unstubAllEnvs();
  vi.stubEnv("VERCEL_ENV", undefined);
  vi.resetModules();
  ({ auth } = await import("@/lib/auth"));
  ({ resendVerificationEmailAction, resetPasswordAction, signin, signup } = await import("@/app/actions/authActions"));
  pendingCookie = await import("@/lib/verification-pending");
  ({ getRateLimitRemaining } = await import("@/lib/services/rate-limit-service"));
});

afterAll(() => {
  vi.unstubAllEnvs();
});

/** An allowed local host whose port differs from BETTER_AUTH_URL's, so a link built from the request is unmistakable. */
const HOST = "localhost:4123";
const ORIGIN = "http://localhost:4123";
const IP = "203.0.113.9";
const VERIFY_PREFIX = `${ORIGIN}/api/auth/verify-email?token=`;
const CALLBACK_URL = "/sign-in?email-verified=ok";
const ONE_HOUR_S = 60 * 60;

const ACCOUNT = { email: "ana.verifica@example.com", password: "Secreto123!", username: "AnaVerifica" };
const OTHER_PASSWORD = "OtraClave456!";
/** Nobody has it, so a duplicate sign-up that uses it reaches better-auth. */
const FREE_USERNAME = "OtraAna";
/** A seeded username: public in the ranking, so anyone can try it. */
const SEEDED_USERNAME = "Deinos";
const USERNAME_TAKEN = "Ese nombre de usuario ya está cogido. Elige otro.";
const NEW_PASSWORD = "NuevoSecreto789!";

const CHECK_EMAIL = "/check-email";
const REDIRECTED_TO_CHECK_EMAIL = { redirectedTo: CHECK_EMAIL, result: undefined };
const WRONG_CREDENTIALS = "Usuario o contraseña incorrectos";

type EmailedUser = { email: string; id: string; name: string };

function requestHeaders() {
  return new Headers({ host: HOST, "x-forwarded-for": IP });
}

/** Runs an action the way Next.js sees it: what it answered, or where its redirect sent the browser. */
async function toOutcome<T>(action: Promise<T>) {
  try {
    return { redirectedTo: undefined, result: await action };
  } catch (thrown) {
    const digest = (thrown as { digest?: unknown }).digest;
    if (typeof digest === "string" && digest.startsWith("NEXT_REDIRECT;")) {
      return { redirectedTo: digest.split(";")[2], result: undefined };
    }
    throw thrown;
  }
}

function toSecret() {
  const secret = process.env.BETTER_AUTH_SECRET;
  expect(secret, "BETTER_AUTH_SECRET is not set for the tests").toBeTruthy();
  return secret!;
}

/** The pending verification the browser's cookie holds, checked with the real secret, if any. */
function readPendingCookie(now = Date.now()) {
  return pendingCookie.toVerificationPending(
    mocks.cookieJar.get(pendingCookie.VERIFICATION_PENDING_COOKIE),
    toSecret(),
    now,
  );
}

async function runRecordedTasks() {
  for (const task of mocks.recordedTasks.splice(0)) {
    await (typeof task === "function" ? task() : task);
  }
}

/** Forgets what earlier steps of a test handed to after() and to the email services. */
function forgetEmails() {
  mocks.recordedTasks.length = 0;
  mocks.after.mockClear();
  mocks.sendVerificationEmail.mockClear();
  mocks.sendExistingAccountEmail.mockClear();
  mocks.sendResetPasswordEmail.mockClear();
  mocks.sendEmail.mockClear();
}

function signupForm(fields: Partial<typeof ACCOUNT> = {}) {
  const values = { ...ACCOUNT, ...fields };
  const formData = new FormData();
  formData.append("email", values.email);
  formData.append("password", values.password);
  formData.append("passwordConfirmation", values.password);
  formData.append("username", values.username);
  return formData;
}

function signinForm(email = ACCOUNT.email, password = ACCOUNT.password) {
  const formData = new FormData();
  formData.append("email", email);
  formData.append("password", password);
  return formData;
}

function signUpBody(fields: Partial<typeof ACCOUNT> = {}) {
  const values = { ...ACCOUNT, ...fields };
  return {
    callbackURL: CALLBACK_URL,
    email: values.email,
    name: values.username,
    password: values.password,
    username: values.username,
  };
}

/** The url and user of the only verification email sent so far. */
function onlyVerificationEmail() {
  expect(mocks.sendVerificationEmail).toHaveBeenCalledTimes(1);
  return mocks.sendVerificationEmail.mock.calls[0][0] as { url: string; user: EmailedUser };
}

/** Signs up through the action, runs the background work and returns the emailed link. */
async function signUpAndCaptureLink() {
  const outcome = await toOutcome(signup(null, signupForm()));
  await runRecordedTasks();
  const { url } = onlyVerificationEmail();
  const user = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNT.email } });
  forgetEmails();
  return { outcome, url, userId: user.id };
}

/** Opens the emailed link the way a browser does: a plain GET to the url as it was sent. */
function openLink(url: string) {
  return auth.handler(new Request(url));
}

async function openLinkAt(url: string, msFromNow: number) {
  vi.useFakeTimers({ now: Date.now() + msFromNow, toFake: ["Date"] });
  try {
    return await openLink(url);
  } finally {
    vi.useRealTimers();
  }
}

function toRedirect(response: Response) {
  expect(response.status).toBeGreaterThanOrEqual(300);
  expect(response.status).toBeLessThan(400);
  const location = response.headers.get("location");
  expect(location).not.toBeNull();
  return new URL(location!, ORIGIN);
}

function toToken(url: string) {
  const token = new URL(url).searchParams.get("token");
  expect(token).toBeTruthy();
  return token!;
}

function toJwtPayload(url: string): Record<string, unknown> {
  const [, payload] = toToken(url).split(".");
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
}

function withToken(url: string, token: string) {
  const link = new URL(url);
  link.searchParams.set("token", token);
  return link.toString();
}

async function isVerified(userId: string) {
  return (await prisma.user.findUniqueOrThrow({ where: { id: userId } })).emailVerified;
}

function sessionCount(userId: string) {
  return prisma.session.count({ where: { userId } });
}

function opensSession(response: Response) {
  return response.headers.getSetCookie().some((cookie) => cookie.includes("session_token"));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.recordedTasks.length = 0;
  mocks.cookieJar.clear();
  mocks.request.headers = requestHeaders();
  mocks.sendVerificationEmail.mockResolvedValue(undefined);
  mocks.sendExistingAccountEmail.mockResolvedValue(undefined);
  mocks.sendResetPasswordEmail.mockResolvedValue(undefined);
  mocks.sendEmail.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("email verification", () => {
  describe("signing up", () => {
    it("creates an unconfirmed account, opens no session and sends the browser to /check-email", async () => {
      const outcome = await toOutcome(signup(null, signupForm()));

      expect(outcome).toEqual(REDIRECTED_TO_CHECK_EMAIL);
      const user = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNT.email } });
      expect(user).toMatchObject({ emailVerified: false, image: null, username: ACCOUNT.username });
      expect(await sessionCount(user.id)).toBe(0);
      expect(await prisma.account.count({ where: { providerId: "credential", userId: user.id } })).toBe(1);
    });

    it("remembers the email in the signed pending verification cookie, with nothing resent yet", async () => {
      const before = Date.now();

      await toOutcome(signup(null, signupForm()));

      const pending = readPendingCookie();
      expect(pending).toMatchObject({ email: ACCOUNT.email, resends: 0 });
      expect(pending!.sentAt).toBeGreaterThanOrEqual(before);
      expect(pending!.sentAt).toBeLessThanOrEqual(Date.now());
      expect(pending!.expiresAt - pending!.sentAt).toBe(ONE_HOUR_S * 1000);
    });

    it("hands one verification email to after(), sent only once that task runs", async () => {
      await toOutcome(signup(null, signupForm()));

      expect(mocks.after).toHaveBeenCalled();
      expect(mocks.sendVerificationEmail).not.toHaveBeenCalled();

      await runRecordedTasks();

      const user = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNT.email } });
      expect(onlyVerificationEmail().user).toMatchObject({ email: ACCOUNT.email, id: user.id });
      expect(mocks.sendExistingAccountEmail).not.toHaveBeenCalled();
      expect(mocks.sendEmail).not.toHaveBeenCalled();
    });

    it("links to the verification route of the host that was asked, with the sign-in page as callback", async () => {
      await toOutcome(signup(null, signupForm()));
      await runRecordedTasks();

      const { url } = onlyVerificationEmail();
      expect(url.startsWith(VERIFY_PREFIX)).toBe(true);
      expect(new URL(url).searchParams.get("callbackURL")).toBe(CALLBACK_URL);
    });

    it("sends a link that expires one hour after it was issued", async () => {
      const { url } = await signUpAndCaptureLink();

      const { exp, iat } = toJwtPayload(url);
      expect(typeof exp).toBe("number");
      expect(typeof iat).toBe("number");
      expect((exp as number) - (iat as number)).toBe(ONE_HOUR_S);
    });

    it("stores nothing that can sign in before the email is confirmed", async () => {
      await signUpAndCaptureLink();

      await expect(
        auth.api.signInEmail({ body: { email: ACCOUNT.email, password: ACCOUNT.password }, headers: requestHeaders() }),
      ).rejects.toMatchObject({ body: expect.objectContaining({ code: "EMAIL_NOT_VERIFIED" }) });
    });
  });

  describe("the emailed link", () => {
    it("confirms the email and redirects to the sign-in notice, without opening a session", async () => {
      const { url, userId } = await signUpAndCaptureLink();

      const response = await openLink(url);

      const location = toRedirect(response);
      expect(location.pathname).toBe("/sign-in");
      expect(location.searchParams.get("email-verified")).toBe("ok");
      expect(location.searchParams.has("error")).toBe(false);
      expect(await isVerified(userId)).toBe(true);
      expect(opensSession(response)).toBe(false);
      expect(await sessionCount(userId)).toBe(0);
    });

    it("lets the account sign in afterwards", async () => {
      const { url, userId } = await signUpAndCaptureLink();
      await openLink(url);

      await expect(signin(null, signinForm())).rejects.toThrow("NEXT_REDIRECT");

      expect(await sessionCount(userId)).toBe(1);
      const signedIn = await auth.api.signInEmail({ body: { email: ACCOUNT.email, password: ACCOUNT.password } });
      expect(signedIn.user.id).toBe(userId);
    });

    it("still works 59 minutes later", async () => {
      const { url, userId } = await signUpAndCaptureLink();

      const location = toRedirect(await openLinkAt(url, 59 * 60 * 1000));

      expect(location.searchParams.has("error")).toBe(false);
      expect(await isVerified(userId)).toBe(true);
    });

    it("redirects with error=TOKEN_EXPIRED once the hour is over, and leaves the email unconfirmed", async () => {
      const { url, userId } = await signUpAndCaptureLink();

      const location = toRedirect(await openLinkAt(url, 61 * 60 * 1000));

      expect(location.pathname).toBe("/sign-in");
      expect(location.searchParams.get("email-verified")).toBe("ok");
      expect(location.searchParams.get("error")).toBe("TOKEN_EXPIRED");
      expect(await isVerified(userId)).toBe(false);
    });

    it.each([
      ["a token whose signature was changed", (token: string) => `${token.split(".").slice(0, 2).join(".")}.Zm9yZ2Vk`],
      ["a token that is not a JWT", () => "not-a-jwt"],
    ])("redirects with error=INVALID_TOKEN for %s, and leaves the email unconfirmed", async (_label, tamper) => {
      const { url, userId } = await signUpAndCaptureLink();

      const location = toRedirect(await openLink(withToken(url, tamper(toToken(url)))));

      expect(location.pathname).toBe("/sign-in");
      expect(location.searchParams.get("email-verified")).toBe("ok");
      expect(location.searchParams.get("error")).toBe("INVALID_TOKEN");
      expect(await isVerified(userId)).toBe(false);
    });

    it("redirects with an error when the account no longer exists", async () => {
      const { url, userId } = await signUpAndCaptureLink();
      await prisma.user.delete({ where: { id: userId } });

      const location = toRedirect(await openLink(url));

      expect(location.pathname).toBe("/sign-in");
      expect(location.searchParams.get("error")).toBe("USER_NOT_FOUND");
    });
  });

  describe("signing in before confirming the email", () => {
    it("with the right password, sends the browser to /check-email with a new pending cookie and opens no session", async () => {
      const { userId } = await signUpAndCaptureLink();
      mocks.cookieJar.clear();

      const outcome = await toOutcome(signin(null, signinForm()));

      expect(outcome).toEqual(REDIRECTED_TO_CHECK_EMAIL);
      expect(readPendingCookie()).toMatchObject({ email: ACCOUNT.email, resends: 0 });
      expect(await sessionCount(userId)).toBe(0);
    });

    it("with the right password, hands a new link to after() that confirms the email", async () => {
      const { userId } = await signUpAndCaptureLink();

      await toOutcome(signin(null, signinForm()));
      expect(mocks.sendVerificationEmail).not.toHaveBeenCalled();
      await runRecordedTasks();

      const { url, user } = onlyVerificationEmail();
      expect(user).toMatchObject({ email: ACCOUNT.email, id: userId });
      expect(url.startsWith(VERIFY_PREFIX)).toBe(true);
      expect(new URL(url).searchParams.get("callbackURL")).toBe(CALLBACK_URL);
      toRedirect(await openLink(url));
      expect(await isVerified(userId)).toBe(true);
    });

    it("confirms an account that existed before verification, at its next sign-in", async () => {
      // An account from before this feature, never migrated: unconfirmed, and never sent a link.
      const user = await prisma.user.create({
        data: { email: ACCOUNT.email, emailVerified: false, name: ACCOUNT.username, username: ACCOUNT.username },
      });
      await prisma.account.create({
        data: {
          accountId: user.id,
          id: `credential-${user.id}`,
          password: await hashPassword(ACCOUNT.password),
          providerId: "credential",
          userId: user.id,
        },
      });

      await toOutcome(signin(null, signinForm()));
      await runRecordedTasks();
      await openLink(onlyVerificationEmail().url);

      expect(await isVerified(user.id)).toBe(true);
      await expect(signin(null, signinForm())).rejects.toThrow("NEXT_REDIRECT");
    });

    it.each([
      ["a wrong password", ACCOUNT.email, OTHER_PASSWORD],
      ["an unknown email", "nadie@example.com", ACCOUNT.password],
    ])("with %s, answers wrong credentials and sends nothing", async (_label, email, password) => {
      const { userId } = await signUpAndCaptureLink();
      mocks.cookieJar.clear();

      const result = await signin(null, signinForm(email, password));
      await runRecordedTasks();

      expect(result).toEqual({
        errors: { password: [WRONG_CREDENTIALS] },
        inputs: { email },
        message: WRONG_CREDENTIALS,
        success: false,
      });
      expect(mocks.cookieJar.has(pendingCookie.VERIFICATION_PENDING_COOKIE)).toBe(false);
      expect(mocks.sendVerificationEmail).not.toHaveBeenCalled();
      expect(mocks.sendEmail).not.toHaveBeenCalled();
      expect(await sessionCount(userId)).toBe(0);
    });
  });

  describe("resending the link from /check-email", () => {
    const RESENT_ANSWER = {
      cooldownSeconds: 60,
      message: "Te hemos enviado un enlace nuevo. Si no lo ves, revisa la carpeta de spam.",
      resendsLeft: 2,
      success: true,
    };
    const EXPIRED_ANSWER = {
      cooldownSeconds: 0,
      expired: true,
      message: "Esta página ha caducado. Inicia sesión con tu email y tu contraseña y te enviaremos otro enlace.",
      resendsLeft: 0,
      success: false,
    };
    const TOO_MANY_ANSWER = {
      cooldownSeconds: 0,
      message: "Demasiados intentos. Vuelve a intentarlo dentro de una hora.",
      resendsLeft: 0,
      success: false,
    };
    const INITIAL = { cooldownSeconds: 60, message: "", resendsLeft: 3, success: false };
    const RESEND_IP = "198.51.100.23";
    const AFTER_COUNTDOWN_MS = 61_000;
    // better-auth answers the signed-out branch no sooner than 500 ms, and a few resends add up.
    const SLOW_TEST_MS = 20_000;

    let clock: number;
    let consoleWarn: MockInstance<typeof console.warn>;

    /** Moves the clock on, the way the page's countdown waits. */
    function wait(ms: number) {
      clock += ms;
      vi.setSystemTime(clock);
    }

    function resend() {
      return resendVerificationEmailAction(INITIAL, new FormData());
    }

    function resendHeaders(extra: Record<string, string> = {}) {
      return new Headers({ host: HOST, "x-forwarded-for": RESEND_IP, "x-real-ip": RESEND_IP, ...extra });
    }

    /** How many attempts the verificationResend rule has counted for that email or ip. */
    async function countedResends(subject: "email" | "ip", value: string) {
      const key = `verificationResend:${subject}:${createHmac("sha256", toSecret()).update(value).digest("hex")}`;
      return (await prisma.rateLimit.findUnique({ where: { key } }))?.count ?? 0;
    }

    function countedResendRows() {
      return prisma.rateLimit.count({ where: { key: { startsWith: "verificationResend:" } } });
    }

    function setPendingCookie(email: string, secret = toSecret()) {
      const pending = pendingCookie.toNewVerificationPending(email, Date.now());
      mocks.cookieJar.set(
        pendingCookie.VERIFICATION_PENDING_COOKIE,
        pendingCookie.toVerificationPendingCookieValue(pending, secret),
      );
    }

    beforeEach(() => {
      consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
      mocks.request.headers = resendHeaders();
      clock = Date.now();
      // Only Date: better-auth's 500 ms floor still waits on a real timer.
      vi.useFakeTimers({ now: clock, toFake: ["Date"] });
    });

    afterEach(() => {
      consoleWarn.mockRestore();
    });

    it(
      "emails an unconfirmed account a new link once the countdown is over, and that link confirms it",
      async () => {
        const { userId } = await signUpAndCaptureLink();
        wait(AFTER_COUNTDOWN_MS);

        const result = await resend();

        expect(result).toStrictEqual(RESENT_ANSWER);
        expect(mocks.sendVerificationEmail).not.toHaveBeenCalled();
        await runRecordedTasks();
        const { url, user } = onlyVerificationEmail();
        expect(user).toMatchObject({ email: ACCOUNT.email, id: userId });
        expect(url.startsWith(VERIFY_PREFIX)).toBe(true);
        expect(new URL(url).searchParams.get("callbackURL")).toBe(CALLBACK_URL);
        const location = toRedirect(await openLink(url));
        expect(location.searchParams.has("error")).toBe(false);
        expect(await isVerified(userId)).toBe(true);
      },
      SLOW_TEST_MS,
    );

    it(
      "counts the resend in the cookie: one more, sent now, same email and expiry",
      async () => {
        await signUpAndCaptureLink();
        const first = readPendingCookie();
        expect(first).toBeDefined();
        wait(AFTER_COUNTDOWN_MS);

        await resend();

        expect(readPendingCookie()).toStrictEqual({ ...first!, resends: 1, sentAt: clock });
      },
      SLOW_TEST_MS,
    );

    it.each<[string, () => Promise<void>]>([
      [
        "a confirmed account",
        async () => {
          const { userId } = await signUpAndCaptureLink();
          await prisma.user.update({ data: { emailVerified: true }, where: { id: userId } });
        },
      ],
      [
        "an email with no account",
        async () => {
          setPendingCookie("nadie.verifica@example.com");
        },
      ],
    ])(
      "for %s, sends nothing and answers exactly as for an unconfirmed one",
      async (_label, arrange) => {
        await arrange();
        forgetEmails();
        wait(AFTER_COUNTDOWN_MS);

        const result = await resend();
        await runRecordedTasks();

        expect(result).toStrictEqual(RESENT_ANSWER);
        expect(mocks.sendVerificationEmail).not.toHaveBeenCalled();
        expect(mocks.sendExistingAccountEmail).not.toHaveBeenCalled();
        expect(mocks.sendEmail).not.toHaveBeenCalled();
        expect(readPendingCookie()).toMatchObject({ resends: 1, sentAt: clock });
      },
      SLOW_TEST_MS,
    );

    it(
      "ignores a session the browser holds: the link goes to the pending email, not to the signed-in account",
      async () => {
        // Somebody else, confirmed, is signed in in this browser.
        const other = { email: "luis.verifica@example.com", password: OTHER_PASSWORD, username: "LuisVerifica" };
        await toOutcome(signup(null, signupForm(other)));
        await prisma.user.update({ data: { emailVerified: true }, where: { email: other.email } });
        const signedIn = await auth.api.signInEmail({
          asResponse: true,
          body: { email: other.email, password: other.password },
        });
        const sessionCookie = signedIn.headers
          .getSetCookie()
          .map((cookie) => cookie.split(";")[0])
          .find((cookie) => cookie.includes("session_token"));
        expect(sessionCookie).toBeDefined();
        const withSession = resendHeaders({ cookie: sessionCookie! });
        expect((await auth.api.getSession({ headers: withSession }))?.user.email).toBe(other.email);
        forgetEmails();
        // Then Ana signs up in the same browser, and asks for another link with that session cookie still sent.
        const { userId } = await signUpAndCaptureLink();
        mocks.request.headers = withSession;
        wait(AFTER_COUNTDOWN_MS);

        const result = await resend();
        await runRecordedTasks();

        expect(result).toStrictEqual(RESENT_ANSWER);
        expect(onlyVerificationEmail().user).toMatchObject({ email: ACCOUNT.email, id: userId });
      },
      SLOW_TEST_MS,
    );

    it(
      "counts every resend that is sent, by email and by ip, and none that is refused before the rate limit",
      async () => {
        await signUpAndCaptureLink();

        // The sign-up has just sent the first link: the countdown is still running.
        expect(await resend()).toMatchObject({ cooldownSeconds: 60, success: false });
        expect(await countedResendRows()).toBe(0);

        for (let sent = 1; sent <= 3; sent += 1) {
          wait(AFTER_COUNTDOWN_MS);
          expect(await resend()).toStrictEqual({ ...RESENT_ANSWER, resendsLeft: 3 - sent });
          expect(await countedResends("email", ACCOUNT.email)).toBe(sent);
          expect(await countedResends("ip", RESEND_IP)).toBe(sent);
        }

        wait(AFTER_COUNTDOWN_MS);
        expect(await resend()).toStrictEqual(TOO_MANY_ANSWER);
        expect(await countedResends("email", ACCOUNT.email)).toBe(3);
        expect(await countedResends("ip", RESEND_IP)).toBe(3);
        expect(await countedResendRows()).toBe(2);
      },
      SLOW_TEST_MS,
    );

    it(
      "refuses a fourth resend for the same email within the hour, even from a new pending verification, consuming nothing",
      async () => {
        await signUpAndCaptureLink();
        for (let sent = 1; sent <= 3; sent += 1) {
          wait(AFTER_COUNTDOWN_MS);
          expect((await resend()).success).toBe(true);
        }
        // Signing in again starts a new pending verification, with three resends of its own in the cookie.
        expect(await toOutcome(signin(null, signinForm()))).toEqual(REDIRECTED_TO_CHECK_EMAIL);
        expect(readPendingCookie()).toMatchObject({ email: ACCOUNT.email, resends: 0 });
        forgetEmails();
        wait(AFTER_COUNTDOWN_MS);

        const result = await resend();
        await runRecordedTasks();

        expect(result).toStrictEqual(TOO_MANY_ANSWER);
        expect(mocks.sendVerificationEmail).not.toHaveBeenCalled();
        expect(await countedResends("email", ACCOUNT.email)).toBe(3);
        expect(await countedResends("ip", RESEND_IP)).toBe(3);
      },
      SLOW_TEST_MS,
    );

    it(
      "once the server's budget for the email is spent, a fresh sign-in leaves no resend to offer, and the action refuses without sending or consuming",
      async () => {
        await signUpAndCaptureLink();
        for (let sent = 1; sent <= 3; sent += 1) {
          wait(AFTER_COUNTDOWN_MS);
          expect((await resend()).success).toBe(true);
        }
        await runRecordedTasks();
        expect(await toOutcome(signin(null, signinForm()))).toEqual(REDIRECTED_TO_CHECK_EMAIL);
        const pending = readPendingCookie();
        expect(pending).toMatchObject({ email: ACCOUNT.email, resends: 0 });
        const cookieBefore = mocks.cookieJar.get(pendingCookie.VERIFICATION_PENDING_COOKIE);
        forgetEmails();
        const rowsBefore = await prisma.rateLimit.findMany({ orderBy: { key: "asc" } });

        // What /check-email shows: the cookie still has three, the server none, so the page offers none.
        const serverLeft = await getRateLimitRemaining("verificationResend", { email: ACCOUNT.email, ip: RESEND_IP });
        expect(pendingCookie.toResendsLeft(pending!)).toBe(3);
        expect(serverLeft).toBe(0);
        expect(Math.min(pendingCookie.toResendsLeft(pending!), serverLeft)).toBe(0);

        // Right after the sign-in, the countdown still runs: the refusal comes first.
        const during = await resend();
        wait(AFTER_COUNTDOWN_MS);
        const after = await resend();
        await runRecordedTasks();

        expect(during).toStrictEqual(TOO_MANY_ANSWER);
        expect(after).toStrictEqual(TOO_MANY_ANSWER);
        expect(mocks.sendVerificationEmail).not.toHaveBeenCalled();
        expect(mocks.sendEmail).not.toHaveBeenCalled();
        expect(await prisma.rateLimit.findMany({ orderBy: { key: "asc" } })).toEqual(rowsBefore);
        expect(mocks.cookieJar.get(pendingCookie.VERIFICATION_PENDING_COOKIE)).toBe(cookieBefore);
        expect(consoleWarn).toHaveBeenCalledWith("[resendVerificationEmailAction] rejected: too many resends");
      },
      SLOW_TEST_MS,
    );

    it(
      "caps the resends left at what the server still allows for the email",
      async () => {
        await signUpAndCaptureLink();
        wait(AFTER_COUNTDOWN_MS);
        expect((await resend()).resendsLeft).toBe(2);
        // A new pending verification has three in its cookie, but the email has spent one of its three this hour.
        expect(await toOutcome(signin(null, signinForm()))).toEqual(REDIRECTED_TO_CHECK_EMAIL);

        expect(await resend()).toMatchObject({ cooldownSeconds: 60, resendsLeft: 2, success: false });
        wait(AFTER_COUNTDOWN_MS);
        expect(await resend()).toStrictEqual({ ...RESENT_ANSWER, resendsLeft: 1 });
        expect(await countedResends("email", ACCOUNT.email)).toBe(2);
      },
      SLOW_TEST_MS,
    );

    it.each<[string, () => void]>([
      ["without the cookie", () => mocks.cookieJar.clear()],
      ["with a cookie signed by another secret", () => setPendingCookie(ACCOUNT.email, "not-the-secret")],
      ["with a cookie that has expired", () => wait(ONE_HOUR_S * 1000)],
    ])(
      "answers %s that the page has expired, consuming and sending nothing",
      async (_label, arrange) => {
        await signUpAndCaptureLink();
        arrange();
        wait(AFTER_COUNTDOWN_MS);

        const result = await resend();
        await runRecordedTasks();

        expect(result).toStrictEqual(EXPIRED_ANSWER);
        expect(await countedResendRows()).toBe(0);
        expect(mocks.sendVerificationEmail).not.toHaveBeenCalled();
        expect(mocks.sendEmail).not.toHaveBeenCalled();
      },
      SLOW_TEST_MS,
    );
  });

  describe("signing up with an email that already has an account", () => {
    it.each([
      ["a confirmed", true],
      ["an unconfirmed", false],
    ])("for %s account, creates nothing, changes nothing and answers like a new sign-up", async (_label, verified) => {
      const { outcome: first, userId } = await signUpAndCaptureLink();
      await prisma.user.update({ data: { emailVerified: verified }, where: { id: userId } });
      const userBefore = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
      const accountsBefore = await prisma.account.findMany({ orderBy: { id: "asc" } });
      const usersBefore = await prisma.user.count();

      const second = await toOutcome(signup(null, signupForm({ password: OTHER_PASSWORD, username: "Impostora" })));

      expect(second).toStrictEqual(first);
      expect(second).toEqual(REDIRECTED_TO_CHECK_EMAIL);
      expect(readPendingCookie()).toMatchObject({ email: ACCOUNT.email, resends: 0 });
      expect(await prisma.user.count()).toBe(usersBefore);
      expect(await prisma.user.findUniqueOrThrow({ where: { id: userId } })).toEqual(userBefore);
      expect(await prisma.account.findMany({ orderBy: { id: "asc" } })).toEqual(accountsBefore);
      expect(await prisma.user.count({ where: { username: "Impostora" } })).toBe(0);
      expect(await sessionCount(userId)).toBe(0);
    });

    it("sends the existing-account email, through after(), with the app url of the request, and no verification email", async () => {
      const { userId } = await signUpAndCaptureLink();

      await toOutcome(signup(null, signupForm({ password: OTHER_PASSWORD, username: FREE_USERNAME })));
      expect(mocks.sendExistingAccountEmail).not.toHaveBeenCalled();
      await runRecordedTasks();

      expect(mocks.sendExistingAccountEmail).toHaveBeenCalledTimes(1);
      const [{ appUrl, user }] = mocks.sendExistingAccountEmail.mock.calls[0] as [
        { appUrl: string; user: EmailedUser },
      ];
      expect(appUrl).toBe(ORIGIN);
      expect(user).toMatchObject({ email: ACCOUNT.email, id: userId });
      expect(mocks.sendVerificationEmail).not.toHaveBeenCalled();
    });

    it("keeps the old password: it still signs in and the new one does not", async () => {
      const { userId } = await signUpAndCaptureLink();
      await prisma.user.update({ data: { emailVerified: true }, where: { id: userId } });

      await toOutcome(signup(null, signupForm({ password: OTHER_PASSWORD, username: FREE_USERNAME })));

      await expect(
        auth.api.signInEmail({ body: { email: ACCOUNT.email, password: OTHER_PASSWORD } }),
      ).rejects.toMatchObject({ body: expect.objectContaining({ code: "INVALID_EMAIL_OR_PASSWORD" }) });
      const signedIn = await auth.api.signInEmail({ body: { email: ACCOUNT.email, password: ACCOUNT.password } });
      expect(signedIn.user.id).toBe(userId);
    });

    it("gets from better-auth the same shape as a new sign-up, without the real id", async () => {
      const fresh = await auth.api.signUpEmail({ body: signUpBody(), headers: requestHeaders() });

      const duplicate = await auth.api.signUpEmail({
        body: signUpBody({ password: OTHER_PASSWORD }),
        headers: requestHeaders(),
      });

      expect(fresh.token).toBeNull();
      expect(duplicate.token).toBeNull();
      expect(Object.keys(duplicate).toSorted()).toEqual(Object.keys(fresh).toSorted());
      expect(Object.keys(duplicate.user).toSorted()).toEqual(Object.keys(fresh.user).toSorted());
      expect(duplicate.user.email).toBe(fresh.user.email);
      expect(duplicate.user.emailVerified).toBe(false);
      expect(duplicate.user.id).not.toBe(fresh.user.id);
      expect(await prisma.user.count({ where: { id: duplicate.user.id } })).toBe(0);
    });
  });

  describe("signing up with a username that is already taken", () => {
    /** The message once, under the username field, and back what was typed but the passwords. */
    function takenAnswer(email: string, username: string) {
      return {
        errors: { errors: [], properties: { username: { errors: [USERNAME_TAKEN] } } },
        inputs: { email, username },
        message: USERNAME_TAKEN,
        success: false,
      };
    }

    function signupKey(subject: "email" | "ip", value: string) {
      return `signup:${subject}:${createHmac("sha256", toSecret()).update(value).digest("hex")}`;
    }

    async function countedSignups(subject: "email" | "ip", value: string) {
      return (await prisma.rateLimit.findUnique({ where: { key: signupKey(subject, value) } }))?.count ?? 0;
    }

    it.each([
      ["a confirmed", true],
      ["an unconfirmed", false],
    ])(
      "answers a registered email (%s) and a new one alike, but for the email typed, creating and sending nothing",
      async (_label, verified) => {
        const { userId } = await signUpAndCaptureLink();
        await prisma.user.update({ data: { emailVerified: verified }, where: { id: userId } });
        const usersBefore = await prisma.user.findMany({ orderBy: { id: "asc" } });
        const accountsBefore = await prisma.account.count();

        const registered = await signup(null, signupForm({ email: ACCOUNT.email, username: SEEDED_USERNAME }));
        const fresh = await signup(
          null,
          signupForm({ email: "nueva.verifica@example.com", username: SEEDED_USERNAME }),
        );
        await runRecordedTasks();

        expect(registered).toStrictEqual(takenAnswer(ACCOUNT.email, SEEDED_USERNAME));
        expect(fresh).toStrictEqual(takenAnswer("nueva.verifica@example.com", SEEDED_USERNAME));
        expect(await prisma.user.findMany({ orderBy: { id: "asc" } })).toEqual(usersBefore);
        expect(await prisma.account.count()).toBe(accountsBefore);
        expect(mocks.sendVerificationEmail).not.toHaveBeenCalled();
        expect(mocks.sendExistingAccountEmail).not.toHaveBeenCalled();
        expect(mocks.sendEmail).not.toHaveBeenCalled();
      },
    );

    it("treats the account's own username, sent again with its email, as taken too", async () => {
      await signUpAndCaptureLink();

      const result = await signup(null, signupForm());
      await runRecordedTasks();

      expect(result).toStrictEqual(takenAnswer(ACCOUNT.email, ACCOUNT.username));
      expect(mocks.sendExistingAccountEmail).not.toHaveBeenCalled();
    });

    it("lets an email that tried three taken usernames still sign up with a free one, each attempt costing the ip", async () => {
      const SIGNUP_IP = "198.51.100.77";
      const email = "nueva.verifica@example.com";
      mocks.request.headers = new Headers({ host: HOST, "x-real-ip": SIGNUP_IP });

      for (let attempt = 1; attempt <= 3; attempt += 1) {
        expect(await signup(null, signupForm({ email, username: SEEDED_USERNAME }))).toStrictEqual(
          takenAnswer(email, SEEDED_USERNAME),
        );
      }
      expect(await countedSignups("email", email)).toBe(0);
      expect(await countedSignups("ip", SIGNUP_IP)).toBe(3);

      const outcome = await toOutcome(signup(null, signupForm({ email, username: FREE_USERNAME })));
      await runRecordedTasks();

      expect(outcome).toEqual(REDIRECTED_TO_CHECK_EMAIL);
      const user = await prisma.user.findUniqueOrThrow({ where: { email } });
      expect(user).toMatchObject({ emailVerified: false, username: FREE_USERNAME });
      expect(onlyVerificationEmail().user).toMatchObject({ email, id: user.id });
      expect(await countedSignups("email", email)).toBe(1);
      expect(await countedSignups("ip", SIGNUP_IP)).toBe(4);
    });

    it("lets the same username in another case through, like the unique index", async () => {
      const outcome = await toOutcome(
        signup(null, signupForm({ email: "nueva.verifica@example.com", username: SEEDED_USERNAME.toLowerCase() })),
      );

      expect(outcome).toEqual(REDIRECTED_TO_CHECK_EMAIL);
      expect(await prisma.user.count({ where: { username: SEEDED_USERNAME.toLowerCase() } })).toBe(1);
    });
  });

  describe("password reset", () => {
    async function resetPassword(email: string, password: string) {
      forgetEmails();
      await auth.api.requestPasswordReset({
        body: { email, redirectTo: "/reset-password" },
        headers: requestHeaders(),
      });
      await runRecordedTasks();
      expect(mocks.sendResetPasswordEmail).toHaveBeenCalledTimes(1);
      const [{ url }] = mocks.sendResetPasswordEmail.mock.calls[0] as [{ url: string }];
      const { pathname } = new URL(url);
      const token = pathname.slice(pathname.lastIndexOf("/") + 1);
      await auth.api.resetPassword({ body: { newPassword: password, token } });
    }

    it("confirms the email of an unconfirmed account, which then signs in with the new password", async () => {
      const { userId } = await signUpAndCaptureLink();
      expect(await isVerified(userId)).toBe(false);

      await resetPassword(ACCOUNT.email, NEW_PASSWORD);

      expect(await isVerified(userId)).toBe(true);
      const signedIn = await auth.api.signInEmail({ body: { email: ACCOUNT.email, password: NEW_PASSWORD } });
      expect(signedIn.user.id).toBe(userId);
    });

    it("lets the owner of an email somebody else registered take the account over", async () => {
      // Somebody signs up with Ana's email and never confirms it; Ana cannot sign up, but she can reset.
      await toOutcome(signup(null, signupForm({ password: OTHER_PASSWORD, username: "Impostora" })));
      const squatted = await prisma.user.findUniqueOrThrow({ where: { email: ACCOUNT.email } });

      await resetPassword(ACCOUNT.email, NEW_PASSWORD);

      expect(await isVerified(squatted.id)).toBe(true);
      await expect(
        auth.api.signInEmail({ body: { email: ACCOUNT.email, password: OTHER_PASSWORD } }),
      ).rejects.toMatchObject({ body: expect.objectContaining({ code: "INVALID_EMAIL_OR_PASSWORD" }) });
      const signedIn = await auth.api.signInEmail({ body: { email: ACCOUNT.email, password: NEW_PASSWORD } });
      expect(signedIn.user.id).toBe(squatted.id);
    });

    describe("when marking the email verified fails", () => {
      const failure = new Error("Can't reach database server");

      async function resetThroughActionWhileMarkingFails() {
        const { userId } = await signUpAndCaptureLink();
        await auth.api.requestPasswordReset({
          body: { email: ACCOUNT.email, redirectTo: "/reset-password" },
          headers: requestHeaders(),
        });
        await runRecordedTasks();
        const [{ url }] = mocks.sendResetPasswordEmail.mock.calls[0] as [{ url: string }];
        const { pathname } = new URL(url);
        const form = new FormData();
        form.append("token", pathname.slice(pathname.lastIndexOf("/") + 1));
        form.append("newPassword", NEW_PASSWORD);
        form.append("newPasswordConfirmation", NEW_PASSWORD);
        mocks.markEmailVerified.mockRejectedValueOnce(failure);
        // The sign-up above redirects to /check-email; only the reset's redirect matters here.
        mocks.redirect.mockClear();
        const outcome = await resetPasswordAction(null, form).then(
          (result) => ({ result, thrown: undefined }),
          (thrown: unknown) => ({ result: undefined, thrown }),
        );
        return { outcome, userId };
      }

      let consoleError: MockInstance<typeof console.error>;

      beforeEach(() => {
        consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      });

      afterEach(() => {
        consoleError.mockRestore();
      });

      it("still redirects to the sign-in notice of the reset", async () => {
        const { outcome } = await resetThroughActionWhileMarkingFails();

        expect(outcome.thrown).toMatchObject({ message: "NEXT_REDIRECT" });
        expect(mocks.redirect.mock.calls).toEqual([["/sign-in?password-reset=ok"]]);
      });

      it("has tried to mark that user", async () => {
        const { userId } = await resetThroughActionWhileMarkingFails();

        expect(mocks.markEmailVerified).toHaveBeenCalledWith(userId);
      });

      it("keeps the new password: it is checked before the unconfirmed email, and the old one no longer works", async () => {
        const { userId } = await resetThroughActionWhileMarkingFails();

        expect(await isVerified(userId)).toBe(false);
        await expect(
          auth.api.signInEmail({ body: { email: ACCOUNT.email, password: NEW_PASSWORD } }),
        ).rejects.toMatchObject({ body: expect.objectContaining({ code: "EMAIL_NOT_VERIFIED" }) });
        await expect(
          auth.api.signInEmail({ body: { email: ACCOUNT.email, password: ACCOUNT.password } }),
        ).rejects.toMatchObject({ body: expect.objectContaining({ code: "INVALID_EMAIL_OR_PASSWORD" }) });
      });

      it("logs the failure with the exact prefix", async () => {
        await resetThroughActionWhileMarkingFails();

        expect(consoleError).toHaveBeenCalledWith("[onPasswordReset] could not mark the email verified", failure);
      });
    });
  });

  describe("seeded accounts", () => {
    it("are created confirmed, outside any request, without sending anything, and sign in with SEED_PASSWORD", async () => {
      await resetDatabase();
      const { SEED_PASSWORD, seedDatabase } = await import("../../prisma/seed-data");
      vi.clearAllMocks();

      await seedDatabase({ accounts: true });

      expect(mocks.after).not.toHaveBeenCalled();
      expect(mocks.headers).not.toHaveBeenCalled();
      expect(mocks.sendVerificationEmail).not.toHaveBeenCalled();
      expect(mocks.sendExistingAccountEmail).not.toHaveBeenCalled();
      expect(mocks.sendEmail).not.toHaveBeenCalled();
      expect(await prisma.verification.count()).toBe(0);
      const users = await prisma.user.findMany();
      expect(users).toHaveLength(5);
      for (const user of users) {
        expect(user.emailVerified, user.email).toBe(true);
        expect(await prisma.account.count({ where: { providerId: "credential", userId: user.id } })).toBe(1);
        const signedIn = await auth.api.signInEmail({ body: { email: user.email, password: SEED_PASSWORD } });
        expect(signedIn.user.id).toBe(user.id);
      }
    });

    it("keep the roles and usernames of the seed without accounts", async () => {
      const toRoles = async () =>
        (await prisma.user.findMany({ select: { email: true, role: true, username: true } })).toSorted((a, b) =>
          a.email.localeCompare(b.email),
        );
      // The setup file has just seeded without accounts.
      const withoutAccounts = await toRoles();
      await resetDatabase();
      const { seedDatabase } = await import("../../prisma/seed-data");

      await seedDatabase({ accounts: true });

      expect(await toRoles()).toEqual(withoutAccounts);
    });
  });
});
