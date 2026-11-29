/** The ids of the day's section headings, which label the sections and their phone tabs' panels. */
export const DAY_SECTION_IDS = {
  guess: "adivinate",
  informate: "informate",
  story: "historia",
} as const;

/** A section of the day, as a phone tab: one shows at a time below `lg`. */
export type DayTab = keyof typeof DAY_SECTION_IDS;

export const INFORMATE_SECTION = "informate";
