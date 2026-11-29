import { createCn } from "cn/config";

import type { SelectOption } from "@/lib/types";

import { EditionStatus, TeaType } from "@/generated/prisma/enums";

export function getYouTubeId(url: string): null | string {
  if (!url) return null;

  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = url.match(regExp);

  return match && match[2].length === 11 ? match[2] : null;
}

export function cleanGuessName(teaName: string): string {
  if (!teaName) return "";

  return teaName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export const TEA_TYPE_LABELS: Record<string, string> = {
  BLACK: "Té negro",
  BLEND: "Mezcla",
  CHAI: "Chai",
  GREEN: "Té verde",
  HERBAL: "Infusión de hierbas",
  MATCHA: "Matcha",
  MATE: "Mate",
  OOLONG: "Té azul (Oolong)",
  RED: "Té rojo (Pu-erh)",
  ROOIBOS: "Rooibos",
  WHITE: "Té blanco",
};

/** The order the selects list the types in: the teas first, then the other plants, «Mezcla» last. */
const TEA_TYPE_ORDER: readonly TeaType[] = [
  "BLACK",
  "GREEN",
  "WHITE",
  "OOLONG",
  "RED",
  "MATCHA",
  "MATE",
  "ROOIBOS",
  "CHAI",
  "HERBAL",
  "BLEND",
];

/** Every tea type the database knows as a select option, in TEA_TYPE_ORDER; a type missing there goes last. */
export function toTeaTypeOptions(): SelectOption[] {
  const rank = (value: TeaType) => {
    const index = TEA_TYPE_ORDER.indexOf(value);
    return index === -1 ? TEA_TYPE_ORDER.length : index;
  };
  return Object.values(TeaType)
    .toSorted((first, second) => rank(first) - rank(second))
    .map((value) => ({ id: value, name: TEA_TYPE_LABELS[value] ?? value }));
}

export const EDITION_STATUS_LABELS: Record<EditionStatus, string> = {
  [EditionStatus.ACTIVE]: "Activa",
  [EditionStatus.ARCHIVED]: "Archivada",
  [EditionStatus.PREPARING]: "En preparación",
};

export type ParticipantNameSource = { guestName: null | string; user: null | { username: string } };

/** The name a participation goes by: the account's username, else the guest's name. Null when the account was deleted. */
export function toParticipantName(participation: ParticipantNameSource): null | string {
  return participation.user?.username ?? participation.guestName;
}

// The page widths of globals.css, so that a width and its override (`max-w-reading`, `max-w-none`) merge. Only this
// `cn` knows them: most ui files import `cn` from "cn" directly, which does not merge max-w-narrow/reading/wide/shell.
export const cn = createCn({ extend: { theme: { container: ["narrow", "reading", "wide", "shell"] } } });
