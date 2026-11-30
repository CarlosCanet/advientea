"use client";

import * as m from "motion/react-m";

import MotionScope from "@/components/motion/MotionScope";

// The steps rise left to right as the eye reads them: second, first, third. Indexed by podium position (first,
// second, third).
const RISE_DELAYS = [0.12, 0, 0.24];

/**
 * One step of the podium. It rises into place with a little overshoot when the ranking first renders, the page's one
 * moment; with reduced motion it only fades in.
 */
export default function PodiumStep({
  children,
  className,
  position,
}: Readonly<{ children: React.ReactNode; className?: string; position: number }>) {
  return (
    <MotionScope>
      <m.li
        animate={{ opacity: 1, y: 0 }}
        className={className}
        initial={{ opacity: 0, y: 40 }}
        transition={{ bounce: 0.45, delay: RISE_DELAYS[position] ?? 0, duration: 0.6, type: "spring" }}
      >
        {children}
      </m.li>
    </MotionScope>
  );
}
