// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as route from "@/app/api/schedules/badges/route";
import { EditionStatus } from "@/generated/prisma/enums";
import { toEditionBadgeKeys } from "@/lib/badge-rules";
import { getAllEditions } from "@/lib/dal";
import { ConflictError } from "@/lib/errors";
import { reportError } from "@/lib/report-error";
import { recalculateEditionBadges } from "@/lib/services/badge-service";

vi.mock("@/lib/dal", () => ({ getAllEditions: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/report-error", () => ({ reportError: vi.fn() }));
vi.mock("@/lib/services/badge-service", () => ({ recalculateEditionBadges: vi.fn() }));
// The real rules, with a catalogue that tests can widen to see several editions recalculated.
vi.mock("@/lib/badge-rules", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/badge-rules")>();
  return { ...actual, toEditionBadgeKeys: vi.fn(actual.toEditionBadgeKeys) };
});

const { toEditionBadgeKeys: toCodeBadgeKeys } =
  await vi.importActual<typeof import("@/lib/badge-rules")>("@/lib/badge-rules");

const SECRET = "c7f1-a-long-cron-secret-e94b";
const URL = "https://adviente.example/api/schedules/badges";

type LoadedEdition = Awaited<ReturnType<typeof getAllEditions>>[number];

function editionRow(year: number, status: EditionStatus): LoadedEdition {
  return {
    createdAt: new Date(`${year}-10-01T00:00:00Z`),
    name: `Advienté ${year}`,
    status,
    updatedAt: new Date(`${year}-10-01T00:00:00Z`),
    year,
  };
}

function post(authorization?: string): NextRequest {
  const headers = new Headers();
  if (authorization !== undefined) {
    headers.set("authorization", authorization);
  }
  return new NextRequest(URL, { headers, method: "POST" });
}

/** Gives these editions a catalogue, and the rest none. */
function catalogued(years: ReadonlyArray<number>) {
  vi.mocked(toEditionBadgeKeys).mockImplementation((year) => (years.includes(year) ? toCodeBadgeKeys(2026) : []));
}

function yearsRecalculated(): Array<unknown> {
  return vi.mocked(recalculateEditionBadges).mock.calls.map((call) => call[0]);
}

function byYear<T extends { year: number }>(results: Array<T>): Array<T> {
  return results.toSorted((a, b) => a.year - b.year);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(toEditionBadgeKeys).mockImplementation(toCodeBadgeKeys);
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(getAllEditions).mockResolvedValue([
    editionRow(2027, EditionStatus.PREPARING),
    editionRow(2026, EditionStatus.ACTIVE),
    editionRow(2025, EditionStatus.ARCHIVED),
  ]);
  vi.mocked(recalculateEditionBadges).mockResolvedValue({ created: 3, raised: 1, updated: 2 });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the badge schedule route", () => {
  it("answers only POST", () => {
    expect(typeof route.POST).toBe("function");
    expect((route as Record<string, unknown>).GET).toBeUndefined();
  });

  it("is never cached", async () => {
    const response = await route.POST(post(`Bearer ${SECRET}`));
    const forcedDynamic = (route as Record<string, unknown>).dynamic === "force-dynamic";
    const noStore = /no-store/.test(response.headers.get("cache-control") ?? "");

    expect(forcedDynamic || noStore).toBe(true);
  });
});

describe("POST /api/schedules/badges authorisation", () => {
  async function expectRefused(request: NextRequest) {
    const response = await route.POST(request);

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Unauthorized" });
    expect(recalculateEditionBadges).not.toHaveBeenCalled();
    expect(getAllEditions).not.toHaveBeenCalled();
  }

  it("refuses everything when CRON_SECRET is not set", async () => {
    vi.stubEnv("CRON_SECRET", undefined);

    for (const header of [undefined, "Bearer ", "Bearer", "Bearer undefined", `Bearer ${SECRET}`]) {
      await expectRefused(post(header));
    }
  });

  it("refuses everything when CRON_SECRET is empty", async () => {
    vi.stubEnv("CRON_SECRET", "");

    for (const header of [undefined, "", "Bearer ", "Bearer", `Bearer ${SECRET}`]) {
      await expectRefused(post(header));
    }
  });

  it("refuses a request without the header", async () => {
    await expectRefused(post());
  });

  it("refuses a wrong secret", async () => {
    for (const header of [
      "Bearer wrong-secret",
      `Bearer ${SECRET}x`,
      `Bearer ${SECRET.slice(0, -1)}`,
      `Bearer ${SECRET.toUpperCase()}`,
      `Bearer  ${SECRET}`,
      `Bearer ${SECRET}, Bearer ${SECRET}`,
    ]) {
      await expectRefused(post(header));
    }
  });

  it("refuses «Bearer» without a token", async () => {
    for (const header of ["Bearer", "Bearer "]) {
      await expectRefused(post(header));
    }
  });

  it("refuses another scheme or the secret alone", async () => {
    for (const header of [`Basic ${SECRET}`, `bearer ${SECRET}`, `Token ${SECRET}`, SECRET]) {
      await expectRefused(post(header));
    }
  });
});

describe("POST /api/schedules/badges, authorised", () => {
  it("recalculates the active edition with a catalogue and answers with what was saved", async () => {
    const response = await route.POST(post(`Bearer ${SECRET}`));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ results: [{ created: 3, raised: 1, updated: 2, year: 2026 }] });
    expect(yearsRecalculated()).toEqual([2026]);
  });

  it("leaves out an active edition without a catalogue and every edition that is not active", async () => {
    catalogued([2026]);
    vi.mocked(getAllEditions).mockResolvedValue([
      editionRow(2027, EditionStatus.ACTIVE),
      editionRow(2026, EditionStatus.PREPARING),
      editionRow(2025, EditionStatus.ARCHIVED),
    ]);

    const response = await route.POST(post(`Bearer ${SECRET}`));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ results: [] });
    expect(recalculateEditionBadges).not.toHaveBeenCalled();
  });

  it("answers an empty list without editions", async () => {
    vi.mocked(getAllEditions).mockResolvedValue([]);

    const response = await route.POST(post(`Bearer ${SECRET}`));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ results: [] });
  });

  it("recalculates every active edition with a catalogue, one result each", async () => {
    catalogued([2026, 2027]);
    vi.mocked(getAllEditions).mockResolvedValue([
      editionRow(2028, EditionStatus.ACTIVE),
      editionRow(2027, EditionStatus.ACTIVE),
      editionRow(2026, EditionStatus.ACTIVE),
      editionRow(2025, EditionStatus.ARCHIVED),
    ]);
    vi.mocked(recalculateEditionBadges).mockImplementation(async (year) =>
      year === 2026 ? { created: 1, raised: 0, updated: 4 } : { created: 0, raised: 2, updated: 2 },
    );

    const response = await route.POST(post(`Bearer ${SECRET}`));

    expect(response.status).toBe(200);
    const body = (await response.json()) as { results: Array<{ year: number }> };
    expect(byYear(body.results)).toEqual([
      { created: 1, raised: 0, updated: 4, year: 2026 },
      { created: 0, raised: 2, updated: 2, year: 2027 },
    ]);
    expect(yearsRecalculated().toSorted()).toEqual([2026, 2027]);
  });

  it("recalculates the editions one after another, never two at once", async () => {
    catalogued([2026, 2027]);
    vi.mocked(getAllEditions).mockResolvedValue([
      editionRow(2027, EditionStatus.ACTIVE),
      editionRow(2026, EditionStatus.ACTIVE),
    ]);
    let running = 0;
    let mostAtOnce = 0;
    vi.mocked(recalculateEditionBadges).mockImplementation(async () => {
      running += 1;
      mostAtOnce = Math.max(mostAtOnce, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
      return { created: 0, raised: 0, updated: 0 };
    });

    await route.POST(post(`Bearer ${SECRET}`));

    expect(recalculateEditionBadges).toHaveBeenCalledTimes(2);
    expect(mostAtOnce).toBe(1);
  });

  it("skips an edition refused with a ConflictError, warns, and goes on with the rest", async () => {
    catalogued([2026, 2027]);
    vi.mocked(getAllEditions).mockResolvedValue([
      editionRow(2027, EditionStatus.ACTIVE),
      editionRow(2026, EditionStatus.ACTIVE),
    ]);
    const busy = "Ya hay un recálculo de logros en marcha. Espera unos segundos y vuelve a intentarlo.";
    vi.mocked(recalculateEditionBadges).mockImplementation(async (year) => {
      if (year === 2027) {
        throw new ConflictError(busy);
      }
      return { created: 2, raised: 0, updated: 0 };
    });

    const response = await route.POST(post(`Bearer ${SECRET}`));

    expect(response.status).toBe(200);
    const body = (await response.json()) as { results: Array<{ year: number }> };
    expect(byYear(body.results)).toEqual([
      { created: 2, raised: 0, updated: 0, year: 2026 },
      { skipped: busy, year: 2027 },
    ]);
    expect(yearsRecalculated().toSorted()).toEqual([2026, 2027]);
    expect(console.warn).toHaveBeenCalled();
    expect(reportError).not.toHaveBeenCalled();
  });

  it("skips the only edition when it is refused, and still answers 200", async () => {
    vi.mocked(recalculateEditionBadges).mockRejectedValue(
      new ConflictError("La edición 2026 no está activa: los logros solo se conceden con la edición en marcha."),
    );

    const response = await route.POST(post(`Bearer ${SECRET}`));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      results: [
        {
          skipped: "La edición 2026 no está activa: los logros solo se conceden con la edición en marcha.",
          year: 2026,
        },
      ],
    });
  });

  it("reports any other error with the edition's year and answers 500", async () => {
    const failure = new Error("connection refused");
    vi.mocked(recalculateEditionBadges).mockRejectedValue(failure);

    const response = await route.POST(post(`Bearer ${SECRET}`));

    expect(response.status).toBe(500);
    const body = await response.json();
    expect(body).toEqual({ error: "Recalculation failed" });
    expect(JSON.stringify(body)).not.toContain("connection refused");
    expect(reportError).toHaveBeenCalledOnce();
    expect(reportError).toHaveBeenCalledWith("badge-schedule", failure, expect.objectContaining({ year: "2026" }));
  });

  it("reports a failure to read the editions and answers 500 without recalculating anything", async () => {
    const failure = new Error("connection refused");
    vi.mocked(getAllEditions).mockRejectedValue(failure);

    const response = await route.POST(post(`Bearer ${SECRET}`));

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Recalculation failed" });
    expect(recalculateEditionBadges).not.toHaveBeenCalled();
    expect(reportError).toHaveBeenCalledOnce();
    expect(vi.mocked(reportError).mock.calls[0][0]).toBe("badge-schedule");
    expect(vi.mocked(reportError).mock.calls[0][1]).toBe(failure);
    const forcedDynamic = (route as Record<string, unknown>).dynamic === "force-dynamic";
    expect(forcedDynamic || /no-store/.test(response.headers.get("cache-control") ?? "")).toBe(true);
  });

  it("keeps what it already recalculated when a later edition fails", async () => {
    catalogued([2026, 2027]);
    vi.mocked(getAllEditions).mockResolvedValue([
      editionRow(2027, EditionStatus.ACTIVE),
      editionRow(2026, EditionStatus.ACTIVE),
    ]);
    const failure = new Error("connection refused");
    let calls = 0;
    vi.mocked(recalculateEditionBadges).mockImplementation(async () => {
      calls += 1;
      if (calls === 2) {
        throw failure;
      }
      return { created: 1, raised: 0, updated: 0 };
    });

    const response = await route.POST(post(`Bearer ${SECRET}`));

    expect(response.status).toBe(500);
    expect(recalculateEditionBadges).toHaveBeenCalledTimes(2);
    expect(reportError).toHaveBeenCalledOnce();
    expect(vi.mocked(reportError).mock.calls[0][0]).toBe("badge-schedule");
  });
});
