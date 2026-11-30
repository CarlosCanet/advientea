"use client";

import type { TargetAndTransition, Transition, Variants } from "motion/react";

import { AnimatePresence, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useRef, useState } from "react";

import MotionScope from "@/components/motion/MotionScope";

/** "unfold" for a story part taking its placeholder's place, "pop" for the tea's name taking the «?»'s. */
type RevealEffect = "pop" | "unfold";

interface RevealEffectSteps {
  hidden: TargetAndTransition;
  shown: TargetAndTransition;
  transition: Transition;
}

const EFFECTS: Record<RevealEffect, RevealEffectSteps> = {
  pop: {
    hidden: { opacity: 0, scale: 0.85 },
    shown: { opacity: 1, scale: 1 },
    transition: { bounce: 0.3, duration: 0.4, type: "spring" },
  },
  // Clipped only while the height moves, so focus rings inside are never cut.
  unfold: {
    hidden: { height: 0, opacity: 0, overflow: "hidden" },
    shown: { height: "auto", opacity: 1, overflow: "hidden", transitionEnd: { overflow: "visible" } },
    transition: { duration: 0.25, ease: "easeOut" },
  },
};

// A height that moves is motion too: with reduced motion the reveal only fades.
const REDUCED: RevealEffectSteps = {
  hidden: { opacity: 0 },
  shown: { opacity: 1 },
  transition: { duration: 0.2 },
};

function toVariants({ hidden, shown }: RevealEffectSteps): Variants {
  return {
    // A copy loaded unseen leaves at once: the replay that takes its place is the only movement.
    hidden: (isReplay: boolean) => (isReplay ? { ...hidden, transition: { duration: 0 } } : hidden),
    shown,
  };
}

function toSeenKey(dayId: string, piece: string): string {
  return `advientea:day:${dayId}:seen:${piece}`;
}

// Without storage (private windows, blocked site data) every reveal counts as unseen: it just plays again.
function hasSeen(key: string): boolean {
  try {
    return window.localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}

function markSeen(key: string) {
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    // Nothing to remember it in.
  }
}

interface RevealOnceProps {
  /** What the server sends for the current state: the placeholder before the reveal, the content after it. */
  children: React.ReactNode;
  className?: string;
  dayId: string;
  effect: RevealEffect;
  isRevealed: boolean;
  /** Which reveal of the day, such as "part2" or "tea". */
  piece: string;
}

/**
 * Plays a reveal the first time this browser sees it: when the page refreshes itself at the reveal hour, or on the
 * first load after it. The server still decides what is revealed, so nothing hidden reaches the HTML early; a reveal
 * already seen loads still.
 */
export default function RevealOnce({ children, className, dayId, effect, isRevealed, piece }: RevealOnceProps) {
  const reduceMotion = useReducedMotion();
  const steps = reduceMotion ? REDUCED : EFFECTS[effect];
  // A reveal loaded unseen is replaced by a fresh copy that plays it; one that arrives while the page is open plays on
  // its own. A fresh copy, not a change of target: motion skips the first animation of what it renders at load.
  const [isReplay, setIsReplay] = useState(false);
  const isMounted = useRef(false);
  const seenKey = toSeenKey(dayId, piece);

  useEffect(() => {
    const isFirstRun = !isMounted.current;
    isMounted.current = true;
    if (!isRevealed || hasSeen(seenKey)) {
      return;
    }
    markSeen(seenKey);
    if (isFirstRun) {
      setIsReplay(true);
    }
  }, [isRevealed, seenKey]);

  return (
    <MotionScope>
      <div className="relative w-full min-w-0">
        <AnimatePresence custom={isReplay} initial={false} mode={effect === "pop" ? "popLayout" : "sync"}>
          <m.div
            animate="shown"
            className={className}
            custom={isReplay}
            exit="hidden"
            initial="hidden"
            key={isRevealed ? (isReplay ? "replayed" : "revealed") : "waiting"}
            transition={steps.transition}
            variants={toVariants(steps)}
          >
            {children}
          </m.div>
        </AnimatePresence>
      </div>
    </MotionScope>
  );
}
