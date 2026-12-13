import { describe, expect, it } from "vitest";

import { BADGE_RULES, EDITION_BADGE_KEYS } from "@/lib/badge-rules";
import { prisma } from "@/lib/prisma";

// The catalogue comes from the data migrations applied by the global setup, and the per-test reset never touches
// Badge, so these tests read it exactly as the migrations left it. The rules live in code; this file keeps the two
// in step, edition by edition: a key missing or left over on either side fails here.

const EXPECTED_2026 = [
  { description: "Té inscribisTé en la edición", key: "participant", name: "ParticipanTé" },
  { description: "InTéntasTé adivinar", key: "guess-days", name: "AdivinanTé" },
  { description: "AcertasTé el tipo de té", key: "tea-type", name: "InfusanTé" },
  { description: "AcertasTé el nombre del té", key: "tea-name", name: "NombranTé" },
  { description: "AcertasTé ingredienTés", key: "ingredients", name: "IngredianTé" },
  { description: "AcertasTé todo el Té: nombre, tipo e ingredienTés", key: "whole-tea", name: "InTéligenTé" },
  { description: "AcertasTé algo del Té antes de las 13:00 h", key: "early-guess", name: "MadruganTé" },
  { description: "AcertasTé algo del Té en los últimos 15 minutos", key: "late-guess", name: "ApuranTé" },
  { description: "AcertasTé quién era le ProponenTé", key: "author", name: "DeTéctive" },
  { description: "EncabezasTé el ranking del día", key: "daily-leader", name: "Tétera" },
  { description: "Nadie acertó nada de tu Té", key: "unguessed-tea", name: "PaqueTé" },
  { description: "ConTasTé la historia de tu Té", key: "story", name: "HistorianTé" },
];

async function loadCatalogue() {
  return prisma.badge.findMany({ orderBy: [{ year: "asc" }, { order: "asc" }] });
}

function toCodeYears(): Array<number> {
  return Object.keys(EDITION_BADGE_KEYS)
    .map(Number)
    .sort((a, b) => a - b);
}

describe("Badge catalogue", () => {
  it("has rows for exactly the editions the code lists, no more and no fewer", async () => {
    const catalogue = await loadCatalogue();
    const databaseYears = [...new Set(catalogue.map((badge) => badge.year))].sort((a, b) => a - b);

    expect(toCodeYears()).toContain(2026);
    expect(databaseYears).toEqual(toCodeYears());
  });

  it.each(toCodeYears())("lists for %i the same keys as the code, in its order", async (year) => {
    const rows = await prisma.badge.findMany({ orderBy: { order: "asc" }, where: { year } });

    expect(rows.map((badge) => badge.key)).toEqual([...EDITION_BADGE_KEYS[year]]);
  });

  it.each(toCodeYears())("numbers the badges of %i from 1 with no gaps", async (year) => {
    const rows = await prisma.badge.findMany({ orderBy: { order: "asc" }, where: { year } });

    expect(rows.map((badge) => badge.order)).toEqual(rows.map((_, index) => index + 1));
  });

  it("gives every key in the database a rule in the code", async () => {
    const catalogue = await loadCatalogue();
    const withoutRule = catalogue.filter((badge) => !Object.hasOwn(BADGE_RULES, badge.key));

    expect(withoutRule.map((badge) => `${badge.year}/${badge.key}`)).toEqual([]);
  });

  it("gives every key the code lists for an edition a rule", () => {
    const withoutRule = toCodeYears().flatMap((year) =>
      EDITION_BADGE_KEYS[year].filter((key) => !Object.hasOwn(BADGE_RULES, key)).map((key) => `${year}/${key}`),
    );

    expect(withoutRule).toEqual([]);
  });

  it("stores the twelve badges of 2026 with their names and descriptions, in order", async () => {
    const rows = await prisma.badge.findMany({ orderBy: { order: "asc" }, where: { year: 2026 } });

    expect(rows.map(({ description, key, name }) => ({ description, key, name }))).toEqual(EXPECTED_2026);
  });

  it("numbers the twelve badges of 2026 with ApuranTé at 8 and HistorianTé last", async () => {
    const rows = await prisma.badge.findMany({ orderBy: { order: "asc" }, where: { year: 2026 } });

    expect(rows.map(({ key, order }) => [order, key])).toEqual([
      [1, "participant"],
      [2, "guess-days"],
      [3, "tea-type"],
      [4, "tea-name"],
      [5, "ingredients"],
      [6, "whole-tea"],
      [7, "early-guess"],
      [8, "late-guess"],
      [9, "author"],
      [10, "daily-leader"],
      [11, "unguessed-tea"],
      [12, "story"],
    ]);
  });
});
