import { cn } from "cn";

import type { DayTab } from "@/components/day/day-sections";

import BrandText from "@/components/BrandText";
import { DayTabBar, DayTabPanel } from "@/components/day/DayTabs";
import PageContainer from "@/components/PageContainer";
import { Badge } from "@/components/ui/badge";

/** The card beside the day's sections: the game on the day page, the progress on the tea form. */
export type DaySideTab = Extract<DayTab, "guess" | "progress">;

/** The phone's tabs for a day's sections, in the order the layout shows them; `sideTab` is null without a side card. */
export function toDayTabs(hasStory: boolean, sideTab: DaySideTab | null): DayTab[] {
  const tabs: DayTab[] = hasStory ? ["informate", "story"] : ["informate"];
  return sideTab ? [...tabs, sideTab] : tabs;
}

interface DayTitleProps {
  className?: string;
  /** The day's date, beside the title. */
  date?: string;
  isToday?: boolean;
  title: string;
}

/** The left of the title band: the day in large display type, with its date beside it. */
export function DayTitle({ className, date, isToday = false, title }: DayTitleProps) {
  return (
    <div className={cn("flex shrink-0 flex-col items-center gap-2 text-center", className)}>
      <div className="flex items-center gap-3">
        <h1 className="font-display text-6xl leading-none whitespace-nowrap sm:text-7xl">
          <BrandText>{title}</BrandText>
        </h1>
        {isToday && <Badge className="h-7 bg-honey px-3 text-sm font-semibold text-honey-foreground">Hoy</Badge>}
      </div>
      {/* The date label is lowercase for use mid-sentence; as a line of its own it starts with a capital. */}
      {date && <p className="text-base leading-tight font-semibold first-letter:uppercase sm:text-lg">{date}</p>}
    </div>
  );
}

export interface DaySections {
  /**
   * A form's buttons, shown on phones at the end of every tab so that they are in reach from any of them. From `lg` the
   * layout leaves them out: the form places them itself (the tea form, in its progress card).
   */
  actions?: React.ReactNode;
  informate: React.ReactNode;
  /**
   * From `lg`, InformaTé sticks beside the story and scrolls on its own when taller than the screen; a form turns it
   * off, since its fields must never sit in a nested scroll.
   */
  isInformateSticky?: boolean;
  /** At `lg` only, the side card goes above the story in the right column, so that what it holds is near. */
  isSideFirstAtLg?: boolean;
  /** Optional: the day page shows no game before part 1 is out. */
  side?: React.ReactNode;
  sideTab: DaySideTab;
  /** Optional: without it the page has two columns at most. */
  story?: React.ReactNode;
}

function PanelActions({ actions }: Readonly<{ actions: React.ReactNode }>) {
  return actions ? (
    <div className="mt-5 rounded-2xl bg-card p-4 text-card-foreground shadow-sm ring-1 ring-foreground/10 lg:hidden">
      {actions}
    </div>
  ) : null;
}

interface DayLayoutProps {
  /** Shown instead of the sections when there are none, such as a day without its tea. */
  empty?: React.ReactNode;
  /** The band's title and label one above the other at every width, rather than side by side from `lg`. */
  isBandStacked?: boolean;
  /** The tin label, on the right of the title band. */
  label?: React.ReactNode;
  /** Above the title band, such as the preview's banner. */
  notice?: React.ReactNode;
  sections: DaySections | null;
  /** The left of the title band. */
  titleStart: React.ReactNode;
}

/**
 * The day page's layout, shared with the tea form so that the two cannot drift. It goes inside a `DayTabsProvider`
 * whose tabs come from `toDayTabs`.
 */
export default function DayLayout({
  empty,
  isBandStacked = false,
  label,
  notice,
  sections,
  titleStart,
}: DayLayoutProps) {
  const hasStory = Boolean(sections?.story);
  const hasSide = Boolean(sections?.side);
  const isSideFirstAtLg = hasStory && hasSide && Boolean(sections?.isSideFirstAtLg);
  const isInformateSticky = sections?.isInformateSticky ?? true;
  return (
    <PageContainer className={cn("lg:max-w-wide", hasStory && hasSide && "xl:max-w-shell")} width="reading">
      {notice}
      {/* Its own surface: the leaf background is too busy for the title and the date to sit on it. */}
      <header
        className={cn(
          "flex flex-col gap-5 rounded-2xl bg-brand p-5 text-brand-foreground shadow-sm sm:p-6",
          !isBandStacked && "lg:flex-row lg:items-center lg:gap-8",
        )}
      >
        {titleStart}
        {label}
      </header>

      {!sections ? (
        empty
      ) : (
        // Phones switch between the sections with tabs. From lg, InformaTé is a sticky column with the story and then the
        // side card beside it; from xl, with both, three columns: InformaTé, the story in the middle, the side card on
        // the right. InformaTé alone takes the whole width.
        <>
          <DayTabBar />
          <div
            className={cn(
              "mt-3 grid grid-cols-1 gap-5 lg:mt-6 lg:items-start lg:gap-6",
              (hasStory || hasSide) && "lg:grid-cols-[24rem_minmax(0,1fr)]",
              hasStory && hasSide && "xl:grid-cols-[22rem_minmax(0,1fr)_22rem]",
            )}
          >
            {/* Sticky only within the viewport: on a short laptop screen it scrolls on its own, and its controls are
              focusable, so keyboard focus brings them into view. */}
            <DayTabPanel
              className={cn(
                "min-w-0 lg:row-span-2 xl:row-span-1",
                isInformateSticky &&
                  "lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:overscroll-contain lg:rounded-3xl",
              )}
              tab="informate"
            >
              {sections.informate}
              <PanelActions actions={sections.actions} />
            </DayTabPanel>
            {hasSide && (
              <DayTabPanel
                className={cn(
                  "min-w-0 lg:col-start-2",
                  hasStory &&
                    (isSideFirstAtLg
                      ? "lg:row-start-1 xl:sticky xl:top-20 xl:col-start-3 xl:row-start-1"
                      : "lg:row-start-2 xl:sticky xl:top-20 xl:col-start-3 xl:row-start-1"),
                )}
                tab={sections.sideTab}
              >
                {sections.side}
                <PanelActions actions={sections.actions} />
              </DayTabPanel>
            )}
            {hasStory && (
              <DayTabPanel
                className={cn(
                  "min-w-0 lg:col-start-2",
                  isSideFirstAtLg ? "lg:row-start-2 xl:row-start-1" : "lg:row-start-1",
                )}
                tab="story"
              >
                {sections.story}
                <PanelActions actions={sections.actions} />
              </DayTabPanel>
            )}
          </div>
        </>
      )}
    </PageContainer>
  );
}
