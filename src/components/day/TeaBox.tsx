import { Leaf, Sprout, Store, UserRound } from "lucide-react";

import type { TeaType } from "@/generated/prisma/enums";

import BrandText from "@/components/BrandText";
import ClampedText from "@/components/day/ClampedText";
import RevealOnce from "@/components/day/RevealOnce";
import TinLabel from "@/components/day/TinLabel";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { HOURS, toHourText } from "@/lib/advientea-rules";
import { TEA_TYPE_LABELS } from "@/lib/utils";

/** The tea once its hour has come; before that the page passes nothing, so the name never reaches the HTML. */
export interface RevealedTea {
  /** A short line under the name, such as what is in the blend. */
  description: null | string;
  /** The catalogue names, alphabetical; a guess target too. */
  ingredients: string[];
  name: string;
  storeName: null | string;
  /** A guess target too, so it reaches the HTML only with the name. */
  teaType: TeaType;
  url: null | string;
}

/** Who brought the tea once their name is out, or when it will be; signed-in viewers only, after the tea's reveal. */
export type BringerLine = { name: string } | { revealLabel: string };

interface TeaBoxProps {
  bringer: BringerLine | null;
  className?: string;
  /** The day whose reveal this browser remembers seeing; left out where nothing is revealed, as in the preview. */
  revealDayId?: string;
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

/** One line under the name: the tea's type and, when there is one, its shop; it wraps when the shop is long. */
function MetaLine({ tea }: Readonly<{ tea: RevealedTea }>) {
  const label = tea.storeName || (tea.url ? toHostname(tea.url) : null);
  return (
    <p className="flex max-w-full min-w-0 flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-sm">
      <span className="inline-flex items-center gap-1.5 font-semibold">
        <Leaf aria-hidden="true" className="size-4 shrink-0" />
        <BrandText>{TEA_TYPE_LABELS[tea.teaType] ?? tea.teaType}</BrandText>
      </span>
      {label && (
        <>
          <span aria-hidden="true">·</span>
          <span className="inline-flex max-w-full min-w-0 items-center gap-1.5">
            <Store aria-hidden="true" className="size-4 shrink-0" />
            <ShopName label={label} url={tea.url} />
          </span>
        </>
      )}
    </p>
  );
}

function ShopName({ label, url }: Readonly<{ label: string; url: null | string }>) {
  return url ? (
    <a
      className="min-w-0 rounded-sm font-medium [overflow-wrap:anywhere] underline underline-offset-4 outline-none focus-visible:focus-ring pointer-coarse:py-3"
      href={url}
      rel="noopener noreferrer"
      target="_blank"
    >
      {label}
    </a>
  ) : (
    <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{label}</span>
  );
}

const INGREDIENT_LIST = new Intl.ListFormat("es", { style: "long", type: "conjunction" });

/** The ingredients as one short line: «Menta, Jengibre y Limón». */
function IngredientsLine({ ingredients }: Readonly<{ ingredients: string[] }>) {
  return (
    <p className="flex max-w-full min-w-0 items-start justify-center gap-1.5 text-sm text-balance">
      <Sprout aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span className="min-w-0">
        <span className="sr-only">Ingredientes: </span>
        {INGREDIENT_LIST.format(ingredients)}
      </span>
    </p>
  );
}

function Bringer({ bringer }: Readonly<{ bringer: BringerLine }>) {
  return (
    <div className="flex max-w-full min-w-0 items-center justify-center gap-1.5 text-sm">
      <UserRound aria-hidden="true" className="size-4 shrink-0" />
      {"name" in bringer ? (
        <p className="min-w-0 [overflow-wrap:anywhere]">
          Proponen<span className="italic">Té</span>: {bringer.name}
        </p>
      ) : (
        <BringerReveal revealLabel={bringer.revealLabel} />
      )}
    </div>
  );
}

function BringerReveal({ revealLabel }: Readonly<{ revealLabel: string }>) {
  return (
    <div className="flex items-center justify-center gap-2">
      <span>
        Proponen<span className="italic">Té</span>:
      </span>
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
          <span className="sr-only">{revealLabel}</span>
        </PopoverTrigger>
        <PopoverContent side="bottom">{revealLabel}</PopoverContent>
      </Popover>
    </div>
  );
}

/**
 * The day's tea as a tin's label on the brand band. Before 20:00 a "?" and when it comes out; then its name, a line
 * with its type and shop, its description, its ingredients and, as a signature, who brought it.
 */
export default function TeaBox({ bringer, className, revealDayId, tea }: TeaBoxProps) {
  const content = tea ? (
    <>
      <p className="max-w-full font-display text-2xl leading-tight text-balance [overflow-wrap:anywhere] sm:text-3xl">
        {tea.name}
      </p>
      <MetaLine tea={tea} />
      {tea.description && (
        <ClampedText
          clampClassName="max-sm:line-clamp-2"
          className="text-sm text-balance"
          moreLabel="Leer más"
          text={tea.description}
          toggleClassName="self-center text-sm"
          wrapperClassName="max-w-full items-center"
        />
      )}
      {tea.ingredients.length > 0 && <IngredientsLine ingredients={tea.ingredients} />}
      {bringer && <Bringer bringer={bringer} />}
    </>
  ) : (
    <>
      <p aria-hidden="true" className="font-display text-5xl leading-none">
        ?
      </p>
      <p className="text-sm">
        <span className="sr-only">Té desconocido. </span>Se desvela a las {toHourText(HOURS.TEA)}
      </p>
    </>
  );
  return (
    <TinLabel className={className} peels>
      {revealDayId ? (
        <RevealOnce
          className="flex min-w-0 flex-col items-center gap-1.5"
          dayId={revealDayId}
          effect="pop"
          isRevealed={tea !== null}
          piece="tea"
        >
          {content}
        </RevealOnce>
      ) : (
        content
      )}
    </TinLabel>
  );
}
