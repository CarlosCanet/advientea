import { describe, expect, it } from "vitest";

import { TEA_FIELDS, toDayStripState, toTeaCompleteness } from "@/lib/edition-view";

type TeaInput = NonNullable<Parameters<typeof toTeaCompleteness>[0]>;
type DayInput = Parameters<typeof toDayStripState>[0];

const ALL_FIELDS = ["name", "teaType", "temperature", "infusionTime", "ingredients"];

function tea(overrides: Partial<TeaInput> = {}): TeaInput {
  return { infusionTime: 3, ingredientCount: 2, name: "Sencha", teaType: "GREEN", temperature: 80, ...overrides };
}

describe("TEA_FIELDS", () => {
  it("lists the five fields in order", () => {
    expect(TEA_FIELDS).toEqual(ALL_FIELDS);
  });
});

describe("toTeaCompleteness", () => {
  it("says «Sin té» for no tea, with every field missing", () => {
    expect(toTeaCompleteness(null)).toEqual({ filled: 0, label: "Sin té", missing: ALL_FIELDS, status: "missing" });
  });

  it("says «Completo» when every field is filled", () => {
    expect(toTeaCompleteness(tea())).toEqual({ filled: 5, label: "Completo", missing: [], status: "complete" });
  });

  it("counts the smallest positive values as filled", () => {
    expect(toTeaCompleteness(tea({ infusionTime: 0.5, ingredientCount: 1, temperature: 1 })).status).toBe("complete");
  });

  it.each([
    ["name", { name: null }, "Falta nombre"],
    ["name", { name: "" }, "Falta nombre"],
    ["name", { name: "   " }, "Falta nombre"],
    ["name", { name: "\t\n" }, "Falta nombre"],
    ["teaType", { teaType: null }, "Falta tipo"],
    ["teaType", { teaType: "" }, "Falta tipo"],
    ["temperature", { temperature: null }, "Falta temperatura"],
    ["temperature", { temperature: 0 }, "Falta temperatura"],
    ["temperature", { temperature: -5 }, "Falta temperatura"],
    ["infusionTime", { infusionTime: null }, "Falta tiempo"],
    ["infusionTime", { infusionTime: 0 }, "Falta tiempo"],
    ["infusionTime", { infusionTime: -1 }, "Falta tiempo"],
    ["ingredients", { ingredientCount: 0 }, "Faltan ingredientes"],
  ] satisfies [string, Partial<TeaInput>, string][])("misses %s with %j", (field, overrides, label) => {
    expect(toTeaCompleteness(tea(overrides))).toEqual({ filled: 4, label, missing: [field], status: "incomplete" });
  });

  it("joins two fields with «y»", () => {
    expect(toTeaCompleteness(tea({ infusionTime: 0, temperature: 0 }))).toEqual({
      filled: 3,
      label: "Faltan temperatura y tiempo",
      missing: ["temperature", "infusionTime"],
      status: "incomplete",
    });
    expect(toTeaCompleteness(tea({ name: " ", teaType: "" })).label).toBe("Faltan nombre y tipo");
  });

  it("joins with «e» before «ingredientes»", () => {
    expect(toTeaCompleteness(tea({ ingredientCount: 0, temperature: null }))).toEqual({
      filled: 3,
      label: "Faltan temperatura e ingredientes",
      missing: ["temperature", "ingredients"],
      status: "incomplete",
    });
    expect(toTeaCompleteness(tea({ ingredientCount: 0, name: null })).label).toBe("Faltan nombre e ingredientes");
  });

  it("joins three fields with commas and a final «y»", () => {
    expect(toTeaCompleteness(tea({ name: null, teaType: null, temperature: null }))).toEqual({
      filled: 2,
      label: "Faltan nombre, tipo y temperatura",
      missing: ["name", "teaType", "temperature"],
      status: "incomplete",
    });
  });

  it("joins three fields with commas and a final «e» before «ingredientes»", () => {
    expect(toTeaCompleteness(tea({ infusionTime: 0, ingredientCount: 0, teaType: "" })).label).toBe(
      "Faltan tipo, tiempo e ingredientes",
    );
  });

  it("joins four fields", () => {
    expect(toTeaCompleteness(tea({ infusionTime: null, name: "", teaType: null, temperature: 0 }))).toEqual({
      filled: 1,
      label: "Faltan nombre, tipo, temperatura y tiempo",
      missing: ["name", "teaType", "temperature", "infusionTime"],
      status: "incomplete",
    });
  });

  it("lists all five fields for a tea with nothing filled, and calls it incomplete, not missing", () => {
    expect(toTeaCompleteness({ infusionTime: 0, ingredientCount: 0, name: "  ", teaType: "", temperature: 0 })).toEqual(
      {
        filled: 0,
        label: "Faltan nombre, tipo, temperatura, tiempo e ingredientes",
        missing: ALL_FIELDS,
        status: "incomplete",
      },
    );
  });

  it("says «Falta» for a single singular field", () => {
    for (const input of [
      tea({ name: null }),
      tea({ teaType: "" }),
      tea({ temperature: 0 }),
      tea({ infusionTime: 0 }),
    ]) {
      expect(toTeaCompleteness(input).label).toMatch(/^Falta [a-z]+$/);
    }
  });

  it("says «Faltan» for «ingredientes» alone and for two or more fields", () => {
    for (const input of [
      tea({ ingredientCount: 0 }),
      tea({ name: null, teaType: null }),
      tea({ infusionTime: 0, temperature: 0 }),
      tea({ ingredientCount: 0, name: null, teaType: null }),
      { infusionTime: 0, ingredientCount: 0, name: "", teaType: "", temperature: 0 },
    ]) {
      expect(toTeaCompleteness(input).label.startsWith("Faltan ")).toBe(true);
    }
  });

  it("keeps filled as five minus the missing fields", () => {
    for (const input of [
      tea(),
      tea({ name: null }),
      tea({ teaType: "", temperature: 0 }),
      tea({ infusionTime: 0, ingredientCount: 0, name: "" }),
    ]) {
      const result = toTeaCompleteness(input);
      expect(result.filled).toBe(5 - result.missing.length);
    }
  });
});

describe("toDayStripState", () => {
  function day(overrides: Partial<DayInput> = {}): DayInput {
    return { dayNumber: 5, isHeld: true, isOpened: false, teaStatus: "complete", ...overrides };
  }

  it("echoes the day number", () => {
    expect(toDayStripState(day({ dayNumber: 12 }), null).dayNumber).toBe(12);
  });

  it.each(["complete", "incomplete", "missing"] as const)(
    "is free when nobody holds it, whatever its tea (%s)",
    (teaStatus) => {
      expect(toDayStripState(day({ isHeld: false, teaStatus }), null).fill).toBe("free");
    },
  );

  it("is complete when held with a complete tea", () => {
    expect(toDayStripState(day({ teaStatus: "complete" }), null).fill).toBe("complete");
  });

  it.each(["incomplete", "missing"] as const)("is incomplete when held with a %s tea", (teaStatus) => {
    expect(toDayStripState(day({ teaStatus }), null).fill).toBe("incomplete");
  });

  it("is today on today's day number", () => {
    expect(toDayStripState(day({ dayNumber: 5 }), 5).time).toBe("today");
  });

  it("is today even when the day is opened", () => {
    expect(toDayStripState(day({ dayNumber: 5, isOpened: true }), 5).time).toBe("today");
  });

  it("is past when opened", () => {
    expect(toDayStripState(day({ dayNumber: 5, isOpened: true }), null).time).toBe("past");
    expect(toDayStripState(day({ dayNumber: 5, isOpened: true }), 3).time).toBe("past");
  });

  it("is past before today, even when not opened", () => {
    expect(toDayStripState(day({ dayNumber: 4, isOpened: false }), 5).time).toBe("past");
    expect(toDayStripState(day({ dayNumber: 1, isOpened: false }), 25).time).toBe("past");
  });

  it("is future after today when not opened", () => {
    expect(toDayStripState(day({ dayNumber: 6, isOpened: false }), 5).time).toBe("future");
  });

  it("is future without a today when not opened", () => {
    expect(toDayStripState(day({ dayNumber: 1, isOpened: false }), null).time).toBe("future");
  });

  it("decides time and fill independently", () => {
    expect(toDayStripState({ dayNumber: 3, isHeld: false, isOpened: true, teaStatus: "complete" }, 7)).toEqual({
      dayNumber: 3,
      fill: "free",
      time: "past",
    });
    expect(toDayStripState({ dayNumber: 7, isHeld: true, isOpened: false, teaStatus: "missing" }, 7)).toEqual({
      dayNumber: 7,
      fill: "incomplete",
      time: "today",
    });
  });
});
