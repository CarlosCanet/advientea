"use client";

import { cn } from "cn";
import { ChevronLeft, ChevronRight, ClockPlus } from "lucide-react";
import { useState } from "react";

import { BADGE_ICONS } from "@/components/badges/badge-icons";
import BadgeCake, { BadgeCakeOutline, CAKE_COLOURS } from "@/components/badges/BadgeCake";
import BrandText from "@/components/BrandText";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { type BadgeTier } from "@/lib/badge-rules";
import {
  type BadgeProgress,
  type BadgeViewContext,
  type NextTier,
  toBadgeCakeProps,
  toBadgeTally,
  toClockLine,
  toNextTier,
  toTierDateText,
  toTierStepLabel,
} from "@/lib/badge-view";
import { useMediaQuery } from "@/lib/use-media-query";

interface BadgeDetailProps {
  badges: ReadonlyArray<BadgeProgress>;
  /** The edition is archived, or the names of its last day are out. */
  isFinished: boolean;
  isInsider: boolean;
  /** The names of the last day are out. */
  isNameReleased: boolean;
  /** The names reveal of the last day. */
  lastRevealAt: Date;
  /** Called with the neighbour's index from the arrows, or null when the detail closes (✕, Escape, outside press). */
  onOpenIndexChange: (index: null | number) => void;
  /** Index into `badges` of the badge shown, or null when closed. */
  openIndex: null | number;
  year: number;
}

const DESKTOP_QUERY = "(min-width: 640px)";

/** One badge in full, a dialog on desktop and a bottom sheet on phones; the arrows walk the shelf without closing. */
export default function BadgeDetail({
  badges,
  isFinished,
  isInsider,
  isNameReleased,
  lastRevealAt,
  onOpenIndexChange,
  openIndex,
  year,
}: BadgeDetailProps) {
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
        context={{ isFinished, isInsider, isNameReleased, lastRevealAt }}
        isDesktop={isDesktop}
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
  context,
  isDesktop,
  next,
  onNext,
  onPrevious,
  previous,
  year,
}: Readonly<{
  badge: BadgeProgress;
  context: BadgeViewContext;
  isDesktop: boolean;
  next: BadgeProgress | undefined;
  onNext: () => void;
  onPrevious: () => void;
  previous: BadgeProgress | undefined;
  year: number;
}>) {
  const Title = isDesktop ? DialogTitle : SheetTitle;
  const Description = isDesktop ? DialogDescription : SheetDescription;
  const { icon, offset } = BADGE_ICONS[badge.key];
  const tally = toBadgeTally(badge, context);
  const clockLine = toClockLine(badge, context);

  return (
    <>
      {/*
        Container queries in rem: with large text the container is narrower in rem, so the figure drops below the
        text first and then the cake goes above the name.
      */}
      <div className="@container">
        <div
          className={cn(
            "grid grid-cols-[minmax(0,1fr)] items-center gap-x-4 gap-y-3 @min-[16.5rem]:grid-cols-[auto_minmax(0,1fr)] @min-[16.5rem]:gap-y-1",
            tally && "@min-[19rem]:grid-cols-[auto_minmax(0,1fr)_auto] @min-[19rem]:gap-x-3",
          )}
        >
          <BadgeCake
            className="size-21 shrink-0 justify-self-start"
            icon={icon}
            iconOffset={offset}
            year={year}
            {...toBadgeCakeProps(badge)}
          />
          <div className="flex min-w-0 flex-col gap-1.5">
            {/* Beside the cake, the ✕'s width is kept clear unless the figure's column sits under it; below it, the
                cake is already taller than the ✕. */}
            <Title
              className={cn(
                "text-2xl leading-tight font-bold wrap-break-word text-foreground @min-[16.5rem]:mr-9",
                tally && "@min-[19rem]:mr-0",
              )}
            >
              <BrandText>{badge.name}</BrandText>
            </Title>
            <Description className="text-base text-balance text-foreground">
              <BrandText>{badge.description}</BrandText>
            </Description>
          </div>
          {tally && (
            // Beside the text it starts below the ✕'s 44 px touch area.
            <p
              className="col-start-1 flex flex-col items-end justify-self-end @min-[16.5rem]:col-start-2 @min-[19rem]:col-start-3 @min-[19rem]:min-w-9 @min-[19rem]:justify-end @min-[19rem]:self-stretch @min-[19rem]:pt-11"
              data-slot="badge-tally"
            >
              <span className="text-[1.75rem] leading-none font-bold tabular-nums">
                <span className="sr-only">{tally.lead}</span>
                {tally.value}
              </span>
              <span className="text-[0.8125rem] text-muted-foreground">
                <span className="sr-only"> </span>
                {tally.unit}
              </span>
            </p>
          )}
        </div>
      </div>
      <TierLevels badge={badge} context={context} year={year} />
      {clockLine !== null && (
        <p className="flex items-center gap-2 text-muted-foreground" data-slot="badge-clock-line">
          <ClockPlus aria-hidden="true" className="size-4 shrink-0" />
          <span>{clockLine}</span>
        </p>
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

/** One row per tier, with a rail between the cakes: solid up to the last tier reached, dashed after it. */
function TierLevels({
  badge,
  context,
  year,
}: Readonly<{ badge: BadgeProgress; context: BadgeViewContext; year: number }>) {
  const { icon, offset } = BADGE_ICONS[badge.key];
  const { pipCount } = toBadgeCakeProps(badge);
  const isSingleTier = badge.thresholds.length === 1;
  // Someone who does not play sees the tiers as a catalogue: none reached, no dates.
  const reachedTier = context.isInsider ? badge.tier : 0;
  const nextTier = toNextTier(badge, context);

  return (
    <ol className="flex flex-col gap-1" data-slot="badge-levels">
      {badge.thresholds.map((_, index) => {
        const tier = (index + 1) as BadgeTier;
        const isReached = tier <= reachedTier;
        const isNext = nextTier?.tier === tier;
        // As on the shelf, a single-tier badge is drawn as tier 3.
        const colourTier = isSingleTier ? 3 : tier;
        const label = toTierStepLabel(badge, tier);
        const reachedAt = isReached ? badge.tierReachedAt[index] : null;
        return (
          <li
            className={cn("relative flex items-start gap-3 rounded-2xl p-2", isNext && "bg-muted")}
            data-next={isNext || undefined}
            data-reached={isReached}
            data-slot="badge-level"
            data-tier={tier}
            key={tier}
          >
            {index < badge.thresholds.length - 1 && (
              // From under this cake (size-11 at p-2) to the top of the next one, across the list's gap.
              <span
                aria-hidden="true"
                className={cn(
                  "absolute top-13.5 -bottom-2.5 left-7.5 -translate-x-1/2",
                  tier + 1 <= reachedTier
                    ? "border-l-[3px] border-foreground"
                    : "border-l-2 border-dashed border-muted-foreground",
                )}
              />
            )}
            {isReached ? (
              <BadgeCake
                className="size-11"
                icon={icon}
                iconOffset={offset}
                pipCount={pipCount}
                state={colourTier}
                year={year}
              />
            ) : (
              <BadgeCakeOutline className="size-11" icon={icon} iconOffset={offset} tier={colourTier} />
            )}
            <div className="flex min-h-11 min-w-0 flex-1 flex-col justify-center gap-1">
              <p className="text-base">
                <span className="font-bold">{`Nivel ${tier}`}</span>
                {label !== "" && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="sr-only">: </span>
                    <BrandText>{label}</BrandText>
                  </>
                )}
                {!isReached && <span className="sr-only">, sin conseguir</span>}
              </p>
              {reachedAt && (
                <p className="text-muted-foreground tabular-nums">
                  <span className="sr-only">Conseguido el </span>
                  {toTierDateText(reachedAt)}
                </p>
              )}
              {isNext && nextTier && <NextTierBar nextTier={nextTier} />}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function NextTierBar({ nextTier }: Readonly<{ nextTier: NextTier }>) {
  const colours = CAKE_COLOURS[nextTier.tier];
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
      <span aria-hidden="true" className="h-2 min-w-24 flex-1 overflow-hidden rounded-full bg-foreground/15">
        <span
          className="block h-full rounded-full"
          // Tier 1's ivory face would vanish against the track, so it fills with its edge.
          style={{
            backgroundColor: nextTier.tier === 1 ? colours.edge : colours.face,
            width: `${Math.round(nextTier.fraction * 100)}%`,
          }}
        />
      </span>
      <span className="font-bold">{nextTier.missingText}</span>
    </div>
  );
}
