import { describe, expect, it } from "vitest";

import { toEditionBadgeCatalogue } from "@/lib/badge-catalogue";
import { BADGE_KEYS, BADGE_RULES, EDITION_BADGE_KEYS } from "@/lib/badge-rules";
import { prisma } from "@/lib/prisma";

// The catalogue rows come from the data migrations applied by the global setup, and the per-test reset never touches
// Badge, so these tests read them exactly as the migrations left them. The database keeps only which badges each
// edition has; names, descriptions and page order live in the code (`badge-catalogue.ts`, whose texts its unit test
// checks). This file keeps the database, the code catalogue and the rules in step: a key missing or left over on any
// side fails here.

async function loadDatabaseKeys(year: number): Promise<Array<string>> {
  const rows = await prisma.badge.findMany({ where: { year } });
  return rows.map((badge) => badge.key).sort();
}

function toCodeYears(): Array<number> {
  return Object.keys(EDITION_BADGE_KEYS)
    .map(Number)
    .sort((a, b) => a - b);
}

describe("Badge catalogue", () => {
  it("has rows for exactly the editions the code lists, no more and no fewer", async () => {
    const catalogue = await prisma.badge.findMany();
    const databaseYears = [...new Set(catalogue.map((badge) => badge.year))].sort((a, b) => a - b);

    expect(toCodeYears()).toContain(2026);
    expect(databaseYears).toEqual(toCodeYears());
  });

  it("stores for 2026 exactly the keys of the code catalogue", async () => {
    const codeKeys = (toEditionBadgeCatalogue(2026) ?? []).map((entry) => entry.key);

    expect(codeKeys).toHaveLength(12);
    expect(await loadDatabaseKeys(2026)).toEqual(codeKeys.toSorted());
  });

  it("lists in the code catalogue of 2026 exactly BADGE_KEYS, in the same order", () => {
    expect(toEditionBadgeCatalogue(2026)?.map((entry) => entry.key)).toEqual([...BADGE_KEYS]);
  });

  it.each(toCodeYears())("gives %i a code catalogue with the same keys as the database", async (year) => {
    const codeKeys = (toEditionBadgeCatalogue(year) ?? []).map((entry) => entry.key);

    expect(codeKeys.length).toBeGreaterThan(0);
    expect(await loadDatabaseKeys(year)).toEqual(codeKeys.toSorted());
  });

  it("gives every key in the database a rule in the code", async () => {
    const catalogue = await prisma.badge.findMany();
    const withoutRule = catalogue.filter((badge) => !Object.hasOwn(BADGE_RULES, badge.key));

    expect(withoutRule.map((badge) => `${badge.year}/${badge.key}`)).toEqual([]);
  });

  it("gives every key of the code catalogue of 2026 a rule", () => {
    const withoutRule = (toEditionBadgeCatalogue(2026) ?? []).filter((entry) => !Object.hasOwn(BADGE_RULES, entry.key));

    expect(withoutRule.map((entry) => entry.key)).toEqual([]);
  });

  it("keeps in Badge only the year, the key and the timestamps: no name, description or order", async () => {
    const columns = await prisma.$queryRaw<Array<{ column_name: string }>>`
      SELECT "column_name" FROM "information_schema"."columns"
      WHERE "table_schema" = current_schema() AND "table_name" = 'Badge'
    `;

    expect(columns.map((column) => column.column_name).sort()).toEqual(["createdAt", "key", "updatedAt", "year"]);
  });
});
