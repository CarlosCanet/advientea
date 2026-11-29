import { cn } from "cn";
import { Store } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { HOURS, toHourLabel } from "@/lib/advientea-rules";

/** The tea once its hour has come; before that the page passes nothing, so the name never reaches the HTML. */
export interface RevealedTea {
  name: string;
  storeName: null | string;
  url: null | string;
}

/** Who brought the tea once their name is out, or when it will be; signed-in viewers only, after the tea's reveal. */
export type BringerLine = { name: string } | { revealLabel: string };

interface TeaBoxProps {
  bringer: BringerLine | null;
  className?: string;
  tea: null | RevealedTea;
}

/** The store link as people read it: the site, not the whole address. */
function toHostname(url: string): string {
  try {
    return new URL(url).hostname || url;
  } catch {
    return url;
  }
}

function Shop({ tea }: Readonly<{ tea: RevealedTea }>) {
  const label = tea.storeName || (tea.url ? toHostname(tea.url) : null);
  if (!label) {
    return null;
  }
  return (
    <p className="flex max-w-full min-w-0 items-center justify-center gap-1.5 text-sm">
      <Store aria-hidden="true" className="size-4 shrink-0" />
      {tea.url ? (
        <a
          className="min-w-0 rounded-sm font-medium [overflow-wrap:anywhere] underline underline-offset-4 outline-none focus-visible:focus-ring pointer-coarse:py-3"
          href={tea.url}
          rel="noopener noreferrer"
          target="_blank"
        >
          {label}
        </a>
      ) : (
        <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{label}</span>
      )}
    </p>
  );
}

function Bringer({ bringer }: Readonly<{ bringer: BringerLine }>) {
  if ("name" in bringer) {
    return <p className="text-sm [overflow-wrap:anywhere]">Lo propuso {bringer.name}</p>;
  }
  return (
    <div className="flex items-center justify-center gap-2 text-sm">
      Lo propuso
      {/* A popover, not a tooltip: tooltips never open on touch, and most people are on their phones. It opens on hover,
          on a tap and from the keyboard. The bar does not pulse: it is not loading, it is waiting. */}
      <Popover>
        <PopoverTrigger
          closeDelay={150}
          delay={0}
          openOnHover
          render={<button className="inline-flex rounded-md outline-none focus-visible:focus-ring" type="button" />}
        >
          <Skeleton aria-hidden="true" className="h-3.5 w-20 animate-none bg-honey-foreground/60" />
          <span className="sr-only">{bringer.revealLabel}</span>
        </PopoverTrigger>
        <PopoverContent side="bottom">{bringer.revealLabel}</PopoverContent>
      </Popover>
    </div>
  );
}

/**
 * The day's tea as a tin's label on the brand band: cream paper with a gold double rule. Before 20:00 a "?" and when
 * it comes out; then its name, its shop and, as a signature, who brought it. Honey-foreground on the cream is 10:1.
 */
export default function TeaBox({ bringer, className, tea }: TeaBoxProps) {
  return (
    <div className={cn("min-w-0 rounded-2xl bg-label p-1.5 text-honey-foreground shadow-sm", className)}>
      <div className="flex min-w-0 flex-col items-center gap-1.5 rounded-xl border-2 border-label-line px-4 py-3.5 text-center outline-1 -outline-offset-6 outline-label-line sm:px-6">
        {tea ? (
          <>
            <p className="max-w-full font-display text-2xl leading-tight text-balance [overflow-wrap:anywhere] sm:text-3xl">
              {tea.name}
            </p>
            <Shop tea={tea} />
            {bringer && <Bringer bringer={bringer} />}
          </>
        ) : (
          <>
            <p aria-hidden="true" className="font-display text-5xl leading-none">
              ?
            </p>
            <p className="text-sm">
              <span className="sr-only">Té desconocido. </span>Se desvela a las {toHourLabel(HOURS.TEA)} h
            </p>
          </>
        )}
      </div>
    </div>
  );
}
