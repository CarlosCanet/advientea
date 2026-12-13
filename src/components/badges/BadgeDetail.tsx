"use client";

import { cn } from "cn";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

import { BADGE_ICONS } from "@/components/badges/badge-icons";
import BadgeCake, { CAKE_COLOURS } from "@/components/badges/BadgeCake";
import BrandText from "@/components/BrandText";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { type BadgeTier } from "@/lib/badge-rules";
import { type BadgeProgress, toBadgeCakeProps, toProgressLine, toStatusLine, toTierStepLabel } from "@/lib/badge-view";
import { useMediaQuery } from "@/lib/use-media-query";

interface BadgeDetailProps {
  badges: ReadonlyArray<BadgeProgress>;
  isInsider: boolean;
  /** Called with the neighbour's index from the arrows, or null when the detail closes (✕, Escape, outside press). */
  onOpenIndexChange: (index: null | number) => void;
  /** Index into `badges` of the badge shown, or null when closed. */
  openIndex: null | number;
  year: number;
}

const DESKTOP_QUERY = "(min-width: 640px)";
const TIERS: ReadonlyArray<BadgeTier> = [1, 2, 3];

/** One badge in full, a dialog on desktop and a bottom sheet on phones; the arrows walk the shelf without closing. */
export default function BadgeDetail({ badges, isInsider, onOpenIndexChange, openIndex, year }: BadgeDetailProps) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY, false);
  // The detail keeps showing the last badge while it animates closed, after `openIndex` is already null.
  const [shownIndex, setShownIndex] = useState(openIndex);
  if (openIndex !== null && openIndex !== shownIndex) {
    setShownIndex(openIndex);
  }
  const index = openIndex ?? shownIndex;
  const badge = index === null ? undefined : badges[index];

  const isOpen = openIndex !== null;
  const changeOpen = (open: boolean) => {
    if (!open) {
      onOpenIndexChange(null);
    }
  };
  // After the arrows the badge shown may not be the one pressed, so focus goes back to the shown badge's button.
  const toFinalFocus = () =>
    badge ? document.querySelector<HTMLElement>(`[data-badge-year="${year}"][data-badge-key="${badge.key}"]`) : null;

  const body =
    badge && index !== null ? (
      <DetailBody
        badge={badge}
        isDesktop={isDesktop}
        isInsider={isInsider}
        next={badges[index + 1]}
        onNext={() => onOpenIndexChange(index + 1)}
        onPrevious={() => onOpenIndexChange(index - 1)}
        previous={index > 0 ? badges[index - 1] : undefined}
        year={year}
      />
    ) : null;

  if (isDesktop) {
    return (
      <Dialog onOpenChange={changeOpen} open={isOpen}>
        <DialogContent
          className="max-h-[calc(100dvh-2rem)] gap-5 overflow-y-auto sm:max-w-md"
          finalFocus={toFinalFocus}
        >
          {body}
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <Sheet onOpenChange={changeOpen} open={isOpen}>
      <SheetContent
        className="max-h-[85dvh] gap-5 overflow-y-auto rounded-t-3xl p-6"
        finalFocus={toFinalFocus}
        side="bottom"
      >
        {body}
      </SheetContent>
    </Sheet>
  );
}

function DetailBody({
  badge,
  isDesktop,
  isInsider,
  next,
  onNext,
  onPrevious,
  previous,
  year,
}: Readonly<{
  badge: BadgeProgress;
  isDesktop: boolean;
  isInsider: boolean;
  next: BadgeProgress | undefined;
  onNext: () => void;
  onPrevious: () => void;
  previous: BadgeProgress | undefined;
  year: number;
}>) {
  const Title = isDesktop ? DialogTitle : SheetTitle;
  const Description = isDesktop ? DialogDescription : SheetDescription;
  const { icon, offset } = BADGE_ICONS[badge.key];
  const progressLine = toProgressLine(badge);

  return (
    <>
      {/* Clear of the ✕ in the corner. */}
      <div className="flex items-center gap-4 pr-8">
        <BadgeCake
          className="size-21 shrink-0"
          icon={icon}
          iconOffset={offset}
          year={year}
          {...toBadgeCakeProps(badge)}
        />
        <div className="flex min-w-0 flex-col gap-1.5">
          <Title className="text-2xl leading-tight font-bold text-foreground">
            <BrandText>{badge.name}</BrandText>
          </Title>
          <Description className="text-base text-foreground">
            <BrandText>{badge.description}</BrandText>
          </Description>
        </div>
      </div>
      {isInsider && badge.thresholds.length === 3 && <TierLadder badge={badge} />}
      {isInsider && (
        <div className="flex flex-col gap-2">
          {progressLine !== null && <p className="text-base font-bold">{progressLine}</p>}
          <p className="text-muted-foreground">
            <BrandText>{toStatusLine(badge)}</BrandText>
          </p>
        </div>
      )}
      {(previous || next) && (
        <div className="flex items-center gap-2 border-t pt-3">
          {previous && (
            <Button
              aria-label={`Logro anterior: ${previous.name}`}
              className="h-auto min-h-11 max-w-1/2 justify-start text-left whitespace-normal"
              onClick={onPrevious}
              type="button"
              variant="ghost"
            >
              <ChevronLeft aria-hidden="true" />
              <span>
                <BrandText>{previous.name}</BrandText>
              </span>
            </Button>
          )}
          {next && (
            <Button
              aria-label={`Logro siguiente: ${next.name}`}
              className="ml-auto h-auto min-h-11 max-w-1/2 justify-end text-right whitespace-normal"
              onClick={onNext}
              type="button"
              variant="ghost"
            >
              <span>
                <BrandText>{next.name}</BrandText>
              </span>
              <ChevronRight aria-hidden="true" />
            </Button>
          )}
        </div>
      )}
    </>
  );
}

// The rail runs between the centres of the first and last circles (size-7, so 0.875rem in from each side).
const RAIL_REACHED_WIDTH: Record<0 | BadgeTier, string> = {
  0: "w-0",
  1: "w-0",
  2: "w-[calc(50%-0.875rem)]",
  3: "w-[calc(100%-1.75rem)]",
};

function TierLadder({ badge }: Readonly<{ badge: BadgeProgress }>) {
  return (
    <div className="relative">
      <div aria-hidden="true" className="absolute inset-x-3.5 top-3.25 h-0.5 rounded-full bg-border" />
      <div
        aria-hidden="true"
        className={cn("absolute top-3 left-3.5 h-1 rounded-full bg-foreground", RAIL_REACHED_WIDTH[badge.tier])}
      />
      <ol className="relative grid grid-cols-3" data-slot="badge-ladder">
        {TIERS.map((tier) => {
          const isReached = tier <= badge.tier;
          const colours = CAKE_COLOURS[tier];
          return (
            <li
              className={cn(
                "flex flex-col gap-1",
                tier === 1 && "items-start text-left",
                tier === 2 && "items-center text-center",
                tier === 3 && "items-end text-right",
              )}
              data-reached={isReached}
              key={tier}
            >
              {isReached ? (
                <span
                  aria-hidden="true"
                  className="flex size-7 items-center justify-center rounded-full border-2"
                  style={{ backgroundColor: colours.face, borderColor: colours.edge, color: colours.ink }}
                >
                  <Check className="size-4" strokeWidth={3} />
                </span>
              ) : (
                <span
                  aria-hidden="true"
                  className="flex size-7 items-center justify-center rounded-full border-2 border-dashed bg-popover"
                  style={{ borderColor: colours.edge }}
                >
                  <span className="size-3.5 rounded-full" style={{ backgroundColor: colours.face }} />
                </span>
              )}
              <span className="text-muted-foreground">{`Nivel ${tier}`}</span>
              <span className="text-base font-bold">{toTierStepLabel(badge, tier)}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
