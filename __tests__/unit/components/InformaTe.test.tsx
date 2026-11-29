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
  it("shows a single «Sin alérgenos» chip when the list is empty", () => {
    renderInformaTe({ allergens: [] });

    const chips = queryAllByWholeText(NO_ALLERGENS_CHIP);
    expect(chips).toHaveLength(1);
    expect(chips[0]).toBeVisible();
  });

  it("no longer writes the old sentence about undeclared allergens", () => {
    renderInformaTe({ allergens: [] });

    expect(queryAllByWholeText(OLD_NO_ALLERGENS_TEXT)).toHaveLength(0);
    expect(screen.queryByText(/no ha declarado alérgenos/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Sin alérgenos declarados/)).not.toBeInTheDocument();
  });

  it.each([
    { allergens: [], what: "an empty list" },
    { allergens: [Allergen.MILK, Allergen.GLUTEN], what: "declared allergens" },
  ])("shows no «Contiene:» label with $what", ({ allergens }) => {
    renderInformaTe({ allergens });

    expect(screen.queryByText(/Contiene/)).not.toBeInTheDocument();
  });

  it("shows no «Sin alérgenos» chip when the tea declares allergens", () => {
    renderInformaTe({ allergens: [Allergen.MILK] });

    expect(queryAllByWholeText(NO_ALLERGENS_CHIP)).toHaveLength(0);
    expect(screen.queryByText(/Sin alérgenos/)).not.toBeInTheDocument();
  });
});
