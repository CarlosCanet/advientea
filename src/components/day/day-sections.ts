/** The ids of the day's section headings, which label the sections and their phone tabs' panels. */
export const DAY_SECTION_IDS = {
  guess: "adivinate",
  informate: "informate",
  /** The tea form's "Cómo va tu día" card, in the place of the game. */
  progress: "tu-dia",
  story: "historia",
} as const;

/** A section of the day, as a phone tab: one shows at a time below `lg`. */
export type DayTab = keyof typeof DAY_SECTION_IDS;

/** The edition page's sections, as phone tabs on the same bar as the day's. */
export type EditionTab = "days" | "notices" | "people";

/** Any section the phone tab bar can switch to. */
export type SectionTab = DayTab | EditionTab;

export const INFORMATE_SECTION = "informate";
