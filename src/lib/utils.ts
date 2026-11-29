import { EditionStatus, IngredientCategory } from "@/generated/prisma/enums";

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
  FRUIT: "Infusión de frutas",
  GREEN: "Té Verde",
  HERBAL: "Infusión",
  MATCHA: "Matcha",
  MATE: "Mate",
  OOLONG: "Té Azul (Oolong)",
  RED: "Té Rojo (Pu-erh)",
  ROOIBOS: "Rooibos",
  WHITE: "Té Blanco",
};

export const EDITION_STATUS_LABELS: Record<EditionStatus, string> = {
  [EditionStatus.ACTIVE]: "Activa",
  [EditionStatus.ARCHIVED]: "Archivada",
  [EditionStatus.PREPARING]: "En preparación",
};

export const INGREDIENT_CATEGORY_LABELS: Record<IngredientCategory, string> = {
  [IngredientCategory.BASE]: "Bases",
  [IngredientCategory.FLOWER]: "Flores",
  [IngredientCategory.FRUIT]: "Frutas y cítricos",
  [IngredientCategory.HERB]: "Hierbas, hojas y raíces",
  [IngredientCategory.NUT_SEED_GRAIN]: "Frutos secos, semillas y cereales",
  [IngredientCategory.SPICE]: "Especias",
  [IngredientCategory.SWEET]: "Dulces y otros",
  [IngredientCategory.VEGETABLE]: "Verduras y algas",
};

export type ParticipantNameSource = { guestName: null | string; user: null | { username: string } };

/** The name a participation goes by: the account's username, else the guest's name. Null when the account was deleted. */
export function toParticipantName(participation: ParticipantNameSource): null | string {
  return participation.user?.username ?? participation.guestName;
}
