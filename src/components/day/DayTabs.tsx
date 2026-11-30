"use client";

import { cn } from "cn";
import {
  BadgeQuestionMark,
  BookOpen,
  CalendarDays,
  ListChecks,
  Timer as TimerIcon,
  TriangleAlert,
  Users,
} from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState } from "react";

import type { SectionTab } from "@/components/day/day-sections";

import { isTimerActive, useDayTimer } from "@/components/day/DayTimerContext";
import { toClockLabel } from "@/components/Timer";
import { Tabs, TabsIndicator, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useMediaQuery } from "@/lib/use-media-query";

interface DayTabsContextValue {
  activeTab: SectionTab;
  /** False until the reader changes tab: the panels fade in only then, never on the first load. */
  hasChangedTab: boolean;
  setActiveTab: (tab: SectionTab) => void;
  /** Empty when there are no tabs: fewer than two sections, or from `lg`, where every section has its column. */
  tabs: SectionTab[];
}

const DayTabsContext = createContext<DayTabsContextValue>({
  activeTab: "informate",
  hasChangedTab: false,
  setActiveTab: () => {},
  tabs: [],
});

/** Tailwind's `lg`: from here there are no tabs. Phones first, so the server renders the tabs. */
const DESKTOP_QUERY = "(min-width: 64rem)";

function toTabId(tab: SectionTab): string {
  return `day-tab-${tab}`;
}

function toPanelId(tab: SectionTab): string {
  return `day-panel-${tab}`;
}

/** The phone's tabs, for a section that must bring another one into view, such as a link to a field. */
export function useDayTabs(): DayTabsContextValue {
  return useContext(DayTabsContext);
}

/** Which section a phone shows; from `lg` every section shows in its column and the tabs are gone. */
export function DayTabsProvider({
  children,
  defaultTab,
  tabs,
}: Readonly<{ children: React.ReactNode; defaultTab: SectionTab; tabs: SectionTab[] }>) {
  const [activeTab, setActiveTab] = useState<SectionTab>(defaultTab);
  const [hasChangedTab, setHasChangedTab] = useState(false);
  const isDesktop = useMediaQuery(DESKTOP_QUERY, false);
  const changeTab = (tab: SectionTab) => {
    setHasChangedTab(true);
    setActiveTab(tab);
  };
  return (
    <DayTabsContext.Provider
      value={{
        activeTab,
        hasChangedTab,
        setActiveTab: changeTab,
        tabs: !isDesktop && tabs.length >= 2 ? tabs : [],
      }}
    >
      {children}
    </DayTabsContext.Provider>
  );
}

/**
 * A section as a tab panel below `lg`; without tabs a plain box, labelled by its own heading. Our own panel rather
 * than Base UI's: its `hidden` attribute would hide the section on desktop too, where preflight's `[hidden]` rule
 * beats any utility.
 */
export function DayTabPanel({
  children,
  className,
  tab,
}: Readonly<{ children: React.ReactNode; className?: string; tab: SectionTab }>) {
  const { activeTab, hasChangedTab, tabs } = useContext(DayTabsContext);
  if (!tabs.includes(tab)) {
    return (
      <div className={className} data-day-tab={tab}>
        {children}
      </div>
    );
  }
  const isActive = activeTab === tab;
  return (
    <div
      aria-labelledby={toTabId(tab)}
      className={cn(
        className,
        !isActive && "max-lg:hidden",
        // A hidden panel restarts the animation each time it is shown again.
        isActive &&
          hasChangedTab &&
          "animate-in duration-200 fade-in-0 slide-in-from-bottom-1 motion-reduce:animate-none",
      )}
      data-day-tab={tab}
      id={toPanelId(tab)}
      role="tabpanel"
    >
      {children}
    </div>
  );
}

// The active tab paints no fill of its own: the indicator slides under it.
const TAB =
  "h-11 min-w-0 rounded-full px-2 text-sm font-semibold text-foreground transition-colors duration-250 hover:bg-secondary data-active:bg-transparent data-active:text-popover data-active:hover:bg-transparent motion-reduce:transition-none pointer-coarse:h-11";

/** Each tab's name, as the bar shows it and as a message can name it. */
export const DAY_TAB_LABELS: Record<SectionTab, string> = {
  days: "Días",
  guess: "Adivinar",
  informate: "Preparar",
  notices: "Avisos",
  people: "Personas",
  progress: "Tu día",
  story: "Historia",
};

const TAB_ICONS: Record<SectionTab, React.ComponentType<{ "aria-hidden": true }>> = {
  days: CalendarDays,
  guess: BadgeQuestionMark,
  informate: TimerIcon,
  notices: TriangleAlert,
  people: Users,
  progress: ListChecks,
  story: BookOpen,
};

/** The navbar's height in pixels, read from the sticky bar's own `top`, which is `--navbar-height`. */
function toNavbarHeight(stickyBar: HTMLElement | null): number {
  return stickyBar ? parseFloat(getComputedStyle(stickyBar).top) || 0 : 0;
}

/** The phone's tabs over the sections, stuck under the navbar while scrolling, with the brewing countdown while it runs. */
export function DayTabBar({ label = "Secciones del día" }: Readonly<{ label?: string }>) {
  const { activeTab, setActiveTab, tabs } = useContext(DayTabsContext);
  const { timerState } = useDayTimer();
  const sentinelRef = useRef<HTMLDivElement>(null);
  const stickyBarRef = useRef<HTMLDivElement>(null);
  const [isStuck, setIsStuck] = useState(false);
  const hasTabs = tabs.length > 0;

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) {
      return;
    }
    const navbarHeight = toNavbarHeight(stickyBarRef.current);
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsStuck(!entry.isIntersecting && entry.boundingClientRect.top < navbarHeight);
      },
      { rootMargin: `-${navbarHeight}px 0px 0px 0px` },
    );
    observer.observe(sentinel);
    return () => {
      observer.disconnect();
    };
  }, [hasTabs]);

  if (tabs.length === 0) {
    return null;
  }

  const changeTab = (value: SectionTab) => {
    setActiveTab(value);
    // After the new panel renders: a shorter panel would otherwise clamp the scroll.
    requestAnimationFrame(() => {
      const sentinel = sentinelRef.current;
      if (!sentinel) {
        return;
      }
      const top = sentinel.getBoundingClientRect().top + window.scrollY - toNavbarHeight(stickyBarRef.current);
      if (window.scrollY > top) {
        const isReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ behavior: isReduced ? "auto" : "smooth", top });
      }
    });
  };

  const isRunning = timerState?.isRunning ?? false;
  const isBrewingTabActive = isRunning && activeTab === "informate";

  return (
    <>
      {/* The margin sits on the sentinel, so the bar counts as stuck exactly when it reaches the navbar. */}
      <div aria-hidden="true" className="mt-3 lg:hidden" ref={sentinelRef} />
      {/* Full bleed and opaque once stuck, so the sections never show around or through it. */}
      <div
        className={cn(
          "sticky top-(--navbar-height) z-30 -mx-4 px-4 py-2 transition-[background-color,box-shadow] motion-reduce:transition-none sm:-mx-6 sm:px-6 lg:hidden",
          isStuck && "bg-background shadow-sm",
        )}
        ref={stickyBarRef}
      >
        <Tabs onValueChange={(value) => changeTab(value as SectionTab)} value={activeTab}>
          <TabsList
            aria-label={label}
            className="grid w-full auto-cols-fr grid-flow-col gap-1.5 rounded-full bg-card p-1 shadow-sm"
          >
            {/* Honey under the running Preparar tab, dark under any other. */}
            <TabsIndicator className={isBrewingTabActive ? "bg-honey" : "bg-foreground"} renderBeforeHydration={true} />
            {tabs.map((tab) => {
              const Icon = TAB_ICONS[tab];
              const isBrewing = tab === "informate" && isRunning;
              const isCounting = tab === "informate" && isTimerActive(timerState);
              return (
                <TabsTrigger
                  aria-controls={toPanelId(tab)}
                  className={cn(
                    TAB,
                    // Honey text would vanish on the card (1.1:1): a running timer fills the tab instead; once active, the indicator turns honey.
                    isBrewing &&
                      "bg-honey text-honey-foreground hover:bg-honey/85 data-active:bg-transparent data-active:text-honey-foreground",
                  )}
                  id={toTabId(tab)}
                  key={tab}
                  value={tab}
                >
                  <Icon aria-hidden={true} />
                  {isCounting && timerState ? (
                    <span className="tabular-nums">
                      <span className="sr-only">{DAY_TAB_LABELS[tab]}, quedan </span>
                      {toClockLabel(timerState.timeLeft)}
                    </span>
                  ) : (
                    <span className="truncate">{DAY_TAB_LABELS[tab]}</span>
                  )}
                </TabsTrigger>
              );
            })}
          </TabsList>
        </Tabs>
      </div>
    </>
  );
}
