import type { TeaInfoActionResponse } from "@/lib/types";

/** A field the save can report an error on. */
export type TeaFieldName = keyof NonNullable<NonNullable<TeaInfoActionResponse["errors"]>["properties"]>;

/** How each part of the form ties its controls to their ids and errors. */
export interface TeaFieldHelpers {
  errorOf: (name: TeaFieldName) => string | undefined;
  /** The id of the element that shows a field's error. */
  errorIdOf: (name: TeaFieldName) => string;
  fieldId: (name: string) => string;
  /** The props that tie a control to its error. */
  invalidProps: (
    name: TeaFieldName,
    describedBy?: string,
  ) => { "aria-describedby": string | undefined; "aria-invalid": true | undefined };
}

/** The text fields, which stay uncontrolled: the form follows them through its change events. */
export const TEA_TEXT_FIELDS = [
  "description",
  "infusionTime",
  "moreIndications",
  "storeName",
  "storyPart1",
  "storyPart2",
  "storyPart3",
  "teaName",
  "temperature",
  "urlStore",
  "youtubeURL",
] as const;

export type TeaTextFieldName = (typeof TEA_TEXT_FIELDS)[number];

export type TeaTextFields = Record<TeaTextFieldName, string>;

export function isTeaTextFieldName(name: string): name is TeaTextFieldName {
  return (TEA_TEXT_FIELDS as readonly string[]).includes(name);
}
