// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { type BadgeCatalogueEntry, toEditionBadgeCatalogue } from "@/lib/badge-catalogue";
import { BADGE_KEYS } from "@/lib/badge-rules";

const EXPECTED_2026: ReadonlyArray<BadgeCatalogueEntry> = [
  { description: "Té inscribisTé en la edición", key: "participant", name: "ParticipanTé" },
  { description: "ConTasTé la historia de tu Té", key: "story", name: "HistorianTé" },
  { description: "InTéntasTé adivinar", key: "guess-days", name: "AdivinanTé" },
  { description: "AcertasTé el tipo de té", key: "tea-type", name: "InfusanTé" },
  { description: "AcertasTé el nombre del té", key: "tea-name", name: "NombranTé" },
  { description: "AcertasTé ingredienTés", key: "ingredients", name: "IngredianTé" },
  { description: "AcertasTé algo del Té antes de las 13:00 h", key: "early-guess", name: "MadruganTé" },
  { description: "AcertasTé algo del Té en los últimos 15 minutos", key: "late-guess", name: "ApuranTé" },
  { description: "Tu mejor día en puntos del Té", key: "whole-tea", name: "InTéligenTé" },
  { description: "AcertasTé quién era le ProponenTé", key: "author", name: "DeTéctive" },
  { description: "EncabezasTé el ranking del día", key: "daily-leader", name: "Tétera" },
  { description: "Nadie acertó nada de tu Té", key: "unguessed-tea", name: "PaqueTé" },
];

function toImports(source: string): Array<{ isTypeOnly: boolean; specifier: string }> {
  const statements = source.matchAll(/(?:^|\n)\s*(import|export)\s+(type\s+)?[^;]*?from\s+["']([^"']+)["']/g);
  const dynamic = source.matchAll(/(?:import\s*\(\s*|require\s*\(\s*|^\s*import\s+)["']([^"']+)["']/gm);
  return [
    ...[...statements].map((match) => ({ isTypeOnly: match[2] !== undefined, specifier: match[3] })),
    ...[...dynamic].map((match) => ({ isTypeOnly: false, specifier: match[1] })),
  ];
}

describe("toEditionBadgeCatalogue", () => {
  it("gives 2026 its twelve badges in page order, with their names and descriptions", () => {
    expect(toEditionBadgeCatalogue(2026)).toEqual(EXPECTED_2026);
  });

  it("describes InTéligenTé by tea points, no longer as the whole tea right", () => {
    const wholeTea = toEditionBadgeCatalogue(2026)?.find((entry) => entry.key === "whole-tea");

    expect(wholeTea).toEqual({ description: "Tu mejor día en puntos del Té", key: "whole-tea", name: "InTéligenTé" });
  });

  it("lists the keys of 2026 exactly as BADGE_KEYS, in the same order", () => {
    expect(toEditionBadgeCatalogue(2026)?.map((entry) => entry.key)).toEqual([...BADGE_KEYS]);
  });

  it.each([2025, 2027, 2024, 0])("has no catalogue for %i", (year) => {
    expect(toEditionBadgeCatalogue(year)).toBeNull();
  });
});

describe("badge-catalogue module", () => {
  // A client component may import the catalogue, so it must not pull the scoring code or anything server-only.
  const source = readFileSync(path.join(process.cwd(), "src", "lib", "badge-catalogue.ts"), "utf8");
  const imports = toImports(source);

  it("imports nothing from the scoring code", () => {
    const specifiers = imports.map((entry) => entry.specifier);

    for (const scoring of ["badge-awards", "tea-guess-scoring"]) {
      expect(specifiers.filter((specifier) => specifier.endsWith(scoring))).toEqual([]);
    }
  });

  it("takes from badge-rules only types", () => {
    const fromRules = imports.filter((entry) => entry.specifier.endsWith("badge-rules"));

    expect(fromRules.every((entry) => entry.isTypeOnly)).toBe(true);
  });

  it("imports nothing server-only", () => {
    const specifiers = imports.map((entry) => entry.specifier);

    for (const specifier of specifiers) {
      expect(specifier.startsWith("node:"), specifier).toBe(false);
      expect(["server-only", "next/headers", "@/lib/prisma", "@/lib/dal", "@/lib/auth"]).not.toContain(specifier);
      expect(specifier.startsWith("@/generated/"), specifier).toBe(false);
    }
  });
});
