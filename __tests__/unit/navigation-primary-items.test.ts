import { AwardIcon } from "lucide-react";
import { describe, expect, it } from "vitest";

import { toPrimaryItems } from "@/components/navigation/navigation";

const labels = (signedIn: boolean, canSeeRanking: boolean) =>
  toPrimaryItems(signedIn, canSeeRanking).map((item) => item.label);

describe("toPrimaryItems", () => {
  it("shows only the calendar and the timer without a session", () => {
    expect(labels(false, false)).toEqual(["Calendario", "Témporizador"]);
  });

  it("never shows «Logros» without a session", () => {
    expect(labels(false, true)).not.toContain("Logros");
    expect(labels(false, false)).not.toContain("Logros");
  });

  it("shows «Logros» between the ranking and «Mi Té» to a signed-in player who sees the ranking", () => {
    expect(labels(true, true)).toEqual(["Calendario", "Ranking", "Logros", "Mi Té", "Témporizador"]);
  });

  it("shows «Logros» after the calendar to a signed-in user who does not see the ranking", () => {
    expect(labels(true, false)).toEqual(["Calendario", "Logros", "Mi Té", "Témporizador"]);
  });

  it.each([true, false])("links «Logros» to /achievements with the award icon (canSeeRanking %s)", (canSeeRanking) => {
    const item = toPrimaryItems(true, canSeeRanking).find((entry) => entry.label === "Logros");

    expect(item).toBeDefined();
    expect(item?.href).toBe("/achievements");
    expect(item?.icon).toBe(AwardIcon);
  });
});
