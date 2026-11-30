import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import InformaTe from "@/components/day/InformaTe";
import { Allergen } from "@/generated/prisma/enums";

/** The props as the day page passes them, kept here so the test does not lean on the component's own types. */
interface InformaTeNotes {
  addMilk: boolean;
  allergens: Allergen[];
  canReinfuse: boolean;
  hasTheine: boolean;
  infusionTime: number;
  moreIndications: null | string;
  /** True: declared without allergens; false: allergens listed; null: never declared. */
  noAllergens: boolean | null;
  reinfuseNumber: null | number;
  temperature: number;
}

const NOTES: InformaTeNotes = {
  addMilk: false,
  allergens: [],
  canReinfuse: true,
  hasTheine: true,
  infusionTime: 3,
  moreIndications: null,
  noAllergens: null,
  reinfuseNumber: 2,
  temperature: 80,
};

const NO_ALLERGENS_CHIP = "Sin alérgenos";
const OLD_NO_ALLERGENS_TEXT = "Le ProponenTé no ha declarado alérgenos";

function renderInformaTe(notes: Partial<InformaTeNotes> = {}) {
  render(<InformaTe dayId="day-1" notes={{ ...NOTES, ...notes }} openingLabel="InformaTé se abre a las 07:00" />);
}

const normalized = (text: null | string) => (text ?? "").replace(/\s+/g, " ").trim();

/** The innermost elements whose whole text is the given one, wherever the text is split into spans. */
function queryAllByWholeText(text: string) {
  return screen.queryAllByText(
    (_content, element) =>
      element !== null &&
      normalized(element.textContent) === text &&
      Array.from(element.children).every((child) => normalized(child.textContent) !== text),
  );
}

describe("InformaTe allergens", () => {
  it("shows a chip for each listed allergen, and no «Sin alérgenos» chip", () => {
    renderInformaTe({ allergens: [Allergen.MILK, Allergen.GLUTEN], noAllergens: false });

    for (const label of ["Leche", "Gluten"]) {
      const chips = queryAllByWholeText(label);
      expect(chips, label).toHaveLength(1);
      expect(chips[0]).toBeVisible();
    }
    expect(queryAllByWholeText(NO_ALLERGENS_CHIP)).toHaveLength(0);
    expect(screen.queryByText(/Sin alérgenos/)).not.toBeInTheDocument();
  });

  it("shows only the listed allergens", () => {
    renderInformaTe({ allergens: [Allergen.SOY], noAllergens: false });

    expect(queryAllByWholeText("Soja")).toHaveLength(1);
    for (const label of ["Leche", "Gluten", "Apio", "Sésamo"]) {
      expect(queryAllByWholeText(label), label).toHaveLength(0);
    }
  });

  it("shows a single «Sin alérgenos» chip when the tea was declared without allergens", () => {
    renderInformaTe({ allergens: [], noAllergens: true });

    const chips = queryAllByWholeText(NO_ALLERGENS_CHIP);
    expect(chips).toHaveLength(1);
    expect(chips[0]).toBeVisible();
  });

  it("shows no allergens block at all when they were never declared", () => {
    renderInformaTe({ allergens: [], noAllergens: null });

    expect(queryAllByWholeText(NO_ALLERGENS_CHIP)).toHaveLength(0);
    expect(screen.queryByText(/alérgeno/i)).not.toBeInTheDocument();
    for (const label of ["Leche", "Gluten", "Soja"]) {
      expect(queryAllByWholeText(label), label).toHaveLength(0);
    }
  });

  it.each([
    { noAllergens: null, what: "never declared" },
    { noAllergens: true, what: "declared without allergens" },
  ])("no longer writes the old sentence about undeclared allergens ($what)", ({ noAllergens }) => {
    renderInformaTe({ allergens: [], noAllergens });

    expect(queryAllByWholeText(OLD_NO_ALLERGENS_TEXT)).toHaveLength(0);
    expect(screen.queryByText(/no ha declarado alérgenos/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Sin alérgenos declarados/)).not.toBeInTheDocument();
  });

  it.each([
    { allergens: [], noAllergens: true, what: "«Sin alérgenos»" },
    { allergens: [Allergen.MILK, Allergen.GLUTEN], noAllergens: false, what: "listed allergens" },
    { allergens: [], noAllergens: null, what: "nothing declared" },
  ])("shows no «Contiene:» label with $what", ({ allergens, noAllergens }) => {
    renderInformaTe({ allergens, noAllergens });

    expect(screen.queryByText(/Contiene/)).not.toBeInTheDocument();
  });
});
