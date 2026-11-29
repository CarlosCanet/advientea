import { describe, expect, it } from "vitest";

import { TeaType } from "@/generated/prisma/enums";
import { teaFormSchema } from "@/lib/schemas/tea";

const TEA_TYPE_MESSAGE = "Elige el tipo de té.";
const DESCRIPTION_MESSAGE = "La descripción admite hasta 120 caracteres.";

/** A tea form with every other field valid, shaped as `TeaFormData` in src/lib/types.ts. */
function teaForm(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    addMilk: false,
    canReinfuse: false,
    hasTheine: true,
    infusionTime: 4,
    moreIndications: "Sin azúcar",
    onlyMusic: false,
    storeName: "La tienda de las especias",
    storyPart1: "Érase una vez",
    storyPart2: "un té",
    storyPart3: "que nadie adivinó",
    teaName: "Té de la casa",
    teaType: TeaType.GREEN,
    temperature: 85,
    urlStore: "https://www.example.com/te",
    youtubeURL: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
    ...overrides,
  };
}

function withoutTeaType(): Record<string, unknown> {
  const form = teaForm();
  delete form.teaType;
  return form;
}

/** The messages of the issues at the path of one field, whatever happens to the other fields. */
function messagesAt(field: string, input: unknown): string[] {
  const result = teaFormSchema.safeParse(input);
  if (result.success) {
    return [];
  }
  return result.error.issues
    .filter((issue) => issue.path.length === 1 && issue.path[0] === field)
    .map((issue) => issue.message);
}

function teaTypeMessages(input: unknown): string[] {
  return messagesAt("teaType", input);
}

describe("teaFormSchema: teaType", () => {
  it("accepts a complete form with a type, and keeps the type", () => {
    const result = teaFormSchema.safeParse(teaForm());

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.teaType).toBe(TeaType.GREEN);
    }
  });

  it.each(Object.values(TeaType))("accepts the type %s", (teaType) => {
    const result = teaFormSchema.safeParse(teaForm({ teaType }));

    expect(teaTypeMessages(teaForm({ teaType }))).toEqual([]);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.teaType).toBe(teaType);
    }
  });

  it("refuses a form without a type, with the message at teaType", () => {
    expect(teaFormSchema.safeParse(withoutTeaType()).success).toBe(false);
    expect(teaTypeMessages(withoutTeaType())).toEqual([TEA_TYPE_MESSAGE]);
  });

  it("refuses an undefined type, with the message at teaType", () => {
    expect(teaTypeMessages(teaForm({ teaType: undefined }))).toEqual([TEA_TYPE_MESSAGE]);
  });

  it("refuses an empty type, with the message at teaType", () => {
    expect(teaFormSchema.safeParse(teaForm({ teaType: "" })).success).toBe(false);
    expect(teaTypeMessages(teaForm({ teaType: "" }))).toEqual([TEA_TYPE_MESSAGE]);
  });

  it.each(["PURPLE", "green", "Green", "Verde", "TEA"])(
    "refuses the unknown type %j, with the message at teaType",
    (teaType) => {
      expect(teaFormSchema.safeParse(teaForm({ teaType })).success).toBe(false);
      expect(teaTypeMessages(teaForm({ teaType }))).toEqual([TEA_TYPE_MESSAGE]);
    },
  );

  it("reports the type alongside the errors of other fields", () => {
    expect(teaTypeMessages(teaForm({ teaName: "", teaType: "" }))).toEqual([TEA_TYPE_MESSAGE]);
  });
});

describe("teaFormSchema: description", () => {
  it("accepts a form without a description", () => {
    expect(teaForm()).not.toHaveProperty("description");
    expect(teaFormSchema.safeParse(teaForm()).success).toBe(true);
  });

  it("accepts an undefined description", () => {
    expect(teaFormSchema.safeParse(teaForm({ description: undefined })).success).toBe(true);
  });

  it("accepts an empty description", () => {
    expect(teaFormSchema.safeParse(teaForm({ description: "" })).success).toBe(true);
  });

  it("accepts a description of only whitespace", () => {
    expect(teaFormSchema.safeParse(teaForm({ description: "   " })).success).toBe(true);
  });

  it("trims the description", () => {
    const result = teaFormSchema.safeParse(teaForm({ description: "  Rooibos con canela \n" }));

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.description).toBe("Rooibos con canela");
    }
  });

  it("accepts a description of exactly 120 characters", () => {
    const description = "a".repeat(120);
    const result = teaFormSchema.safeParse(teaForm({ description }));

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.description).toBe(description);
    }
  });

  it("counts the length after trimming", () => {
    const description = "b".repeat(120);
    const result = teaFormSchema.safeParse(teaForm({ description: `   ${description}   ` }));

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.description).toBe(description);
    }
  });

  it("refuses a description of 121 characters, with the message at description", () => {
    const input = teaForm({ description: "c".repeat(121) });

    expect(teaFormSchema.safeParse(input).success).toBe(false);
    expect(messagesAt("description", input)).toEqual([DESCRIPTION_MESSAGE]);
  });

  it("refuses 121 characters even with surrounding whitespace", () => {
    expect(messagesAt("description", teaForm({ description: ` ${"d".repeat(121)} ` }))).toEqual([DESCRIPTION_MESSAGE]);
  });

  it("counts accented letters as one character each", () => {
    expect(teaFormSchema.safeParse(teaForm({ description: "é".repeat(120) })).success).toBe(true);
    expect(messagesAt("description", teaForm({ description: "é".repeat(121) }))).toEqual([DESCRIPTION_MESSAGE]);
  });

  it("refuses the 298-character name of 2025 as a description", () => {
    expect(messagesAt("description", teaForm({ description: "x".repeat(298) }))).toEqual([DESCRIPTION_MESSAGE]);
  });

  it("reports the description alongside the errors of other fields", () => {
    expect(messagesAt("description", teaForm({ description: "e".repeat(121), teaType: "" }))).toEqual([
      DESCRIPTION_MESSAGE,
    ]);
  });
});
