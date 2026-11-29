/** The fields a tea needs before its day can open, in the order the phrase names them. */
export type TeaField = "infusionTime" | "ingredients" | "name" | "teaType" | "temperature";

export type TeaStatus = "complete" | "incomplete" | "missing";

/** What the completeness reads from a tea; `ingredientCount` is how many ingredients it lists. */
export interface TeaCompletenessInput {
  infusionTime: null | number;
  ingredientCount: number;
  name: null | string;
  teaType: null | string;
  temperature: null | number;
}

export interface TeaCompleteness {
  /** How many of the five required fields are filled: 0 when there is no tea. */
  filled: number;
  /** «Completo», «Sin té» or «Falta …». */
  label: string;
  /** The required fields still empty, in `TEA_FIELDS` order; all five when there is no tea. */
  missing: Array<TeaField>;
  status: TeaStatus;
}

export type DayFill = "complete" | "free" | "incomplete";

export type DayTime = "future" | "past" | "today";

export interface DayStripInput {
  dayNumber: number;
  /** The day has opened (its date has come, or the edition is archived). */
  isOpened: boolean;
  /** Whether someone holds the day; `teaStatus` is ignored when nobody does. */
  isHeld: boolean;
  teaStatus: TeaStatus;
}

export interface DayStripState {
  dayNumber: number;
  fill: DayFill;
  time: DayTime;
}

export const TEA_FIELDS: ReadonlyArray<TeaField> = ["name", "teaType", "temperature", "infusionTime", "ingredients"];

const TEA_FIELD_NAMES: Record<TeaField, string> = {
  infusionTime: "tiempo",
  ingredients: "ingredientes",
  name: "nombre",
  teaType: "tipo",
  temperature: "temperatura",
};

function isFilled(field: TeaField, tea: TeaCompletenessInput): boolean {
  switch (field) {
    case "infusionTime":
      return tea.infusionTime !== null && tea.infusionTime > 0;
    case "ingredients":
      return tea.ingredientCount > 0;
    case "name":
      return tea.name !== null && tea.name.trim() !== "";
    case "teaType":
      return tea.teaType !== null && tea.teaType !== "";
    case "temperature":
      return tea.temperature !== null && tea.temperature > 0;
  }
}

/** «a», «a y b», «a, b y c»; «y» turns into «e» before a word that starts with an /i/ sound. */
function toSpanishList(words: Array<string>): string {
  if (words.length <= 1) {
    return words.join("");
  }
  const last = words[words.length - 1];
  const conjunction = /^h?i(?![aeiouáéíóú])/i.test(last) ? "e" : "y";
  return `${words.slice(0, -1).join(", ")} ${conjunction} ${last}`;
}

/** What a participation's tea still lacks; null means the participant has not uploaded one. */
export function toTeaCompleteness(tea: null | TeaCompletenessInput): TeaCompleteness {
  if (tea === null) {
    return { filled: 0, label: "Sin té", missing: [...TEA_FIELDS], status: "missing" };
  }
  const missing = TEA_FIELDS.filter((field) => !isFilled(field, tea));
  if (missing.length === 0) {
    return { filled: TEA_FIELDS.length, label: "Completo", missing, status: "complete" };
  }
  return {
    filled: TEA_FIELDS.length - missing.length,
    // «Falta tipo», but «Faltan ingredientes» and «Faltan temperatura y tiempo»: the verb agrees with what is missing.
    label: `${missing.length > 1 || missing[0] === "ingredients" ? "Faltan" : "Falta"} ${toSpanishList(missing.map((field) => TEA_FIELD_NAMES[field]))}`,
    missing,
    status: "incomplete",
  };
}

/**
 * A day of the strip on its two axes: who holds it and how far their tea is, and where it falls in time.
 * `todayNumber` is the edition's day for today, or null when today is not a day of the edition.
 */
export function toDayStripState(day: DayStripInput, todayNumber: null | number): DayStripState {
  let fill: DayFill = "free";
  if (day.isHeld) {
    fill = day.teaStatus === "complete" ? "complete" : "incomplete";
  }
  let time: DayTime = "future";
  if (day.dayNumber === todayNumber) {
    time = "today";
  } else if (day.isOpened || (todayNumber !== null && day.dayNumber < todayNumber)) {
    time = "past";
  }
  return { dayNumber: day.dayNumber, fill, time };
}
