import { notFound } from "next/navigation";

import DayLayout, { DayTitle, toDayTabs } from "@/components/day/DayLayout";
import DayStory, { hasStoryContent } from "@/components/day/DayStory";
import { DayTabsProvider } from "@/components/day/DayTabs";
import { DayTimerProvider } from "@/components/day/DayTimerContext";
import InformaTe from "@/components/day/InformaTe";
import TeaBox, { type BringerLine } from "@/components/day/TeaBox";
import RevealRefresh from "@/components/RevealRefresh";
import WaitForDayToCome from "@/components/states/WaitForDayToCome";
import TeaGuessCard from "@/components/TeaGuessCard";
import { Card } from "@/components/ui/card";
import { EditionStatus } from "@/generated/prisma/enums";
import { getAdvienteaDayState, HOURS, toHourText, toMsUntilNextReveal } from "@/lib/advientea-rules";
import { getNow, isClockFaked } from "@/lib/advientea-time";
import { getDayById, getEditionInfo, getIngredientNamesOfTea, getSession, getUsernameAssignedToTea } from "@/lib/dal";
import { getTodayDayNumber, toDayDateLabel, toNameRevealLabel } from "@/lib/day-view";
import { isEditionInsider, toViewer, toViewerRole } from "@/lib/services/edition-access-service";

interface TeaDayPageProps {
  params: Promise<{ dayId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function TeaDayPage({ params, searchParams }: TeaDayPageProps) {
  const now = getNow();
  const { dayId } = await params;
  const day = await getDayById(dayId);
  if (!day) {
    notFound();
  }
  const simulated = Boolean((await searchParams).simulated);
  const tea = day.participation?.tea ?? null;
  const session = await getSession();
  const viewer = toViewer(session);
  const isInsider = await isEditionInsider(viewer, day.year);
  const editionInfo = await getEditionInfo(day.year);
  const advienteaDayState = getAdvienteaDayState(
    day.dayNumber,
    editionInfo,
    toViewerRole(viewer, isInsider),
    simulated,
    now,
  );
  const revealRefresh = editionInfo.status === EditionStatus.ACTIVE && !isClockFaked() && (
    <RevealRefresh revealAt={now.getTime() + toMsUntilNextReveal(now)} />
  );
  if (!advienteaDayState.isReleased) {
    return (
      <>
        {revealRefresh}
        <WaitForDayToCome dayNumber={day.dayNumber} year={day.year} />
      </>
    );
  }
  const userName =
    isInsider && tea && advienteaDayState.isPersonNameReleased ? ((await getUsernameAssignedToTea(tea.id)) ?? "") : "";
  // Those who play the edition only, and only once the tea is out: before that the label has no signature line.
  let bringer: BringerLine | null = null;
  if (isInsider && advienteaDayState.isTeaReleased) {
    if (!advienteaDayState.isPersonNameReleased) {
      bringer = { revealLabel: toNameRevealLabel(day.year, editionInfo.lastDayNumber) };
    } else if (userName) {
      bringer = { name: userName };
    }
  }
  // Asked only once the tea is out: the ingredients are a guess target, so they never reach the HTML before.
  const ingredientNames = tea && advienteaDayState.isTeaReleased ? await getIngredientNamesOfTea(tea.id) : [];
  const isToday = getTodayDayNumber(editionInfo, now) === day.dayNumber;
  // Before 07:00 the card only says when the game opens; the guessing window itself is the service's.
  // Signed out it invites to sign in; a signed-in outsider does not play this edition, so gets no game at all.
  const isGameShown = !session || isInsider;
  const storyOfTea = tea?.story ?? null;
  const story = hasStoryContent(storyOfTea) ? storyOfTea : null;

  return (
    <>
      {revealRefresh}
      <DayTimerProvider>
        <DayTabsProvider
          defaultTab="informate"
          tabs={tea ? toDayTabs(Boolean(story), isGameShown ? "guess" : null) : []}
        >
          <DayLayout
            empty={
              <Card className="mt-6 w-full px-5 text-center text-base">
                <div>
                  <p>
                    Falta el <span className="italic">té</span> de este día.
                  </p>
                  <p>Ten paciencia y vuelve pronto.</p>
                </div>
              </Card>
            }
            label={
              tea && (
                <TeaBox
                  bringer={bringer}
                  className="lg:flex-1"
                  revealDayId={day.id}
                  tea={
                    advienteaDayState.isTeaReleased
                      ? {
                          description: tea.description,
                          ingredients: ingredientNames,
                          name: tea.name,
                          storeName: tea.storeName,
                          teaType: tea.teaType,
                          url: tea.url,
                        }
                      : null
                  }
                />
              )
            }
            sections={
              tea && {
                informate: (
                  <InformaTe
                    dayId={day.id}
                    notes={
                      advienteaDayState.isPart1Released
                        ? {
                            addMilk: tea.addMilk,
                            allergens: tea.allergens,
                            canReinfuse: tea.canReinfuse,
                            hasTheine: tea.hasTheine,
                            infusionTime: tea.infusionTime,
                            moreIndications: tea.moreIndications,
                            noAllergens: tea.noAllergens,
                            reinfuseNumber: tea.reinfuseNumber,
                            temperature: tea.temperature,
                          }
                        : null
                    }
                    openingLabel={`InformaTé se abre a las ${toHourText(HOURS.PART1)}`}
                  />
                ),
                side: isGameShown && <TeaGuessCard dayId={day.id} />,
                sideTab: "guess",
                story: story && (
                  <DayStory
                    dayId={day.id}
                    isPart1Released={advienteaDayState.isPart1Released}
                    isPart2Released={advienteaDayState.isPart2Released}
                    isPart3Released={advienteaDayState.isPart3Released}
                    revealDayId={day.id}
                    story={story}
                  />
                ),
              }
            }
            titleStart={
              <DayTitle
                date={toDayDateLabel(day.year, day.dayNumber)}
                isToday={isToday}
                title={`Día ${day.dayNumber}`}
              />
            }
          />
        </DayTabsProvider>
      </DayTimerProvider>
    </>
  );
}
