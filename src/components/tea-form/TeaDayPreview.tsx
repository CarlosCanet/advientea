import type { Tea } from "@/generated/prisma/client";
import type { StoryTeaWithImages } from "@/lib/dal";

import { DAY_SECTION_IDS } from "@/components/day/day-sections";
import DayLayout, { DayTitle, toDayTabs } from "@/components/day/DayLayout";
import DayStory, { hasStoryContent } from "@/components/day/DayStory";
import { DayTabsProvider } from "@/components/day/DayTabs";
import { DayTimerProvider } from "@/components/day/DayTimerContext";
import InformaTe from "@/components/day/InformaTe";
import SideCard from "@/components/day/SideCard";
import TeaBox from "@/components/day/TeaBox";
import PreviewBanner from "@/components/tea-form/PreviewBanner";
import { toDayDateLabel } from "@/lib/day-view";

// Never a bare day id (those are cuids), so folding a section here never touches a real day's memory.
const PREVIEW_KEY_PREFIX = "preview";

/** The game's line once the tea is played: its day is either today or already over. */
export function toPlayedGuessText(isToday: boolean): string {
  return isToday ? "Hoy los demás adivinan tu té y quién lo trae." : "Los demás ya adivinaron tu té y quién lo trae.";
}

interface TeaDayPreviewProps {
  /** What the banner says the preview is; in the second person unless someone else's tea is being edited. */
  bannerText?: string;
  /** Who brought it, for the label's signature; null when there is no name to show. */
  bringerName: null | string;
  day: null | { dayNumber: number; id: string; year: number };
  /** The line in the game's place. */
  guessText?: string;
  /** The large title while there is no day. */
  noDayTitle?: string;
  /** Above the day in place of the preview's banner, such as the notice of a played tea. */
  notice?: React.ReactNode;
  /** The tea as saved: the preview never shows what the form has not saved. */
  tea: Tea & { story: null | StoryTeaWithImages };
}

/**
 * The participant's day as the others will see it once all of it is out, made of the day page's own parts. The
 * three tea pages build it on the server and hand it to the form, which shows it in place of itself; once the tea can
 * no longer change, /my-tea and /invitado show it on its own.
 */
export default function TeaDayPreview({
  bannerText = "Así verán los demás tu día, con todo desvelado. Solo se ve lo guardado.",
  bringerName,
  day,
  guessText = "Aquí los demás adivinarán tu té y quién lo trae.",
  noDayTitle = "Tu té",
  notice,
  tea,
}: TeaDayPreviewProps) {
  const story = hasStoryContent(tea.story) ? tea.story : null;
  const memoryKey = `${PREVIEW_KEY_PREFIX}-${day?.id ?? "without-day"}`;
  return (
    <DayTimerProvider>
      <DayTabsProvider defaultTab="informate" tabs={toDayTabs(Boolean(story), "guess")}>
        <DayLayout
          label={
            <TeaBox
              bringer={bringerName ? { name: bringerName } : null}
              className="lg:flex-1"
              tea={{
                description: tea.description,
                name: tea.name,
                storeName: tea.storeName,
                teaType: tea.teaType,
                url: tea.url,
              }}
            />
          }
          notice={notice ?? <PreviewBanner text={bannerText} />}
          sections={{
            informate: (
              <InformaTe
                dayId={memoryKey}
                notes={{
                  addMilk: tea.addMilk,
                  canReinfuse: tea.canReinfuse,
                  hasTheine: tea.hasTheine,
                  infusionTime: tea.infusionTime,
                  moreIndications: tea.moreIndications,
                  reinfuseNumber: tea.reinfuseNumber,
                  temperature: tea.temperature,
                }}
                openingLabel=""
              />
            ),
            side: (
              <SideCard
                headingId={DAY_SECTION_IDS.guess}
                title={
                  <>
                    Adivina<span className="pr-[0.2em] italic">Té</span>
                  </>
                }
              >
                <p className="text-center text-base">{guessText}</p>
              </SideCard>
            ),
            sideTab: "guess",
            story: story && (
              <DayStory dayId={memoryKey} isPart1Released isPart2Released isPart3Released story={story} />
            ),
          }}
          titleStart={
            day ? (
              <DayTitle date={toDayDateLabel(day.year, day.dayNumber)} title={`Día ${day.dayNumber}`} />
            ) : (
              <DayTitle title={noDayTitle} />
            )
          }
        />
      </DayTabsProvider>
    </DayTimerProvider>
  );
}
