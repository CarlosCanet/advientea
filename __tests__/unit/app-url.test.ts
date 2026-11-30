// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

/** BETTER_AUTH_URL with a path and a trailing slash: only its origin may reach a link. */
const BASE_URL = "https://base-url.example.test/some/path/";
const BASE_ORIGIN = "https://base-url.example.test";

const STAGING_HOST = "staging-adviente.vercel.app";
const PRODUCTION_HOST = "adviente.vercel.app";
const PREVIEW_HOST = "advientea-git-feat-x-carloscs-projects-ed0bbe86.vercel.app";

type Host = null | string | undefined;

/** The env is set before the module loads, so it does not matter whether it reads it at load or at call. */
async function loadToAppUrl(vercelEnv: string | undefined, betterAuthUrl = BASE_URL) {
  vi.stubEnv("VERCEL_ENV", vercelEnv);
  vi.stubEnv("BETTER_AUTH_URL", betterAuthUrl);
  vi.resetModules();
  const { toAppUrl } = await import("@/lib/app-url");
  return toAppUrl;
}

function label(host: Host) {
  return host === null ? "(null)" : host === undefined ? "(undefined)" : JSON.stringify(host);
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("toAppUrl", () => {
  describe("VERCEL_ENV=production", () => {
    it.each<[string, Host]>(
      [PRODUCTION_HOST, STAGING_HOST, PREVIEW_HOST, "localhost:3700", "evil.example", "", null, undefined].map(
        (host) => [label(host), host],
      ),
    )("always answers the origin of BETTER_AUTH_URL, for the host %s", async (_label, host) => {
      const toAppUrl = await loadToAppUrl("production");

      expect(toAppUrl(host)).toBe(BASE_ORIGIN);
    });

    it("answers the origin of whatever BETTER_AUTH_URL is", async () => {
      const toAppUrl = await loadToAppUrl("production", "https://adviente.carlosca.net");

      expect(toAppUrl(STAGING_HOST)).toBe("https://adviente.carlosca.net");
    });
  });

  describe("VERCEL_ENV=preview", () => {
    it.each([
      [STAGING_HOST, `https://${STAGING_HOST}`],
      [PREVIEW_HOST, `https://${PREVIEW_HOST}`],
      [
        "advientea-a1b2c3d4e-carloscs-projects-ed0bbe86.vercel.app",
        "https://advientea-a1b2c3d4e-carloscs-projects-ed0bbe86.vercel.app",
      ],
      [
        "advientea-x-carloscs-projects-ed0bbe86.vercel.app",
        "https://advientea-x-carloscs-projects-ed0bbe86.vercel.app",
      ],
    ])("answers https://<host> for the allowed host %s", async (host, origin) => {
      const toAppUrl = await loadToAppUrl("preview");

      expect(toAppUrl(host)).toBe(origin);
    });

    it("accepts a preview host in another case", async () => {
      const toAppUrl = await loadToAppUrl("preview");
      const host = PREVIEW_HOST.toUpperCase();

      const url = toAppUrl(host);

      expect(url.toLowerCase()).toBe(`https://${PREVIEW_HOST}`);
    });

    it.each<[string, Host]>(
      [
        PRODUCTION_HOST,
        "localhost:3700",
        "evil.example",
        "evil.vercel.app",
        "advientea-git-x-someone-else.vercel.app",
        "advientea--carloscs-projects-ed0bbe86.vercel.app",
        "advientea-git_x-carloscs-projects-ed0bbe86.vercel.app",
        `${PREVIEW_HOST}.evil.example`,
        `evil-${PREVIEW_HOST}`,
        `${STAGING_HOST}.evil.example`,
        `evil${STAGING_HOST}`,
        "",
        null,
        undefined,
      ].map((host) => [label(host), host]),
    )("falls back to the origin of BETTER_AUTH_URL for %s", async (_label, host) => {
      const toAppUrl = await loadToAppUrl("preview");

      expect(toAppUrl(host)).toBe(BASE_ORIGIN);
    });
  });

  describe.each([
    ["VERCEL_ENV unset", undefined],
    ["VERCEL_ENV=development", "development"],
  ])("%s (local)", (_name, vercelEnv) => {
    it.each([
      ["localhost:3700", "http://localhost:3700"],
      ["localhost:4123", "http://localhost:4123"],
      ["localhost:3000", "http://localhost:3000"],
    ])("answers http://<host> for %s", async (host, origin) => {
      const toAppUrl = await loadToAppUrl(vercelEnv);

      expect(toAppUrl(host)).toBe(origin);
    });

    it.each<[string, Host]>(
      [
        PRODUCTION_HOST,
        STAGING_HOST,
        PREVIEW_HOST,
        "evil.example",
        "localhost",
        "localhost:",
        "localhost:abc",
        "localhost:3700.evil.example",
        "evil.localhost:3700",
        "127.0.0.1:3700",
        "",
        null,
        undefined,
      ].map((host) => [label(host), host]),
    )("falls back to the origin of BETTER_AUTH_URL for %s", async (_label, host) => {
      const toAppUrl = await loadToAppUrl(vercelEnv);

      expect(toAppUrl(host)).toBe(BASE_ORIGIN);
    });
  });

  it("never ends with a slash", async () => {
    for (const vercelEnv of ["production", "preview", undefined]) {
      const toAppUrl = await loadToAppUrl(vercelEnv);
      for (const host of [STAGING_HOST, PREVIEW_HOST, "localhost:3700", "evil.example", null]) {
        expect(toAppUrl(host).endsWith("/")).toBe(false);
      }
    }
  });
});
