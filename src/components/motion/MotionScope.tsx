"use client";

import { LazyMotion, MotionConfig } from "motion/react";

const loadMotionFeatures = () => import("@/lib/motion-features").then((module) => module.default);

/** Loads motion's features on demand for the `m` components inside, and keeps their transforms still for anyone who asks for reduced motion. */
export default function MotionScope({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <LazyMotion features={loadMotionFeatures} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
