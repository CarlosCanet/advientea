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
  BLACK: "Té Negro",
  BLEND: "Mezcla",
  CHAI: "Chai",
  GREEN: "Té Verde",
  HERBAL: "Infusión",
  MATCHA: "Matcha",
  MATE: "Mate",
  OOLONG: "Té Azul (Oolong)",
  RED: "Té Rojo (Pu-Ehr)",
  ROOIBOS: "Rooibos",
  WHITE: "Té Blanco",
};

/** Every tea type as a select option, sorted by its label. */
export function toTeaTypeOptions(): SelectOption[] {
  return Object.values(TeaType)
    .map((value) => ({ id: value, name: TEA_TYPE_LABELS[value] ?? value }))
    .toSorted((first, second) => first.name.localeCompare(second.name));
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

export { cn } from "cn";
