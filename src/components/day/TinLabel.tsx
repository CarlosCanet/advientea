"use client";

import type { Transition } from "motion/react";

import { cn } from "cn";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useRef, useState } from "react";

import MotionScope from "@/components/motion/MotionScope";

/** The corner of the label nearest the press, which curls up. */
type Corner = { isRight: boolean; isTop: boolean };

// Even a quick tap shows the corner curling before it lies flat again.
const MIN_LIFT_MS = 300;
const CURL: Transition = { duration: 0.2, ease: "easeOut" };

const SHELL = "min-w-0 rounded-2xl bg-label p-1.5 text-honey-foreground shadow-sm";
const RULES =
  "flex min-w-0 flex-col items-center gap-1.5 rounded-xl border-2 border-label-line px-4 py-3.5 text-center outline-1 -outline-offset-6 outline-label-line sm:px-6";

/**
 * A tea tin's label on the brand band: cream paper with a gold double rule. The day's tea and the tea form share it,
 * so the two cannot drift. Honey-foreground on the cream is 10:1. A label that peels curls up the corner nearest a
 * press, like paper coming off the tin: only a flourish, so it has no role and nothing for the keyboard.
 */
export default function TinLabel({
  children,
  className,
  peels = false,
}: Readonly<{ children: React.ReactNode; className?: string; peels?: boolean }>) {
  if (!peels) {
    return (
      <div className={cn(SHELL, className)}>
        <div className={RULES}>{children}</div>
      </div>
    );
  }
  return (
    <MotionScope>
      <PeelingLabel className={className}>{children}</PeelingLabel>
    </MotionScope>
  );
}

function PeelingLabel({ children, className }: Readonly<{ children: React.ReactNode; className?: string }>) {
  const reduceMotion = useReducedMotion();
  const [corner, setCorner] = useState<Corner>({ isRight: true, isTop: true });
  const [isLifted, setIsLifted] = useState(false);
  const pressedAt = useRef(0);
  const dropTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(dropTimer.current), []);

  const drop = () => {
    clearTimeout(dropTimer.current);
    dropTimer.current = setTimeout(
      () => setIsLifted(false),
      Math.max(0, MIN_LIFT_MS - (performance.now() - pressedAt.current)),
    );
  };

  return (
    <div
      className={cn(SHELL, "relative", className)}
      onPointerCancel={drop}
      onPointerDown={(event) => {
        const target = event.target as Element;
        // Links, buttons and the popover (portalled, but its events still bubble here) keep their own presses.
        if (reduceMotion || !event.isPrimary || !event.currentTarget.contains(target) || target.closest("a, button")) {
          return;
        }
        const box = event.currentTarget.getBoundingClientRect();
        setCorner({
          isRight: event.clientX > box.left + box.width / 2,
          isTop: event.clientY < box.top + box.height / 2,
        });
        pressedAt.current = performance.now();
        clearTimeout(dropTimer.current);
        setIsLifted(true);
      }}
      onPointerLeave={drop}
      onPointerUp={drop}
    >
      <div className={RULES}>{children}</div>
      {/* Drawn for the top right corner and mirrored for the others. */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute size-5",
          corner.isTop ? "top-0" : "bottom-0 -scale-y-100",
          corner.isRight ? "right-0" : "left-0 -scale-x-100",
        )}
      >
        <m.div
          animate={{ scale: isLifted ? 1 : 0 }}
          className="relative size-full"
          initial={false}
          style={{ originX: 1, originY: 0 }}
          transition={CURL}
        >
          {/* The corner come off the tin shows the band behind it. */}
          <div className="absolute inset-0 bg-brand [clip-path:polygon(0_0,100%_0,100%_100%)]" />
          {/* The paper's back, folded over the label; the shadow sits on a wrapper, since a clip-path cuts its own. */}
          <div className="absolute inset-0 drop-shadow-[-1px_1px_1.5px_rgb(0_0_0/0.3)]">
            <div className="size-full rounded-bl-sm bg-linear-to-tr from-label-line/60 to-label-line/30 [clip-path:polygon(0_0,100%_100%,0_100%)]" />
          </div>
        </m.div>
      </div>
    </div>
  );
}
