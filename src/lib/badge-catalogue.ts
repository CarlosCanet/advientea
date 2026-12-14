import type { BadgeKey } from "@/lib/badge-rules";

export interface BadgeCatalogueEntry {
  description: string;
  key: BadgeKey;
  name: string;
}

// Names and descriptions are interface, so changing one is a code change, never a migration. The database only
// records which keys each edition has; an integration test keeps both lists in step.
const EDITION_BADGE_CATALOGUES: Readonly<Record<number, ReadonlyArray<BadgeCatalogueEntry>>> = {
  2026: [
    { description: "Té inscribisTé en la edición", key: "participant", name: "ParticipanTé" },
    { description: "ContasTé la historia de tu Té", key: "story", name: "HistorianTé" },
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
  ],
};

/** The badges of an edition with their texts, in page order; null for an edition without badges. */
export function toEditionBadgeCatalogue(year: number): null | ReadonlyArray<BadgeCatalogueEntry> {
  return EDITION_BADGE_CATALOGUES[year] ?? null;
}
