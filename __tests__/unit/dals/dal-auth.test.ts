// @vitest-environment node
import { cookies, headers } from "next/headers";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { auth } from "@/lib/auth";
import { getSession } from "@/lib/dal/dal-auth";

const { cachedFunctions } = vi.hoisted(() => ({
  // Every function handed to React's cache(), as the wrapper the module exports.
  cachedFunctions: new Set<unknown>(),
}));

vi.mock("react", async (importOriginal) => {
  const original = await importOriginal<typeof import("react")>();
  const cache = <T extends (...args: never[]) => unknown>(fn: T): T => {
    const wrapped = ((...args: Parameters<T>) => fn(...args)) as T;
    cachedFunctions.add(wrapped);
    return wrapped;
  };
  return { ...original, cache, default: { ...original, cache } };
});
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: vi.fn() } } }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));

const OLD_COOKIE = "better-auth.session_token=old-token.old-signature";
const NEW_TOKEN = "new-token.new/signature+part=";
const NEW_TOKEN_ENCODED = encodeURIComponent(NEW_TOKEN);
const JAR_ENTRIES: [name: string, value: string][] = [
  ["better-auth.session_token", NEW_TOKEN],
  ["theme", "dark mode"],
];
const EXPECTED_COOKIE = `better-auth.session_token=${NEW_TOKEN_ENCODED}; theme=dark%20mode`;
const COOKIE_ATTRIBUTES = ["path", "max-age", "expires", "httponly", "samesite", "secure", "domain"];
const REQUEST_HEADERS: Record<string, string> = {
  accept: "text/html",
  cookie: OLD_COOKIE,
  host: "adviente.example",
  "user-agent": "Vitest",
  "x-forwarded-for": "203.0.113.7",
};

type CookieJar = Awaited<ReturnType<typeof cookies>>;
// A page render reads the request cookies; a Server Action reads the mutable jar, whose toString() is Set-Cookie text.
type JarKind = "action" | "request";

function toCookieJar(entries: [name: string, value: string][], kind: JarKind): CookieJar {
  const toText =
    kind === "request"
      ? () => entries.map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join("; ")
      : () =>
          entries
            .map(
              ([name, value]) =>
                `${name}=${encodeURIComponent(value)}; Path=/; Expires=Fri, 04 Dec 2026 10:00:00 GMT; Max-Age=604800; HttpOnly; SameSite=lax`,
            )
            .join("; ");
  return {
    get: (name: string) => {
      const entry = entries.find(([key]) => key === name);
      return entry ? { name: entry[0], value: entry[1] } : undefined;
    },
    getAll: () => entries.map(([name, value]) => ({ name, value })),
    has: (name: string) => entries.some(([key]) => key === name),
    size: entries.length,
    toString: toText,
  } as unknown as CookieJar;
}

function toSentHeaders(): Headers {
  expect(auth.api.getSession).toHaveBeenCalledOnce();
  const argument = vi.mocked(auth.api.getSession).mock.calls[0][0] as unknown as { headers: HeadersInit };
  return new Headers(argument.headers);
}

function toEntries(source: Headers): [string, string][] {
  return [...source.entries()].sort(([a], [b]) => a.localeCompare(b));
}

function expectOnlyNameValuePairs(cookieHeader: null | string) {
  expect(cookieHeader).not.toBeNull();
  const pairs = cookieHeader!.split("; ");
  expect(pairs.map((pair) => pair.split("=")[0])).toEqual(JAR_ENTRIES.map(([name]) => name));
  for (const attribute of COOKIE_ATTRIBUTES) {
    expect(cookieHeader!.toLowerCase()).not.toMatch(new RegExp(`(^|; )${attribute}(=|;|$)`));
  }
}

describe("getSession", () => {
  let requestHeaders: Headers;

  beforeEach(() => {
    vi.clearAllMocks();
    requestHeaders = new Headers(REQUEST_HEADERS);
    vi.mocked(headers).mockResolvedValue(requestHeaders as Awaited<ReturnType<typeof headers>>);
    vi.mocked(cookies).mockResolvedValue(toCookieJar(JAR_ENTRIES, "request"));
    vi.mocked(auth.api.getSession).mockResolvedValue(null);
  });

  it("is wrapped in React's cache", () => {
    expect(cachedFunctions.has(getSession)).toBe(true);
  });

  describe.each<JarKind>(["request", "action"])("with a %s cookie jar", (kind) => {
    beforeEach(() => {
      vi.mocked(cookies).mockResolvedValue(toCookieJar(JAR_ENTRIES, kind));
    });

    it("sends the cookie header built from the jar's name=value pairs, not the request's", async () => {
      await getSession();

      const cookieHeader = toSentHeaders().get("cookie");
      expect(cookieHeader).toBe(EXPECTED_COOKIE);
      expect(cookieHeader).not.toContain("old-token");
    });

    it("sends only name=value pairs, with no cookie attributes", async () => {
      await getSession();

      expectOnlyNameValuePairs(toSentHeaders().get("cookie"));
    });

    it("percent-encodes the values", async () => {
      await getSession();

      const cookieHeader = toSentHeaders().get("cookie")!;
      expect(cookieHeader).toContain(`better-auth.session_token=${NEW_TOKEN_ENCODED}`);
      expect(cookieHeader).not.toContain(NEW_TOKEN);
      expect(cookieHeader).toContain("theme=dark%20mode");
    });

    it("sends no cookie header when the jar is empty, even if the request had one", async () => {
      vi.mocked(cookies).mockResolvedValue(toCookieJar([], kind));

      await getSession();

      const sent = toSentHeaders();
      expect(sent.has("cookie")).toBe(false);
      expect(sent.get("user-agent")).toBe("Vitest");
    });
  });

  it("sends the jar's cookies when the request carried no cookie header", async () => {
    requestHeaders.delete("cookie");

    await getSession();

    expect(toSentHeaders().get("cookie")).toBe(EXPECTED_COOKIE);
  });

  it("keeps every other request header as it was", async () => {
    await getSession();

    const sent = toSentHeaders();
    for (const [name, value] of Object.entries(REQUEST_HEADERS)) {
      if (name !== "cookie") {
        expect(sent.get(name)).toBe(value);
      }
    }
    const sentNames = [...sent.keys()].sort();
    expect(sentNames).toEqual(Object.keys(REQUEST_HEADERS).sort());
  });

  it("does not modify the request headers", async () => {
    const before = toEntries(requestHeaders);
    const mutate = () => {
      throw new Error("the request headers are read-only");
    };
    requestHeaders.set = mutate;
    requestHeaders.append = mutate;
    requestHeaders.delete = mutate;

    await getSession();

    expect(toEntries(requestHeaders)).toEqual(before);
    expect(requestHeaders.get("cookie")).toBe(OLD_COOKIE);
  });

  it("does not modify the request headers when the jar is empty", async () => {
    vi.mocked(cookies).mockResolvedValue(toCookieJar([], "action"));
    const before = toEntries(requestHeaders);

    await getSession();

    expect(toEntries(requestHeaders)).toEqual(before);
  });

  it("returns what better-auth returns", async () => {
    const session = {
      session: { id: "session-1", token: NEW_TOKEN, userId: "user-1" },
      user: { email: "ana@example.com", id: "user-1", role: "USER" },
    };
    vi.mocked(auth.api.getSession).mockResolvedValue(session as never);

    await expect(getSession()).resolves.toBe(session);
  });

  it("returns null when better-auth finds no session", async () => {
    vi.mocked(auth.api.getSession).mockResolvedValue(null);

    await expect(getSession()).resolves.toBeNull();
  });
});
