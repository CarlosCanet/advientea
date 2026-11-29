import { cn } from "@/lib/utils";

const WIDTHS = {
  narrow: "max-w-narrow",
  reading: "max-w-reading",
  wide: "max-w-wide",
} as const;

interface PageContainerProps {
  children: React.ReactNode;
  /** On the content box, for its layout and the breakpoint steps of its width (`lg:max-w-wide`, `xl:max-w-shell`). */
  className?: string;
  /** On the outer box, which holds the gutter and the vertical rhythm. */
  outerClassName?: string;
  /** The content's max width; a narrower screen gives it the screen minus the gutter. */
  width: keyof typeof WIDTHS;
}

/**
 * A page's body below the navbar. The gutter sits outside the max width, so a width names the content's own and the
 * content lines up with the navbar, which has the same gutter.
 */
export default function PageContainer({ children, className, outerClassName, width }: PageContainerProps) {
  return (
    <div className={cn("px-4 pt-5 pb-8 sm:px-6 lg:pb-10", outerClassName)}>
      <div className={cn("mx-auto w-full", WIDTHS[width], className)}>{children}</div>
    </div>
  );
}
