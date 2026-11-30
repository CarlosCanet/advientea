"use client";

import type { Transition } from "motion/react";

import { cn } from "cn";
import { Clock, Coffee, Lock } from "lucide-react";
import { LazyMotion, MotionConfig, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";

import BrandText from "@/components/BrandText";
import { Badge } from "@/components/ui/badge";

/** What the face of a door that opens shows under its number. */
export type CalendarDoorContent = { kind: "tea"; name: string } | { kind: "teaAt"; time: string };

type CalendarDoorProps = ({ content: CalendarDoorContent; href: string } | { href: null; lockedMessage: string }) & {
  dayNumber: number;
  isToday: boolean;
};

type DoorMotion = "closed" | "opening" | "rattling";

/** Where the light starts (the door's frame), the screen it grows to and the cup's final size, all in viewport pixels. */
type StepIn = { cupSize: number; from: DOMRect; height: number; width: number };

const loadMotionFeatures = () => import("@/lib/motion-features").then((module) => module.default);

const OPEN: Transition = { duration: 0.5, ease: [0.3, 0.7, 0.3, 1] };
const OPEN_ANGLE = -100;
// A locked door is pulled three times, a little less each time, and knocks back against its frame.
const PULL: Transition = { duration: 0.7, ease: "easeOut", times: [0, 0.18, 0.3, 0.5, 0.62, 0.82, 1] };
const PULL_ANGLES = [0, -16, 0, -9, 0, -3, 0];
// Once the door is open we step through: the whole doorway, frame and light, grows as if we walked up to it, until the
// frame passes the screen's edges and only the light is left. The cup grows with it, from the door's 28 px to three
// quarters of the screen's shorter side, its stroke thinning from the door's 2 so it does not turn heavy. Same timing
// for both, so the cup never outgrows the light.
const STEP_IN: Transition = { duration: 0.45, ease: [0.5, 0, 0.75, 0] };
const CUP_START_SIZE = 28;
const CUP_SHARE_OF_SCREEN = 0.75;
const CUP_START_STROKE = 2;
const CUP_END_STROKE = 1.25;
// If the browser skips the animation's end (a hidden tab), the door still leads in.
const ENTER_FALLBACK_MS = 1500;

const FRAME =
  "relative block h-full min-h-28 rounded-xl bg-foreground/15 outline-none perspective-midrange focus-visible:focus-ring";
const FACE =
  "relative flex h-full min-h-28 origin-left flex-col items-center gap-1 rounded-xl border-2 px-2 pt-3 pb-2.5 text-center shadow-xs backface-hidden";
// A door that opens is die-cut like an advent calendar's: dotted at the top, bottom and right, solid at the hinge.
const DIE_CUT = "border-dotted [border-left-style:solid]";
const LIGHT = "bg-honey text-honey-foreground";
// The growing light starts as solid as the door's and clears as it grows, so the calendar shows through as we step in.
const STEP_IN_LIGHT_OPACITY = 0.6;
// Must match FRAME (rounded-xl) and the light behind the door (inset-1.5, rounded-lg), so the doorway takes over unseen.
const FRAME_INSET = 6;
const FRAME_RADIUS = 14;
const LIGHT_RADIUS = 10;

/**
 * One day of the calendar as a little door. A door that opens swings on its hinge when pressed, and its light then
 * grows to fill the screen before the day loads; a locked one is pulled, does not give, and says when it opens. With
 * reduced motion nothing moves: the link just navigates and the locked door only says when it opens.
 */
function CalendarDoor(props: CalendarDoorProps) {
  const { dayNumber, isToday } = props;
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const [doorMotion, setDoorMotion] = useState<DoorMotion>("closed");
  const [stepIn, setStepIn] = useState<null | StepIn>(null);
  // Measured once the door has swung open, not on the press: the page may have scrolled meanwhile.
  const frameRef = useRef<HTMLAnchorElement>(null);
  const entered = useRef(false);

  const href = props.href;
  const enter = useCallback(
    (target: string) => {
      if (entered.current) {
        return;
      }
      entered.current = true;
      router.push(target);
    },
    [router],
  );

  useEffect(() => {
    if (doorMotion !== "opening" || href === null) {
      return;
    }
    const timeoutId = setTimeout(() => enter(href), ENTER_FALLBACK_MS);
    return () => clearTimeout(timeoutId);
  }, [doorMotion, enter, href]);

  const face = (
    <m.span
      animate={
        doorMotion === "opening"
          ? { filter: "brightness(0.8)", rotateY: OPEN_ANGLE }
          : doorMotion === "rattling"
            ? { filter: "brightness(1)", rotateY: PULL_ANGLES }
            : { filter: "brightness(1)", rotateY: 0 }
      }
      className={cn(
        FACE,
        // Every face is opaque: the light behind an open door must not show through a closed one.
        href === null
          ? "border-solid border-foreground/20 bg-muted text-muted-foreground"
          : isToday
            ? cn(DIE_CUT, "border-honey-foreground/35 bg-honey text-honey-foreground")
            : cn(DIE_CUT, "border-foreground/25 bg-popover"),
      )}
      // Motion also reports the end of the hover tilt and of interrupted animations; only the swing's end counts.
      onAnimationComplete={(definition) => {
        const angle = typeof definition === "object" && "rotateY" in definition ? definition.rotateY : undefined;
        if (doorMotion === "rattling" && Array.isArray(angle)) {
          setDoorMotion("closed");
        }
        if (doorMotion === "opening" && angle === OPEN_ANGLE && frameRef.current) {
          const root = document.documentElement;
          setStepIn({
            cupSize: Math.round(Math.min(root.clientWidth, root.clientHeight) * CUP_SHARE_OF_SCREEN),
            from: frameRef.current.getBoundingClientRect(),
            height: root.clientHeight,
            width: root.clientWidth,
          });
        }
      }}
      transition={doorMotion === "rattling" ? PULL : OPEN}
      whileHover={href !== null && doorMotion === "closed" ? { rotateY: -14 } : undefined}
    >
      {/* The number, the badge and the lock rattle as one piece, so the number never stays put while the lock shakes. */}
      <m.span
        animate={doorMotion === "rattling" ? { rotate: [0, -14, 10, -6, 0] } : { rotate: 0 }}
        className="flex flex-1 flex-col items-center gap-1"
        transition={{ duration: 0.5, ease: "easeOut" }}
      >
        <span className="font-display text-4xl leading-none tabular-nums">
          <span className="sr-only">Día </span>
          {dayNumber}
          <span className="sr-only">, </span>
        </span>
        {isToday && (
          <Badge className="bg-honey-foreground text-honey">
            Hoy<span className="sr-only">, </span>
          </Badge>
        )}
        {href === null ? (
          <span className="mt-auto flex items-center gap-1 text-xs">
            <Lock aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="sr-only">{props.lockedMessage}</span>
          </span>
        ) : (
          <DoorLabel content={props.content} />
        )}
      </m.span>
    </m.span>
  );

  // The notch for a finger, cut in the calendar rather than in the door, so it stays put while the door moves. Pale
  // while the door is intact, dark once the day is open, as if the cardboard there had been torn.
  const notch = (
    <span
      aria-hidden="true"
      className={cn(
        "absolute top-1/2 right-0 z-10 h-8 w-4 -translate-y-1/2 rounded-l-full shadow-[inset_1px_0_2px_rgb(0_0_0/0.15)]",
        href === null ? "bg-foreground/10" : "bg-foreground/35",
      )}
    />
  );

  return (
    <LazyMotion features={loadMotionFeatures} strict>
      <MotionConfig reducedMotion="user">
        {href === null ? (
          <button
            aria-disabled="true"
            className={cn(FRAME, "w-full cursor-not-allowed")}
            onClick={() => {
              // One toast per door, however often it is pressed.
              toast(<BrandText>{props.lockedMessage}</BrandText>, { id: `door-${dayNumber}` });
              if (!reduceMotion) {
                setDoorMotion("rattling");
              }
            }}
            type="button"
          >
            {face}
            {notch}
          </button>
        ) : (
          <Link
            aria-current={isToday ? "date" : undefined}
            className={FRAME}
            href={href}
            onClick={(event) => {
              // A second press while the door opens would let the link navigate on its own, and then again at the end.
              if (doorMotion === "opening") {
                event.preventDefault();
                return;
              }
              const isPlainClick =
                event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
              if (reduceMotion || !isPlainClick) {
                return;
              }
              event.preventDefault();
              setDoorMotion("opening");
            }}
            ref={frameRef}
          >
            <span
              aria-hidden="true"
              className={cn(
                "absolute inset-1.5 flex items-center justify-center rounded-lg",
                LIGHT,
                // The doorway takes over from here; both at once would double the light.
                stepIn !== null && "opacity-0",
              )}
            >
              <Coffee className="size-7" />
            </span>
            {face}
            {notch}
          </Link>
        )}
        {/* The step in, outside the grid: a fixed layer inside the door's 3D frame would be placed against the frame,
            not the screen. It keeps the screen lit until the day replaces the calendar. */}
        {stepIn !== null &&
          href !== null &&
          createPortal(<DoorwayStepIn onComplete={() => enter(href)} stepIn={stepIn} />, document.body)}
      </MotionConfig>
    </LazyMotion>
  );
}

/**
 * The doorway grown to the screen. It scales by the factor that takes the door's frame to the whole screen, and its
 * light ends a corner radius past each edge, so neither the frame nor a rounded corner is left on screen.
 */
function DoorwayStepIn({ onComplete, stepIn }: { onComplete: () => void; stepIn: StepIn }) {
  const { from, height, width } = stepIn;
  const growth = Math.max(width / from.width, height / from.height);
  const inset = FRAME_INSET * growth;
  const lightRadius = LIGHT_RADIUS * growth;
  const overflow = lightRadius + inset;
  return (
    <m.div
      animate={{
        borderRadius: FRAME_RADIUS * growth,
        borderWidth: inset,
        height: height + 2 * overflow,
        left: -overflow,
        top: -overflow,
        width: width + 2 * overflow,
      }}
      aria-hidden="true"
      // Only a border, so the light inside lets the page show through; the light is clipped to the border's inner curve. Its colour is the frame's as it looks on the
      // card: foreground at 15 % over card, made opaque.
      className="fixed z-60 overflow-hidden border-solid border-[color-mix(in_oklab,var(--foreground)_15%,var(--card))]"
      initial={{
        borderRadius: FRAME_RADIUS,
        borderWidth: FRAME_INSET,
        height: from.height,
        left: from.left,
        top: from.top,
        width: from.width,
      }}
      onAnimationComplete={onComplete}
      transition={STEP_IN}
    >
      <div className="relative flex size-full items-center justify-center text-honey-foreground">
        <m.span
          animate={{ opacity: STEP_IN_LIGHT_OPACITY }}
          className="absolute inset-0 bg-honey"
          initial={{ opacity: 1 }}
          transition={STEP_IN}
        />
        {/* Its size grows, not its scale, so it stays sharp all the way. */}
        <m.span
          animate={{ "--cup-stroke": CUP_END_STROKE, height: stepIn.cupSize, width: stepIn.cupSize }}
          className="relative block [&_svg]:[stroke-width:var(--cup-stroke)]"
          initial={{ "--cup-stroke": CUP_START_STROKE, height: CUP_START_SIZE, width: CUP_START_SIZE }}
          transition={STEP_IN}
        >
          <Coffee className="size-full" />
        </m.span>
      </div>
    </m.div>
  );
}

function DoorLabel({ content }: { content: CalendarDoorContent }) {
  if (content.kind === "tea") {
    return <span className="mt-auto line-clamp-2 text-sm font-semibold break-words">{content.name}</span>;
  }
  return (
    <span className="mt-auto flex items-center gap-1 text-xs font-medium">
      <Clock aria-hidden="true" className="size-3.5 shrink-0" />
      <span className="sr-only">el té se desvela a las </span>
      {content.time}
    </span>
  );
}

export default CalendarDoor;
