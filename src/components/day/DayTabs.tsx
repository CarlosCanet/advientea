"use client";

import { cn } from "cn";
import { BadgeQuestionMark, BookOpen, Timer as TimerIcon } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState } from "react";

import type { DayTab } from "@/components/day/day-sections";

import { isTimerActive, useDayTimer } from "@/components/day/DayTimerContext";
import { toClockLabel } from "@/components/Timer";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useMediaQuery } from "@/lib/use-media-query";

interface DayTabsContextValue {
  activeTab: DayTab;
  setActiveTab: (tab: DayTab) => void;
  /** Empty when there are no tabs: fewer than two sections, or from `lg`, where every section has its column. */
  tabs: DayTab[];
}

const DayTabsContext = createContext<DayTabsContextValue>({ activeTab: "informate", setActiveTab: () => {}, tabs: [] });

/** Tailwind's `lg`: from here there are no tabs. Phones first, so the server renders the tabs. */
const DESKTOP_QUERY = "(min-width: 64rem)";

function toTabId(tab: DayTab): string {
  return `day-tab-${tab}`;
}

function toPanelId(tab: DayTab): string {
  return `day-panel-${tab}`;
}

/** Which section a phone shows; from `lg` every section shows in its column and the tabs are gone. */
export function DayTabsProvider({
  children,
  defaultTab,
  tabs,
}: Readonly<{ children: React.ReactNode; defaultTab: DayTab; tabs: DayTab[] }>) {
  const [activeTab, setActiveTab] = useState<DayTab>(defaultTab);
  const isDesktop = useMediaQuery(DESKTOP_QUERY, false);
  return (
    <DayTabsContext.Provider value={{ activeTab, setActiveTab, tabs: !isDesktop && tabs.length >= 2 ? tabs : [] }}>
      {children}
    </DayTabsContext.Provider>
  );
}

/** Whether a section is on screen as far as the tabs go: always without tabs, otherwise only while its tab is active. */
export function useIsTabShown(tab: DayTab): boolean {
  const { activeTab, tabs } = useContext(DayTabsContext);
  return !tabs.includes(tab) || activeTab === tab;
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
}: Readonly<{ children: React.ReactNode; className?: string; tab: DayTab }>) {
  const { activeTab, tabs } = useContext(DayTabsContext);
  if (!tabs.includes(tab)) {
    return <div className={className}>{children}</div>;
  }
  return (
    <div
      aria-labelledby={toTabId(tab)}
      className={cn(className, activeTab !== tab && "max-lg:hidden")}
      id={toPanelId(tab)}
      role="tabpanel"
    >
      {children}
    </div>
  );
}

const TAB =
  "h-11 min-w-0 rounded-full px-2 text-sm font-semibold text-foreground hover:bg-secondary data-active:bg-foreground data-active:text-popover data-active:hover:bg-foreground pointer-coarse:h-11";

const TAB_LABELS: Record<DayTab, string> = {
  guess: "Adivinar",
  informate: "Preparar",
  story: "Historia",
};

const TAB_ICONS: Record<DayTab, React.ComponentType<{ "aria-hidden": true }>> = {
  guess: BadgeQuestionMark,
  informate: TimerIcon,
  story: BookOpen,
};

/** The navbar's height in pixels, read from the sticky bar's own `top`, which is `--navbar-height`. */
function toNavbarHeight(stickyBar: HTMLElement | null): number {
  return stickyBar ? parseFloat(getComputedStyle(stickyBar).top) || 0 : 0;
}

/** The phone's tabs over the sections, stuck under the navbar while scrolling, with the brewing countdown while it runs. */
export function DayTabBar() {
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

  const changeTab = (value: DayTab) => {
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

  return (
    <>
      {/* The margin sits on the sentinel, so the bar counts as stuck exactly when it reaches the navbar. */}
      <div aria-hidden="true" className="mt-3 lg:hidden" ref={sentinelRef} />
      {/* Full bleed and opaque once stuck, so the sections never show around or through it. */}
      <div
        className={cn(
          "sticky top-(--navbar-height) z-30 -mx-4 px-4 py-2 transition-[background-color,box-shadow] motion-reduce:transition-none sm:-mx-5 sm:px-5 lg:hidden",
          isStuck && "bg-background shadow-sm",
        )}
        ref={stickyBarRef}
      >
        <Tabs onValueChange={(value) => changeTab(value as DayTab)} value={activeTab}>
          <TabsList
            aria-label="Secciones del día"
            className="grid w-full auto-cols-fr grid-flow-col gap-1.5 rounded-full bg-card p-1 shadow-sm"
          >
            {tabs.map((tab) => {
              const Icon = TAB_ICONS[tab];
              const isBrewing = tab === "informate" && isRunning;
              const isCounting = tab === "informate" && isTimerActive(timerState);
              return (
                <TabsTrigger
                  aria-controls={toPanelId(tab)}
                  className={cn(
                    TAB,
                    // Honey text would vanish on the card (1.1:1): a running timer fills the tab instead, and turns its text honey once active.
                    isBrewing &&
                      "bg-honey text-honey-foreground hover:bg-honey/85 data-active:bg-foreground data-active:text-honey",
                  )}
                  id={toTabId(tab)}
                  key={tab}
                  value={tab}
                >
                  <Icon aria-hidden={true} />
                  {isCounting && timerState ? (
                    <span className="tabular-nums">
                      <span className="sr-only">{TAB_LABELS[tab]}, quedan </span>
                      {toClockLabel(timerState.timeLeft)}
                    </span>
                  ) : (
                    <span className="truncate">{TAB_LABELS[tab]}</span>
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
