"use client";

import { LazyMotion, MotionConfig } from "motion/react";
import * as m from "motion/react-m";

const loadMotionFeatures = () => import("@/lib/motion-features").then((module) => module.default);

/**
 * The fixed bar. As motion's layout root, the sliding current-section pill inside it is measured against the bar,
 * not the page, so the scroll reset of a navigation does not throw it up or down. A layout root must be measured
 * itself, hence `layout`; "position" so a change of width (a scrollbar appearing) never scales the bar.
 */
function NavbarHeader({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <LazyMotion features={loadMotionFeatures} strict>
      <MotionConfig reducedMotion="user">
        <m.header className={className} layout="position" layoutRoot>
          {children}
        </m.header>
      </MotionConfig>
    </LazyMotion>
  );
}
export default NavbarHeader;
