// @vitest-environment node
import { readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  MAX_RESENDS,
  PENDING_LIFETIME_SECONDS,
  RESEND_COOLDOWN_SECONDS,
  type ResendButtonState,
  toCountdownLabel,
  toResendButtonState,
} from "@/lib/verification-resend";

type ButtonInput = Parameters<typeof toResendButtonState>[0];

/** The precedence the spec gives, written out once so the whole matrix can be checked against it. */
function expectedState({ expired, isPending, resendsLeft, secondsLeft }: ButtonInput): ResendButtonState {
  if (expired) {
    return "expired";
  }
  if (resendsLeft <= 0) {
    return "exhausted";
  }
  if (isPending) {
    return "pending";
  }
  if (secondsLeft > 0) {
    return "waiting";
  }
  return "ready";
}

describe("shared limits", () => {
  it("waits 60 seconds between two sends", () => {
    expect(RESEND_COOLDOWN_SECONDS).toBe(60);
  });

  it("allows 3 resends from one pending verification", () => {
    expect(MAX_RESENDS).toBe(3);
  });

  it("keeps a pending verification for one hour", () => {
    expect(PENDING_LIFETIME_SECONDS).toBe(3600);
  });

  it("imports nothing a client component cannot load: no Node built-in, no request or database module", () => {
    // A client component imports this module, so a server-only import would break the browser bundle.
    const source = readFileSync(path.join(process.cwd(), "src", "lib", "verification-resend.ts"), "utf8");
    const specifiers = [
      ...source.matchAll(/(?:from\s+|import\s*\(\s*|import\s+|require\s*\(\s*)["']([^"']+)["']/g),
    ].map((match) => match[1]);
    const builtins = new Set(builtinModules.flatMap((name) => [name, `node:${name}`]));

    for (const specifier of specifiers) {
      expect(specifier.startsWith("node:"), specifier).toBe(false);
      expect(builtins.has(specifier), specifier).toBe(false);
      expect(["next/headers", "@/lib/prisma", "@/lib/dal", "@/lib/auth"]).not.toContain(specifier);
    }
  });
});

describe("toCountdownLabel", () => {
  it.each<[number, string]>([
    [0, "0:00"],
    [5, "0:05"],
    [59.2, "1:00"],
    [60, "1:00"],
    [61, "1:01"],
    [600, "10:00"],
  ])("shows %s seconds as %s", (seconds, label) => {
    expect(toCountdownLabel(seconds)).toBe(label);
  });

  it.each<[number, string]>([
    [0.001, "0:01"],
    [0.5, "0:01"],
    [1, "0:01"],
    [9, "0:09"],
    [10, "0:10"],
    [58.0001, "0:59"],
    [59, "0:59"],
    [60.5, "1:01"],
    [119, "1:59"],
    [120, "2:00"],
    [599.9, "10:00"],
    [601, "10:01"],
    [3599, "59:59"],
    [3600, "60:00"],
    [3661, "61:01"],
  ])("rounds %s seconds up and shows them as m:ss, %s", (seconds, label) => {
    expect(toCountdownLabel(seconds)).toBe(label);
  });

  it.each<[string, number]>([
    ["-1", -1],
    ["-0.5", -0.5],
    ["-0", -0],
    ["-59.2", -59.2],
    ["-600", -600],
    ["-Infinity", Number.NEGATIVE_INFINITY],
    ["NaN", Number.NaN],
  ])("shows %s as 0:00", (_label, seconds) => {
    expect(toCountdownLabel(seconds)).toBe("0:00");
  });
});

describe("toResendButtonState", () => {
  const READY: ButtonInput = { expired: false, isPending: false, resendsLeft: 3, secondsLeft: 0 };

  it("is ready when nothing holds the button back", () => {
    expect(toResendButtonState(READY)).toBe("ready");
  });

  it.each([[0], [-1], [-5]])("is ready once the countdown is at %s", (secondsLeft) => {
    expect(toResendButtonState({ ...READY, secondsLeft })).toBe("ready");
  });

  it.each([[0.001], [1], [59], [60]])("waits while %s seconds are left", (secondsLeft) => {
    expect(toResendButtonState({ ...READY, secondsLeft })).toBe("waiting");
  });

  it("is pending while the action runs", () => {
    expect(toResendButtonState({ ...READY, isPending: true })).toBe("pending");
  });

  it("is pending while the action runs, even with a countdown still going", () => {
    expect(toResendButtonState({ ...READY, isPending: true, secondsLeft: 30 })).toBe("pending");
  });

  it.each([[0], [-1]])("is exhausted with %s resends left", (resendsLeft) => {
    expect(toResendButtonState({ ...READY, resendsLeft })).toBe("exhausted");
  });

  it("is exhausted before pending or waiting", () => {
    expect(toResendButtonState({ ...READY, isPending: true, resendsLeft: 0, secondsLeft: 30 })).toBe("exhausted");
  });

  it("is ready with a single resend left", () => {
    expect(toResendButtonState({ ...READY, resendsLeft: 1 })).toBe("ready");
  });

  it("is expired before anything else", () => {
    expect(toResendButtonState({ expired: true, isPending: false, resendsLeft: 3, secondsLeft: 0 })).toBe("expired");
    expect(toResendButtonState({ expired: true, isPending: true, resendsLeft: 0, secondsLeft: 30 })).toBe("expired");
  });

  const MATRIX: ButtonInput[] = [false, true].flatMap((expired) =>
    [false, true].flatMap((isPending) =>
      [-1, 0, 1, 2, 3].flatMap((resendsLeft) =>
        [Number.NEGATIVE_INFINITY, -1, 0, 0.001, 1, 59.5, 60].map((secondsLeft) => ({
          expired,
          isPending,
          resendsLeft,
          secondsLeft,
        })),
      ),
    ),
  );

  it.each(MATRIX.map((input) => [JSON.stringify(input), input] as const))(
    "follows the precedence expired, exhausted, pending, waiting, ready for %s",
    (_label, input) => {
      expect(toResendButtonState(input)).toBe(expectedState(input));
    },
  );
});
