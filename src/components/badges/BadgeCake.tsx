import type { ComponentType, CSSProperties, SVGProps } from "react";

import { TEAPOT_BODY_PATH, TEAPOT_HANDLE_PATH } from "@/components/badges/TeapotIcon";
import { cn } from "@/lib/utils";

/** Anything that draws a 24 × 24 `<svg>` and takes `x`, `y`, `width`, `height` and `strokeWidth`: Lucide icons and `TeapotIcon`. */
export type BadgeIcon = ComponentType<SVGProps<SVGSVGElement>>;
export type BadgeCakeState = 1 | 2 | 3 | "locked";
/** Optical centring of an icon, `[dx, dy]` in icon units (its 24-unit box); the values live with the icons. */
export type BadgeIconOffset = readonly [number, number];

interface BadgeCakeProps {
  className?: string;
  icon: BadgeIcon;
  /** Defaults to no shift. */
  iconOffset?: BadgeIconOffset;
  /** Teapots under the icon: 3 for a three-tier badge, none for a single-tier one. */
  pipCount: 0 | 3;
  state: BadgeCakeState;
  year: number;
}

interface CakeColours {
  edge: string;
  face: string;
  face2: string;
  ink: string;
  trim: string;
}

// The «pu-erh wrappers» scale: ivory, teal, crimson with gold. Only tier 3 has a trim of its own.
export const CAKE_COLOURS: Record<BadgeCakeState, CakeColours> = {
  1: {
    edge: "oklch(0.36 0.02 60)",
    face: "oklch(0.95 0.025 85)",
    face2: "oklch(0.92 0.03 82)",
    ink: "oklch(0.3 0.02 60)",
    trim: "oklch(0.36 0.02 60)",
  },
  2: {
    edge: "oklch(0.38 0.08 200)",
    face: "oklch(0.58 0.1 195)",
    face2: "oklch(0.54 0.1 197)",
    ink: "oklch(0.99 0.01 195)",
    trim: "oklch(0.38 0.08 200)",
  },
  3: {
    edge: "oklch(0.33 0.12 18)",
    face: "oklch(0.47 0.17 18)",
    face2: "oklch(0.43 0.16 18)",
    ink: "oklch(0.86 0.13 85)",
    trim: "oklch(0.8 0.14 82)",
  },
  locked: {
    edge: "var(--muted-foreground)",
    face: "var(--muted)",
    face2: "var(--muted)",
    ink: "var(--muted-foreground)",
    trim: "var(--muted-foreground)",
  },
};

const BEAD_COUNT = 28;
const BEAD_RING_RADIUS = 43.6;
const BEAD_CENTRES = Array.from({ length: BEAD_COUNT }, (_, index) => {
  const angle = (index / BEAD_COUNT) * 2 * Math.PI - Math.PI / 2;
  return {
    cx: toTwoDecimals(60 + BEAD_RING_RADIUS * Math.cos(angle)),
    cy: toTwoDecimals(60 + BEAD_RING_RADIUS * Math.sin(angle)),
  };
});

const PIP_XS = [45, 60, 75];
const PIP_Y = 87;

const YEAR_Y = 35;
const ICON_X = 42;
const ICON_Y = 39.6;
const ICON_SIZE = 36;
// Cake units per icon unit: the icon's 24-unit box is drawn 36 wide.
const ICON_UNIT = ICON_SIZE / 24;
// Without teapots, year and icon drop 7.7 together so they sit in the middle of the cake instead of above an empty
// row. Written out because 39.6 + 7.7 is not 47.3 in floating point.
const YEAR_Y_WITHOUT_PIPS = 42.7;
const ICON_Y_WITHOUT_PIPS = 47.3;
const NO_OFFSET: BadgeIconOffset = [0, 0];

/**
 * A badge drawn as a pu-erh cake: a rim, a face with tick marks, the edition year, the badge's icon and, for a
 * three-tier badge, three teapots filled up to the tier. A locked badge is only a dashed outline and the icon.
 * Decorative: the page says in text what the badge is and which tier it reached.
 */
export default function BadgeCake({
  className,
  icon,
  iconOffset = NO_OFFSET,
  pipCount,
  state,
  year,
}: Readonly<BadgeCakeProps>) {
  const svgClassName = cn("block size-26 shrink-0 overflow-visible", className);
  const style = toCakeStyle(CAKE_COLOURS[state]);

  if (state === "locked") {
    return (
      <svg aria-hidden="true" className={svgClassName} style={style} viewBox="0 0 120 120">
        <circle
          className="stroke-(--edge)"
          cx="60"
          cy="60"
          fill="none"
          r="54"
          strokeDasharray="4 3"
          strokeWidth={1.4}
        />
        {/* 0.8 rather than the design's 0.6 so the icon reaches 3:1 against the card. */}
        <CakeIcon className="opacity-80" icon={icon} offset={iconOffset} y={ICON_Y} />
      </svg>
    );
  }

  const hasPips = pipCount === 3;
  return (
    <svg aria-hidden="true" className={svgClassName} style={style} viewBox="0 0 120 120">
      <circle className="fill-(--edge)" cx="60" cy="60" r="57" />
      <circle className="fill-(--face)" cx="60" cy="60" r="54" />
      <circle
        className="stroke-(--edge)"
        cx="60"
        cy="60"
        fill="none"
        opacity={0.5}
        r="49"
        strokeDasharray="0.9 2.3"
        strokeWidth={5}
      />
      <circle className="fill-(--face2)" cx="60" cy="60" r="41" />
      {state === 2 && <circle className="stroke-(--edge)" cx="60" cy="60" fill="none" r="43.5" strokeWidth={1} />}
      {state === 3 && (
        <>
          <circle className="stroke-(--trim)" cx="60" cy="60" fill="none" r="55.5" strokeWidth={1.3} />
          {BEAD_CENTRES.map(({ cx, cy }) => (
            <circle className="fill-(--trim)" cx={cx} cy={cy} data-slot="badge-bead" key={`${cx},${cy}`} r="1.25" />
          ))}
        </>
      )}
      <text
        className="fill-(--ink) font-sans text-[8.5px] font-semibold tracking-[0.12em]"
        data-slot="badge-year"
        textAnchor="middle"
        x="60"
        y={hasPips ? YEAR_Y : YEAR_Y_WITHOUT_PIPS}
      >
        {year}
      </text>
      <CakeIcon icon={icon} offset={iconOffset} y={hasPips ? ICON_Y : ICON_Y_WITHOUT_PIPS} />
      {hasPips && PIP_XS.map((x, index) => <TeapotPip filled={index < state} key={x} x={x} />)}
    </svg>
  );
}

// The icon alone in the cake: its 36-unit box centred in the 120-unit one.
const ICON_Y_CENTRED = 42;

/**
 * A tier not reached yet: the cake's outline dashed in the tier's edge colour, its face faded and the icon in the
 * edge colour. Decorative, like `BadgeCake`.
 */
export function BadgeCakeOutline({
  className,
  icon,
  iconOffset = NO_OFFSET,
  tier,
}: Readonly<{ className?: string; icon: BadgeIcon; iconOffset?: BadgeIconOffset; tier: 1 | 2 | 3 }>) {
  return (
    <svg
      aria-hidden="true"
      className={cn("block size-26 shrink-0 overflow-visible", className)}
      style={toCakeStyle({ ...CAKE_COLOURS[tier], ink: CAKE_COLOURS[tier].edge })}
      viewBox="0 0 120 120"
    >
      <circle className="fill-(--face)" cx="60" cy="60" opacity={0.3} r="54" />
      <circle
        className="stroke-(--edge)"
        cx="60"
        cy="60"
        fill="none"
        r="54"
        strokeDasharray="7.5 5.07"
        strokeWidth={3}
      />
      <CakeIcon className="opacity-85" icon={icon} offset={iconOffset} y={ICON_Y_CENTRED} />
    </svg>
  );
}

/** The icon in its 36-unit box at x 42, moved by its optical offset (icon units, 1.5 cake units each). */
function CakeIcon({
  className,
  icon: Icon,
  offset: [dx, dy],
  y,
}: Readonly<{ className?: string; icon: BadgeIcon; offset: BadgeIconOffset; y: number }>) {
  return (
    <Icon
      className={cn("text-(--ink)", className)}
      height={ICON_SIZE}
      strokeWidth={1.75}
      width={ICON_SIZE}
      x={ICON_X + ICON_UNIT * dx}
      y={y + ICON_UNIT * dy}
    />
  );
}

function TeapotPip({ filled, x }: Readonly<{ filled: boolean; x: number }>) {
  const transform = `translate(${x} ${PIP_Y})`;
  if (filled) {
    return (
      <g data-filled="true" data-slot="badge-pip" transform={transform}>
        <path className="fill-(--ink)" d={TEAPOT_BODY_PATH} />
        <path className="stroke-(--ink)" d={TEAPOT_HANDLE_PATH} fill="none" strokeLinecap="round" strokeWidth={1.2} />
      </g>
    );
  }
  // 0.8 rather than the design's 0.45 so an empty teapot still reaches 3:1 against the centre.
  return (
    <g
      className="stroke-(--ink)"
      data-filled="false"
      data-slot="badge-pip"
      fill="none"
      opacity={0.8}
      strokeLinejoin="round"
      strokeWidth={0.8}
      transform={transform}
    >
      <path d={TEAPOT_BODY_PATH} />
      <path d={TEAPOT_HANDLE_PATH} />
    </g>
  );
}

function toCakeStyle(colours: CakeColours): CSSProperties {
  return {
    "--edge": colours.edge,
    "--face": colours.face,
    "--face2": colours.face2,
    "--ink": colours.ink,
    "--trim": colours.trim,
  } as CSSProperties;
}

function toTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}
