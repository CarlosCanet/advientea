import { cn } from "cn";
import { notFound } from "next/navigation";

import type { DayTab } from "@/components/day/day-sections";

import DayStory, { hasStoryContent } from "@/components/day/DayStory";
import { DayTabBar, DayTabPanel, DayTabsProvider } from "@/components/day/DayTabs";
import { DayTimerProvider } from "@/components/day/DayTimerContext";
import InformaTe from "@/components/day/InformaTe";
import TeaBox, { type BringerLine } from "@/components/day/TeaBox";
import WaitForDayToCome from "@/components/states/WaitForDayToCome";
import TeaGuessCard from "@/components/TeaGuessCard";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { getAdvienteaDayState, HOURS, toHourLabel } from "@/lib/advientea-rules";
import { getNow } from "@/lib/advientea-time";
import { getDayById, getEditionInfo, getSession, getUsernameAssignedToTea } from "@/lib/dal";
import { getTodayDayNumber, toDayDateLabel, toNameRevealLabel } from "@/lib/day-view";

interface TeaDayPageProps {
  params: Promise<{ dayId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function TeaDayPage({ params, searchParams }: TeaDayPageProps) {
  const { dayId } = await params;
  const day = await getDayById(dayId);
  if (!day) {
    notFound();
  }
  const simulated = Boolean((await searchParams).simulated);
  const tea = day.participation?.tea ?? null;
  const session = await getSession();
  const editionInfo = await getEditionInfo(day.year);
  const advienteaDayState = getAdvienteaDayState(day.dayNumber, editionInfo, session?.user.role, simulated);
  if (!advienteaDayState.isReleased) {
    return <WaitForDayToCome dayNumber={day.dayNumber} year={day.year} />;
  }
  const userName =
    session && tea && advienteaDayState.isPersonNameReleased ? ((await getUsernameAssignedToTea(tea.id)) ?? "") : "";
  // Signed-in viewers only, and only once the tea is out: before that the label has no signature line.
  let bringer: BringerLine | null = null;
  if (session && advienteaDayState.isTeaReleased) {
    if (!advienteaDayState.isPersonNameReleased) {
      bringer = { revealLabel: toNameRevealLabel(day.year, editionInfo.lastDayNumber) };
    } else if (userName) {
      bringer = { name: userName };
    }
  }
  const isToday = getTodayDayNumber(editionInfo, getNow()) === day.dayNumber;
  const storyOfTea = tea?.story ?? null;
  const story = hasStoryContent(storyOfTea) ? storyOfTea : null;
  const tabs: DayTab[] = tea ? (story ? ["informate", "story", "guess"] : ["informate", "guess"]) : [];

  return (
    <DayTimerProvider>
      <DayTabsProvider defaultTab="informate" tabs={tabs}>
        <div
          className={cn(
            "mx-auto w-full max-w-xl px-4 pt-5 pb-8 sm:px-5 lg:max-w-5xl lg:pb-10",
            story && "xl:max-w-7xl",
          )}
        >
          {/* Its own surface: the leaf background is too busy for the title and the date to sit on it. */}
          <header className="flex flex-col gap-5 rounded-2xl bg-brand p-5 text-brand-foreground shadow-sm sm:p-6 lg:flex-row lg:items-center lg:gap-8">
            <div className="flex shrink-0 items-center gap-4">
              <h1 className="font-display text-6xl leading-none whitespace-nowrap sm:text-7xl">Día {day.dayNumber}</h1>
              <div className="flex flex-col items-start gap-1">
                {isToday && (
                  <Badge className="h-7 bg-honey px-3 text-sm font-semibold text-honey-foreground">Hoy</Badge>
                )}
                <p className="text-base leading-tight font-semibold sm:text-lg">
                  {toDayDateLabel(day.year, day.dayNumber)}
                </p>
              </div>
            </div>
            {tea && (
              <TeaBox
                bringer={bringer}
                className="lg:flex-1"
                tea={
                  advienteaDayState.isTeaReleased ? { name: tea.name, storeName: tea.storeName, url: tea.url } : null
                }
              />
            )}
          </header>

          {!tea ? (
            <Card className="mt-6 w-full px-5 text-center text-base">
              <div>
                <p>Falta el té de este día.</p>
                <p>Ten paciencia y vuelve pronto.</p>
              </div>
            </Card>
          ) : (
            // Phones switch between the sections with tabs. From lg, InformaTé is a sticky column with the story and then the
            // game beside it; from xl, with a story, three columns: InformaTé, the story in the middle, the game on the right.
            <>
              <DayTabBar />
              <div
                className={cn(
                  "mt-3 grid grid-cols-1 gap-5 lg:mt-6 lg:grid-cols-[24rem_minmax(0,1fr)] lg:items-start lg:gap-6",
                  story && "xl:grid-cols-[22rem_minmax(0,1fr)_22rem]",
                )}
              >
                {/* Sticky only within the viewport: on a short laptop screen it scrolls on its own, and its controls are
                  focusable, so keyboard focus brings them into view. */}
                <DayTabPanel
                  className="min-w-0 lg:sticky lg:top-20 lg:row-span-2 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:overscroll-contain lg:rounded-3xl xl:row-span-1"
                  tab="informate"
                >
                  <InformaTe
                    dayId={day.id}
                    notes={
                      advienteaDayState.isPart1Released
                        ? {
                            addMilk: tea.addMilk,
                            canReinfuse: tea.canReinfuse,
                            hasTheine: tea.hasTheine,
                            infusionTime: tea.infusionTime,
                            moreIndications: tea.moreIndications,
                            reinfuseNumber: tea.reinfuseNumber,
                            temperature: tea.temperature,
                          }
                        : null
                    }
                    openingLabel={`InformaTé se abre a las ${toHourLabel(HOURS.PART1)}`}
                  />
                </DayTabPanel>
                <DayTabPanel
                  className={cn(
                    "min-w-0 lg:col-start-2",
                    story && "lg:row-start-2 xl:sticky xl:top-20 xl:col-start-3 xl:row-start-1",
                  )}
                  tab="guess"
                >
                  <TeaGuessCard dayId={day.id} />
                </DayTabPanel>
                {story && (
                  <DayTabPanel className="min-w-0 lg:col-start-2 lg:row-start-1" tab="story">
                    <DayStory
                      dayId={day.id}
                      isPart1Released={advienteaDayState.isPart1Released}
                      isPart2Released={advienteaDayState.isPart2Released}
                      isPart3Released={advienteaDayState.isPart3Released}
                      story={story}
                    />
                  </DayTabPanel>
                )}
              </div>
            </>
          )}
        </div>
      </DayTabsProvider>
    </DayTimerProvider>
  );
}
