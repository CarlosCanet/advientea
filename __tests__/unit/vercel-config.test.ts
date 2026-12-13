// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const config = JSON.parse(readFileSync(path.join(process.cwd(), "vercel.json"), "utf8")) as Record<string, unknown>;

describe("vercel.json", () => {
  it("schedules the badge recalculation at 20:01 and 20:31 Madrid every December day, by POST", () => {
    expect(config.schedules).toEqual({
      "badges-recalculation": {
        path: "/api/schedules/badges",
        requestMethod: "POST",
        schedule: "1,31 20 * 12 *",
        timezone: "Europe/Madrid",
      },
    });
  });

  it("adds no jitter to the schedule", () => {
    const schedules = config.schedules as Record<string, Record<string, unknown>>;

    expect(schedules["badges-recalculation"]).not.toHaveProperty("jitter");
  });

  it("uses no legacy crons", () => {
    expect(config).not.toHaveProperty("crons");
  });

  it("keeps what was already there", () => {
    expect(config.$schema).toBe("https://openapi.vercel.sh/vercel.json");
    expect(config.git).toEqual({ deploymentEnabled: { "shadcn-*": false } });
  });
});
