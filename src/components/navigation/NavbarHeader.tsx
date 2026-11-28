"use client";

import { LazyMotion, m, MotionConfig } from "motion/react";

const loadMotionFeatures = () => import("@/lib/motion-features").then((module) => module.default);

/**
 * The fixed bar. As motion's layout root, the sliding current-section pill inside it is measured against the bar,
 * not the page, so the scroll reset of a navigation does not throw it up or down.
 */
function NavbarHeader({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <LazyMotion features={loadMotionFeatures} strict>
      <MotionConfig reducedMotion="user">
        <m.header className={className} layout layoutRoot>
          {children}
        </m.header>
      </MotionConfig>
    </LazyMotion>
  );
}
export default NavbarHeader;
