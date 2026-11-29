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
  reinfuseNumber: 2,
  temperature: 80,
};

const NO_ALLERGENS_TEXT = "Le proponenTé no ha declarado alérgenos";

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

function isItalic(element: Element) {
  return element.classList.contains("italic") || element.tagName === "EM" || element.tagName === "I";
}

describe("InformaTe allergens", () => {
  it("says the proponenTé has declared no allergens when the list is empty", () => {
    renderInformaTe({ allergens: [] });

    const [sentence] = queryAllByWholeText(NO_ALLERGENS_TEXT);
    expect(sentence).toBeDefined();
    expect(sentence).toBeVisible();
    expect(screen.queryByText(/Sin alérgenos declarados/)).not.toBeInTheDocument();
  });

  it("writes the «Té» of proponenTé in italics, as the rest of the brand does", () => {
    renderInformaTe({ allergens: [] });

    const [sentence] = queryAllByWholeText(NO_ALLERGENS_TEXT);
    expect(sentence).toBeDefined();
    const brandTe = Array.from(sentence.querySelectorAll("*")).filter((element) => element.textContent === "Té");
    expect(brandTe).toHaveLength(1);
    expect(isItalic(brandTe[0])).toBe(true);
    expect(isItalic(sentence)).toBe(false);
  });

  it("does not say so when the tea declares allergens", () => {
    renderInformaTe({ allergens: [Allergen.MILK] });

    expect(queryAllByWholeText(NO_ALLERGENS_TEXT)).toHaveLength(0);
    expect(screen.queryByText(/Sin alérgenos declarados/)).not.toBeInTheDocument();
  });
});
