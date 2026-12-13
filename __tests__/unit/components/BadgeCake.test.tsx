import type { SVGProps } from "react";

import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import BadgeCake from "@/components/badges/BadgeCake";

/** The props as the spec states them, kept here so the test does not lean on the component's own types. */
type CakeState = 1 | 2 | 3 | "locked";
type IconOffset = readonly [number, number];
type PipCount = 0 | 3;

const YEAR = 2031;
const TIERS = [1, 2, 3] as const;
const ALL_STATES: CakeState[] = [1, 2, 3, "locked"];
/** An offset in icon units (a 24-unit box drawn 36 wide, so 1.5 cake units each): 3 right, 6 up in the cake. */
const ICON_OFFSET: IconOffset = [2, -4];
const BEAD_COUNT = 28;
const BEAD_RING_RADIUS = 43.6;
const CENTER = 60;

const COLORS = {
  1: {
    edge: "oklch(0.36 0.02 60)",
    face: "oklch(0.95 0.025 85)",
    face2: "oklch(0.92 0.03 82)",
    ink: "oklch(0.3 0.02 60)",
  },
  2: {
    edge: "oklch(0.38 0.08 200)",
    face: "oklch(0.58 0.1 195)",
    face2: "oklch(0.54 0.1 197)",
    ink: "oklch(0.99 0.01 195)",
  },
  3: {
    edge: "oklch(0.33 0.12 18)",
    face: "oklch(0.47 0.17 18)",
    face2: "oklch(0.43 0.16 18)",
    ink: "oklch(0.86 0.13 85)",
    trim: "oklch(0.8 0.14 82)",
  },
} as const;

/** Stands in for a Lucide icon: an `<svg>` that keeps every prop it receives. */
function StubIcon(props: SVGProps<SVGSVGElement>) {
  return <svg data-testid="stub-icon" {...props} />;
}

function renderCake({
  iconOffset,
  pipCount = 3,
  state,
}: {
  iconOffset?: IconOffset;
  pipCount?: PipCount;
  state: CakeState;
}) {
  const { container } = render(
    <BadgeCake icon={StubIcon} iconOffset={iconOffset} pipCount={pipCount} state={state} year={YEAR} />,
  );
  const svg = container.firstElementChild;
  if (!(svg instanceof SVGSVGElement)) {
    throw new Error("BadgeCake did not render an <svg> as its root element");
  }
  return { container, svg };
}

const yearOf = (root: Element) => root.querySelectorAll('[data-slot="badge-year"]');
const pipsOf = (root: Element) => Array.from(root.querySelectorAll('[data-slot="badge-pip"]'));
const beadsOf = (root: Element) => Array.from(root.querySelectorAll('[data-slot="badge-bead"]'));
const cssVar = (svg: SVGSVGElement, name: string) => svg.style.getPropertyValue(name).trim();
const iconOf = (root: Element) => root.querySelector('[data-testid="stub-icon"]');

/** The `translate` offsets of an element's own `transform` attribute; any other transform is out of this spec. */
function toTranslation(element: Element): { x: number; y: number } {
  const match = /translate\(\s*(-?[\d.]+)(?:[\s,]+(-?[\d.]+))?\s*\)/.exec(element.getAttribute("transform") ?? "");
  return match ? { x: Number(match[1]), y: Number(match[2] ?? 0) } : { x: 0, y: 0 };
}

/**
 * Where an element sits in the cake's 120 × 120 viewBox: its own `x`/`y` plus every `translate` between it and the
 * cake's root svg, so moving the year and the icon as a group or one by one reads the same.
 */
function toCakePosition(element: Element | null, cake: SVGSVGElement): { x: number; y: number } {
  if (!element) {
    throw new Error("element not found in the cake");
  }
  const position = { x: Number(element.getAttribute("x") ?? 0), y: Number(element.getAttribute("y") ?? 0) };
  for (let current: Element | null = element; current && current !== cake; current = current.parentElement) {
    const translation = toTranslation(current);
    position.x += translation.x;
    position.y += translation.y;
  }
  return position;
}

describe("BadgeCake", () => {
  describe("the drawing", () => {
    it.each(ALL_STATES)("renders a single aria-hidden 120 × 120 svg in state %s", (state) => {
      const { container, svg } = renderCake({ state });

      expect(container.childElementCount).toBe(1);
      expect(svg).toHaveAttribute("aria-hidden", "true");
      expect(svg).toHaveAttribute("viewBox", "0 0 120 120");
    });

    it.each(ALL_STATES)("draws the icon it is given in state %s", (state) => {
      const { svg } = renderCake({ state });

      expect(svg.querySelectorAll('[data-testid="stub-icon"]')).toHaveLength(1);
    });

    it("places the icon at x 42, y 39.6, 36 × 36, with a stroke width of 1.75", () => {
      const { svg } = renderCake({ state: 2 });
      const icon = iconOf(svg);
      const position = toCakePosition(icon, svg);

      expect(position.x).toBeCloseTo(42);
      expect(position.y).toBeCloseTo(39.6);
      expect(Number(icon?.getAttribute("width"))).toBeCloseTo(36);
      expect(Number(icon?.getAttribute("height"))).toBeCloseTo(36);
      expect(Number(icon?.getAttribute("stroke-width"))).toBeCloseTo(1.75);
    });
  });

  describe("the year", () => {
    it.each(TIERS)("shows the year in tier %s", (tier) => {
      const { svg } = renderCake({ state: tier });

      const year = yearOf(svg);
      expect(year).toHaveLength(1);
      expect(year[0]).toHaveTextContent(String(YEAR));
    });

    it("does not show the year when locked", () => {
      const { svg } = renderCake({ state: "locked" });

      expect(yearOf(svg)).toHaveLength(0);
      expect(svg.textContent ?? "").not.toContain(String(YEAR));
    });
  });

  describe("the vertical layout", () => {
    it.each(TIERS)("puts the year at y 35 and the icon at y 39.6 with pipCount 3 in tier %s", (tier) => {
      const { svg } = renderCake({ pipCount: 3, state: tier });

      expect(toCakePosition(yearOf(svg)[0], svg).y).toBeCloseTo(35);
      expect(toCakePosition(yearOf(svg)[0], svg).x).toBeCloseTo(60);
      expect(toCakePosition(iconOf(svg), svg).y).toBeCloseTo(39.6);
    });

    it.each(TIERS)("moves the year to y 42.7 and the icon to y 47.3 with pipCount 0 in tier %s", (tier) => {
      const { svg } = renderCake({ pipCount: 0, state: tier });

      expect(toCakePosition(yearOf(svg)[0], svg).y).toBeCloseTo(42.7);
      expect(toCakePosition(yearOf(svg)[0], svg).x).toBeCloseTo(60);
      expect(toCakePosition(iconOf(svg), svg).y).toBeCloseTo(47.3);
      expect(toCakePosition(iconOf(svg), svg).x).toBeCloseTo(42);
    });

    it.each([0, 3] as const)("keeps a locked icon at x 42, y 39.6 with pipCount %s", (pipCount) => {
      const { svg } = renderCake({ pipCount, state: "locked" });
      const position = toCakePosition(iconOf(svg), svg);

      expect(position.x).toBeCloseTo(42);
      expect(position.y).toBeCloseTo(39.6);
    });
  });

  describe("the optical centring offset", () => {
    it.each(ALL_STATES)("keeps the icon at x 42, y 39.6 with an explicit [0, 0] offset in state %s", (state) => {
      const { svg } = renderCake({ iconOffset: [0, 0], state });
      const position = toCakePosition(iconOf(svg), svg);

      expect(position.x).toBeCloseTo(42);
      expect(position.y).toBeCloseTo(39.6);
    });

    it.each(TIERS)("moves the icon by 1.5 cake units per icon unit with pipCount 3 in tier %s", (tier) => {
      const { svg } = renderCake({ iconOffset: ICON_OFFSET, pipCount: 3, state: tier });
      const position = toCakePosition(iconOf(svg), svg);

      expect(position.x).toBeCloseTo(42 + 1.5 * ICON_OFFSET[0]);
      expect(position.y).toBeCloseTo(39.6 + 1.5 * ICON_OFFSET[1]);
    });

    it.each(TIERS)("adds the offset to the lowered icon with pipCount 0 in tier %s", (tier) => {
      const { svg } = renderCake({ iconOffset: ICON_OFFSET, pipCount: 0, state: tier });
      const position = toCakePosition(iconOf(svg), svg);

      expect(position.x).toBeCloseTo(42 + 1.5 * ICON_OFFSET[0]);
      expect(position.y).toBeCloseTo(47.3 + 1.5 * ICON_OFFSET[1]);
    });

    it.each([0, 3] as const)("applies the offset to a locked icon with pipCount %s", (pipCount) => {
      const { svg } = renderCake({ iconOffset: ICON_OFFSET, pipCount, state: "locked" });
      const position = toCakePosition(iconOf(svg), svg);

      expect(position.x).toBeCloseTo(42 + 1.5 * ICON_OFFSET[0]);
      expect(position.y).toBeCloseTo(39.6 + 1.5 * ICON_OFFSET[1]);
    });

    it("moves only the icon: the year stays where it was and the icon keeps its 36 × 36 size", () => {
      const { svg } = renderCake({ iconOffset: ICON_OFFSET, state: 2 });
      const year = toCakePosition(yearOf(svg)[0], svg);
      const icon = iconOf(svg);

      expect(year.x).toBeCloseTo(60);
      expect(year.y).toBeCloseTo(35);
      expect(Number(icon?.getAttribute("width"))).toBeCloseTo(36);
      expect(Number(icon?.getAttribute("height"))).toBeCloseTo(36);
    });

    it("gives the icon its x and y directly, with no translated group around it", () => {
      const { svg } = renderCake({ iconOffset: ICON_OFFSET, state: 2 });
      const icon = iconOf(svg);

      expect(Number(icon?.getAttribute("x"))).toBeCloseTo(42 + 1.5 * ICON_OFFSET[0]);
      expect(Number(icon?.getAttribute("y"))).toBeCloseTo(39.6 + 1.5 * ICON_OFFSET[1]);
    });
  });

  describe("the teapots", () => {
    it.each(TIERS)("draws three teapots with pipCount 3 in tier %s, the first ones filled up to the tier", (tier) => {
      const { svg } = renderCake({ pipCount: 3, state: tier });

      const filled = pipsOf(svg).map((pip) => pip.getAttribute("data-filled"));
      expect(filled).toHaveLength(3);
      expect(filled).toEqual([0, 1, 2].map((index) => (index < tier ? "true" : "false")));
    });

    it("draws no teapots when locked, even with pipCount 3", () => {
      const { svg } = renderCake({ pipCount: 3, state: "locked" });

      expect(pipsOf(svg)).toHaveLength(0);
    });

    it.each(ALL_STATES)("draws no teapots with pipCount 0 in state %s", (state) => {
      const { svg } = renderCake({ pipCount: 0, state });

      expect(pipsOf(svg)).toHaveLength(0);
    });
  });

  describe("the bead collar", () => {
    it("draws 28 beads in tier 3", () => {
      const { svg } = renderCake({ state: 3 });

      expect(beadsOf(svg)).toHaveLength(BEAD_COUNT);
    });

    it("also draws 28 beads for a single-tier badge, drawn as tier 3 without teapots", () => {
      const { svg } = renderCake({ pipCount: 0, state: 3 });

      expect(beadsOf(svg)).toHaveLength(BEAD_COUNT);
    });

    it.each([1, 2, "locked"] as const)("draws no beads in state %s", (state) => {
      const { svg } = renderCake({ state });

      expect(beadsOf(svg)).toHaveLength(0);
    });

    it("spaces the beads evenly on a ring of radius 43.6, the first at the top, each of radius 1.25", () => {
      const { svg } = renderCake({ state: 3 });

      const actual = beadsOf(svg)
        .map((bead) => ({
          cx: Number(bead.getAttribute("cx")),
          cy: Number(bead.getAttribute("cy")),
          r: Number(bead.getAttribute("r")),
        }))
        .sort((a, b) => a.cx - b.cx || a.cy - b.cy);
      const expected = Array.from({ length: BEAD_COUNT }, (_, index) => {
        const angle = (index / BEAD_COUNT) * 2 * Math.PI - Math.PI / 2;
        return { cx: CENTER + BEAD_RING_RADIUS * Math.cos(angle), cy: CENTER + BEAD_RING_RADIUS * Math.sin(angle) };
      }).sort((a, b) => a.cx - b.cx || a.cy - b.cy);

      expect(actual).toHaveLength(BEAD_COUNT);
      actual.forEach((bead, index) => {
        expect(bead.r).toBeCloseTo(1.25);
        expect(bead.cx).toBeCloseTo(expected[index].cx, 2);
        expect(bead.cy).toBeCloseTo(expected[index].cy, 2);
      });
      expect(actual).toContainEqual({ cx: 60, cy: 16.4, r: 1.25 });
    });
  });

  describe("the colours", () => {
    it.each(TIERS)("sets face, face2, edge and ink on the svg in tier %s", (tier) => {
      const { svg } = renderCake({ state: tier });
      const colors = COLORS[tier];

      expect(cssVar(svg, "--face")).toBe(colors.face);
      expect(cssVar(svg, "--face2")).toBe(colors.face2);
      expect(cssVar(svg, "--edge")).toBe(colors.edge);
      expect(cssVar(svg, "--ink")).toBe(colors.ink);
    });

    it("sets the gold trim on the svg in tier 3", () => {
      const { svg } = renderCake({ state: 3 });

      expect(cssVar(svg, "--trim")).toBe(COLORS[3].trim);
    });

    it("draws edge and ink in the muted foreground when locked", () => {
      const { svg } = renderCake({ state: "locked" });

      expect(cssVar(svg, "--edge")).toBe("var(--muted-foreground)");
      expect(cssVar(svg, "--ink")).toBe("var(--muted-foreground)");
    });
  });
});
