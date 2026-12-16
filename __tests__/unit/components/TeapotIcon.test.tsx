import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import TeapotIcon from "@/components/badges/TeapotIcon";

const BODY_PATH =
  "M-4,-1.5 H4 C4.6,2.6 2.6,4.2 0,4.2 C-2.6,4.2 -4.6,2.6 -4,-1.5 Z M-2.3,-1.5 C-2.1,-3.1 2.1,-3.1 2.3,-1.5 Z M3.9,0.2 L6.8,-2.6 L7.3,-1.8 L4.4,1.8 Z M0,-4.4 a0.8,0.8 0 1 0 0.01,0 Z";
const HANDLE_PATH = "M-4,-0.6 C-7,-0.6 -7,3.2 -3.4,3";

const normalized = (path: null | string) => (path ?? "").replace(/\s+/g, " ").trim();
const toNormalizedTransform = (transform: null | string) =>
  normalized((transform ?? "").replace(/,/g, " "))
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")");

function renderTeapot(props: Parameters<typeof TeapotIcon>[0] = {}) {
  const { container } = render(<TeapotIcon {...props} />);
  const svg = container.firstElementChild;
  if (!(svg instanceof SVGSVGElement)) {
    throw new Error("TeapotIcon did not render an <svg> as its root element");
  }
  return svg;
}

/** The value an SVG presentation attribute takes on an element, set on it or on an ancestor inside the icon. */
function toInheritedAttribute(element: Element | undefined, name: string): null | string {
  for (let current: Element | null = element ?? null; current; current = current.parentElement) {
    const value = current.getAttribute(name);
    if (value !== null) {
      return value;
    }
    if (current instanceof SVGSVGElement) {
      return null;
    }
  }
  return null;
}

function findPath(svg: SVGSVGElement, d: string) {
  return Array.from(svg.querySelectorAll("path")).find((path) => normalized(path.getAttribute("d")) === normalized(d));
}

describe("TeapotIcon", () => {
  it("renders a 24 × 24 svg with no fill of its own", () => {
    const svg = renderTeapot();

    expect(svg).toHaveAttribute("viewBox", "0 0 24 24");
    expect(svg).toHaveAttribute("fill", "none");
  });

  it("passes x, y, width, height and className through to the svg", () => {
    const svg = renderTeapot({ className: "size-6 text-primary", height: 36, width: 36, x: 42, y: 39.6 });

    expect(Number(svg.getAttribute("x"))).toBeCloseTo(42);
    expect(Number(svg.getAttribute("y"))).toBeCloseTo(39.6);
    expect(Number(svg.getAttribute("width"))).toBe(36);
    expect(Number(svg.getAttribute("height"))).toBe(36);
    expect(svg).toHaveClass("size-6", "text-primary");
  });

  it("fills the teapot body with currentColor", () => {
    const body = findPath(renderTeapot(), BODY_PATH);

    expect(body).toBeDefined();
    expect(toInheritedAttribute(body, "fill")).toBe("currentColor");
  });

  it("strokes the handle in currentColor, 0.85 wide with round caps", () => {
    const handle = findPath(renderTeapot(), HANDLE_PATH);

    expect(handle).toBeDefined();
    expect(toInheritedAttribute(handle, "stroke")).toBe("currentColor");
    expect(Number(toInheritedAttribute(handle, "stroke-width"))).toBeCloseTo(0.85);
    expect(toInheritedAttribute(handle, "stroke-linecap")).toBe("round");
  });

  it.each([
    ["body", BODY_PATH],
    ["handle", HANDLE_PATH],
  ])("draws the %s inside a group translated to 11.65 11.68 and scaled by 1.5", (_, d) => {
    const path = findPath(renderTeapot(), d);
    const group = path?.closest("g");

    expect(group).not.toBeNull();
    expect(toNormalizedTransform(group?.getAttribute("transform") ?? null)).toBe("translate(11.65 11.68) scale(1.5)");
  });
});
