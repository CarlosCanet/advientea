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

// Not a day id (those are cuids), so folding a section here never touches a real day's memory.
const PREVIEW_WITHOUT_DAY_KEY = "preview-without-day";

interface TeaDayPreviewProps {
  /** Who brought it, for the label's signature; null when there is no name to show. */
  bringerName: null | string;
  day: null | { dayNumber: number; id: string; year: number };
  /** The tea as saved: the preview never shows what the form has not saved. */
  tea: Tea & { story: null | StoryTeaWithImages };
}

/**
 * The participant's day as the others will see it once all of it is out, made of the day page's own parts. The
 * three tea pages build it on the server and hand it to the form, which shows it in place of itself.
 */
export default function TeaDayPreview({ bringerName, day, tea }: TeaDayPreviewProps) {
  const story = hasStoryContent(tea.story) ? tea.story : null;
  const memoryKey = day?.id ?? PREVIEW_WITHOUT_DAY_KEY;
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
          notice={<PreviewBanner />}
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
                <p className="text-center text-base">Aquí los demás adivinarán tu té y quién lo trae.</p>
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
              <DayTitle title="Tu té" />
            )
          }
        />
      </DayTabsProvider>
    </DayTimerProvider>
  );
}
