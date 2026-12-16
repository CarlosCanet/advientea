import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import BrandText from "@/components/BrandText";

const ITALIC = "italic";
const PULLED_ITALIC = "-ml-[0.07em] italic";
const CLEARED_ITALIC = "mr-[0.06em] italic";
const PULLED_CLEARED_ITALIC = "-ml-[0.07em] mr-[0.06em] italic";

/** A piece of the rendered output: plain text, or a span with its exact class attribute. */
type Segment = { className: string; kind: "span"; text: string } | { kind: "text"; text: string };

function renderBrandText(text: string) {
  const { container } = render(
    <p data-testid="wrapper">
      <BrandText>{text}</BrandText>
    </p>,
  );
  const wrapper = container.querySelector('[data-testid="wrapper"]');
  if (!(wrapper instanceof HTMLElement)) {
    throw new Error("The wrapper did not render");
  }
  return wrapper;
}

/** The wrapper's direct children as segments, adjacent text nodes merged (React may split them). */
function toSegments(wrapper: HTMLElement): Segment[] {
  const segments: Segment[] = [];
  for (const node of Array.from(wrapper.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? "";
      if (text === "") {
        continue;
      }
      const last = segments.at(-1);
      if (last?.kind === "text") {
        last.text += text;
      } else {
        segments.push({ kind: "text", text });
      }
      continue;
    }
    if (!(node instanceof HTMLSpanElement)) {
      throw new Error(`Unexpected node in the output: ${node.nodeName}`);
    }
    if (node.children.length > 0) {
      throw new Error("A span holds nested elements");
    }
    segments.push({ className: node.getAttribute("class") ?? "", kind: "span", text: node.textContent ?? "" });
  }
  return segments;
}

const segmentsOf = (text: string) => toSegments(renderBrandText(text));
const plain = (text: string): Segment => ({ kind: "text", text });
const italic = (text: string): Segment => ({ className: ITALIC, kind: "span", text });
const pulled = (text: string): Segment => ({ className: PULLED_ITALIC, kind: "span", text });
const cleared = (text: string): Segment => ({ className: CLEARED_ITALIC, kind: "span", text });
const pulledCleared = (text: string): Segment => ({ className: PULLED_CLEARED_ITALIC, kind: "span", text });

describe("BrandText", () => {
  describe("spec examples (exact HTML inside a wrapper)", () => {
    it.each([
      [
        "AcertasTé el tipo de té",
        'Acertas<span class="-ml-[0.07em] italic">Té</span> el tipo de <span class="italic">té</span>',
      ],
      ["Tétera", '<span class="mr-[0.06em] italic">Té</span>tera'],
      [
        "InTéligenTé",
        'In<span class="-ml-[0.07em] mr-[0.06em] italic">Té</span>ligen<span class="-ml-[0.07em] italic">Té</span>',
      ],
      [
        "AcertasTé ingredienTés",
        'Acertas<span class="-ml-[0.07em] italic">Té</span> ingredien<span class="-ml-[0.07em] italic">Tés</span>',
      ],
      [
        "Té inscribisTé en la edición",
        '<span class="italic">Té</span> inscribis<span class="-ml-[0.07em] italic">Té</span> en la edición',
      ],
      ["Hola, Advienté", "Hola, Advienté"],
    ])("renders %j as the spec's HTML", (input, html) => {
      expect(renderBrandText(input).innerHTML).toBe(html);
    });
  });

  describe("rule 1: a standalone té, Té, tés or Tés is italic as a whole", () => {
    it("wraps a lowercase té between spaces", () => {
      expect(segmentsOf("el tipo de té")).toEqual([plain("el tipo de "), italic("té")]);
    });

    it("wraps a capital Té that starts the text and is followed by a space", () => {
      expect(segmentsOf("Té inscribisTé")).toEqual([italic("Té"), plain(" inscribis"), pulled("Té")]);
    });

    it("wraps a lowercase tés", () => {
      expect(segmentsOf("los tés")).toEqual([plain("los "), italic("tés")]);
    });

    it("wraps a capital Tés", () => {
      expect(segmentsOf("Tés del mundo")).toEqual([italic("Tés"), plain(" del mundo")]);
    });

    it("wraps a té inside parentheses", () => {
      expect(segmentsOf("(té)")).toEqual([plain("("), italic("té"), plain(")")]);
    });

    it("wraps a té followed by a full stop", () => {
      expect(segmentsOf("té.")).toEqual([italic("té"), plain(".")]);
    });

    it("wraps a té that is the whole text", () => {
      expect(segmentsOf("té")).toEqual([italic("té")]);
    });

    it("treats a digit next to té as a non-letter", () => {
      expect(segmentsOf("5té")).toEqual([plain("5"), italic("té")]);
    });

    it("wraps several standalone words in one text", () => {
      expect(segmentsOf("un té, dos tés")).toEqual([plain("un "), italic("té"), plain(", dos "), italic("tés")]);
    });
  });

  describe("rule 2: a capital Té inside a longer word is italic on its own", () => {
    it("ends the span with an s that ends the word (ingredienTés)", () => {
      expect(segmentsOf("ingredienTés")).toEqual([plain("ingredien"), pulled("Tés")]);
    });

    it("ends the span with an s that ends the word (GerenTés)", () => {
      expect(segmentsOf("GerenTés")).toEqual([plain("Geren"), pulled("Tés")]);
    });

    it("keeps the s in the span when punctuation follows it", () => {
      expect(segmentsOf("ingredienTés.")).toEqual([plain("ingredien"), pulled("Tés"), plain(".")]);
    });

    it("leaves out an s followed by more letters", () => {
      expect(segmentsOf("Tésis")).toEqual([cleared("Té"), plain("sis")]);
    });

    it("wraps only Té at the start of a word (Témporizador)", () => {
      expect(segmentsOf("Témporizador")).toEqual([cleared("Té"), plain("mporizador")]);
    });

    it("wraps only Té in the middle of a word (DeTéctive)", () => {
      expect(segmentsOf("DeTéctive")).toEqual([plain("De"), pulledCleared("Té"), plain("ctive")]);
    });

    it("wraps only Té at the start of Tétera", () => {
      expect(segmentsOf("Tétera")).toEqual([cleared("Té"), plain("tera")]);
    });

    it("wraps a Té that ends a word (ProponenTé)", () => {
      expect(segmentsOf("ProponenTé")).toEqual([plain("Proponen"), pulled("Té")]);
    });

    it("wraps every Té of InTéligenTé", () => {
      expect(segmentsOf("InTéligenTé")).toEqual([plain("In"), pulledCleared("Té"), plain("ligen"), pulled("Té")]);
    });

    it("wraps every Té of InTéntasTé", () => {
      expect(segmentsOf("InTéntasTé")).toEqual([plain("In"), pulledCleared("Té"), plain("ntas"), pulled("Té")]);
    });

    it("counts a non-ASCII letter before Té as a letter", () => {
      expect(segmentsOf("estáTé")).toEqual([plain("está"), pulled("Té")]);
    });

    it("counts a non-ASCII letter after Té as a letter", () => {
      expect(segmentsOf("Téñu")).toEqual([cleared("Té"), plain("ñu")]);
    });
  });

  describe("rule 3: a lowercase té inside a word is never italic", () => {
    it.each(["estés", "Advienté", "pasté", "quieté", "Hola, Advienté"])("renders %j with no span", (input) => {
      expect(segmentsOf(input)).toEqual([plain(input)]);
    });
  });

  describe("rule 4: kerning pull", () => {
    it("adds the pull to a span with a letter right before it", () => {
      const span = renderBrandText("AcertasTé").querySelector("span");
      expect(span?.getAttribute("class")).toBe(PULLED_ITALIC);
      expect(span?.textContent).toBe("Té");
    });

    it("adds no pull to a pun at the start of a word (only the right clearance)", () => {
      const span = renderBrandText("la Tétera").querySelector("span");
      expect(span?.getAttribute("class")).toBe(CLEARED_ITALIC);
      expect(span?.textContent).toBe("Té");
    });

    it("adds no pull to a standalone word after a space", () => {
      const span = renderBrandText("un té").querySelector("span");
      expect(span?.getAttribute("class")).toBe(ITALIC);
    });

    it("adds no pull to a standalone word after punctuation", () => {
      const span = renderBrandText("(Té)").querySelector("span");
      expect(span?.getAttribute("class")).toBe(ITALIC);
      expect(span?.textContent).toBe("Té");
    });

    it("renders every span as a span element", () => {
      const spans = renderBrandText("Té inscribisTé ingredienTés").querySelectorAll("*");
      expect(spans).toHaveLength(3);
      for (const element of Array.from(spans)) {
        expect(element.tagName).toBe("SPAN");
      }
    });
  });

  describe("rule 4b: right clearance", () => {
    it.each([
      ["a letter before only", "AcertasTé", "Té", PULLED_ITALIC],
      ["a letter after only", "Tétera", "Té", CLEARED_ITALIC],
      ["a letter before and after", "DeTéctive", "Té", PULLED_CLEARED_ITALIC],
      ["no letter on either side", "un té", "té", ITALIC],
    ])("gives a span with %s the exact className (%j)", (_case, input, spanText, className) => {
      const spans = renderBrandText(input).querySelectorAll("span");
      expect(spans).toHaveLength(1);
      expect(spans[0]?.getAttribute("class")).toBe(className);
      expect(spans[0]?.textContent).toBe(spanText);
    });

    it("adds the clearance to a Té at the start of a word followed by a letter (Témporizador)", () => {
      expect(segmentsOf("el Témporizador")).toEqual([plain("el "), cleared("Té"), plain("mporizador")]);
    });

    it("adds the clearance when the letter after the span is not ASCII", () => {
      expect(segmentsOf("InTéñu")).toEqual([plain("In"), pulledCleared("Té"), plain("ñu")]);
    });

    it("adds the clearance only to the spans with a letter after them", () => {
      expect(segmentsOf("InTéntasTé y Tétera")).toEqual([
        plain("In"),
        pulledCleared("Té"),
        plain("ntas"),
        pulled("Té"),
        plain(" y "),
        cleared("Té"),
        plain("tera"),
      ]);
    });

    it.each([
      ["a space", "AcertasTé el té", [plain("Acertas"), pulled("Té"), plain(" el "), italic("té")]],
      ["a full stop", "AcertasTé.", [plain("Acertas"), pulled("Té"), plain(".")]],
      ["a comma", "Té, por favor", [italic("Té"), plain(", por favor")]],
      ["a closing parenthesis", "(GerenTés)", [plain("(Geren"), pulled("Tés"), plain(")")]],
      ["a question mark", "¿ProponenTé?", [plain("¿Proponen"), pulled("Té"), plain("?")]],
      ["a digit", "AcertasTé5", [plain("Acertas"), pulled("Té"), plain("5")]],
      ["a line break", "ingredienTés\nmás", [plain("ingredien"), pulled("Tés"), plain("\nmás")]],
      ["the end of the text", "ProponenTé", [plain("Proponen"), pulled("Té")]],
    ])("adds no clearance to a span followed by %s", (_case, input, segments) => {
      expect(segmentsOf(input)).toEqual(segments);
      for (const span of Array.from(renderBrandText(input).querySelectorAll("span"))) {
        expect(span.getAttribute("class")).not.toContain("mr-");
      }
    });

    it("counts the s of Tés as part of the span, so a word-final Tés gets no clearance", () => {
      expect(segmentsOf("ingredienTés")).toEqual([plain("ingredien"), pulled("Tés")]);
    });
  });

  describe("rule 5: the text is unchanged", () => {
    it.each([
      "AcertasTé el tipo de té",
      "Tétera",
      "InTéligenTé",
      "AcertasTé ingredienTés",
      "Té inscribisTé en la edición",
      "Hola, Advienté",
      "  dos espacios  y  té  ",
      "¿Un té? ¡Sí, tés!",
      "(té) té. té, té;",
      "DeTéctive Témporizador GerenTés",
      "línea uno\nlínea dos con té",
      "TÉ y te\u0301",
      "sin la palabra",
    ])("keeps %j as the text content", (input) => {
      expect(renderBrandText(input).textContent).toBe(input);
      expect(
        segmentsOf(input)
          .map((segment) => segment.text)
          .join(""),
      ).toBe(input);
    });

    it("renders nothing visible for an empty string", () => {
      const wrapper = renderBrandText("");
      expect(wrapper.textContent).toBe("");
      expect(wrapper.querySelector("span")).toBeNull();
    });
  });

  describe("rule 6: what is never italic", () => {
    it("leaves an uppercase TÉ plain", () => {
      expect(segmentsOf("EL TÉ")).toEqual([plain("EL TÉ")]);
    });

    it("leaves a standalone té with a decomposed accent plain", () => {
      expect(segmentsOf("el te\u0301")).toEqual([plain("el te\u0301")]);
    });

    it("leaves a capital Té with a decomposed accent plain", () => {
      expect(segmentsOf("Te\u0301tera")).toEqual([plain("Te\u0301tera")]);
    });

    it("leaves text without té plain", () => {
      expect(segmentsOf("Bienvenida al calendario")).toEqual([plain("Bienvenida al calendario")]);
    });
  });

  it("can be called as a plain function, since it uses no hooks", () => {
    expect(() => BrandText({ children: "AcertasTé el té" })).not.toThrow();
  });
});
