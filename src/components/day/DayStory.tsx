import type { StoryTeaWithImages } from "@/lib/dal";

import { DAY_SECTION_IDS } from "@/components/day/day-sections";
import RememberedCollapsible from "@/components/day/RememberedCollapsible";
import RevealOnce from "@/components/day/RevealOnce";
import StoryVideo from "@/components/day/StoryVideo";
import CarouselComponent from "@/components/tea/CarouselComponent";
import RevealLock from "@/components/tea/RevealLock";
import { HOURS, toHourLabel, toHourText } from "@/lib/advientea-rules";
import { getYouTubeId } from "@/lib/utils";

interface DayStoryProps {
  dayId: string;
  isPart1Released: boolean;
  isPart2Released: boolean;
  isPart3Released: boolean;
  /** The day whose reveals this browser remembers seeing; left out where nothing is revealed, as in the preview. */
  revealDayId?: string;
  story: StoryTeaWithImages;
}

/** Whether a story has anything to show at some hour of its day: a part, a photo or a video. */
export function hasStoryContent(story: null | StoryTeaWithImages | undefined): story is StoryTeaWithImages {
  return Boolean(
    story && (story.storyPart1 || story.storyPart2 || story.storyPart3 || story.images.length > 0 || story.youtubeURL),
  );
}

/** "La historia": the three parts as the day releases them, then the photos and the video, which belong to the whole story. */
export default function DayStory({
  dayId,
  isPart1Released,
  isPart2Released,
  isPart3Released,
  revealDayId,
  story,
}: DayStoryProps) {
  const videoId = story.youtubeURL ? getYouTubeId(story.youtubeURL) : null;
  const parts = [
    { hour: HOURS.PART1, isReleased: isPart1Released, number: 1, text: story.storyPart1 },
    { hour: HOURS.PART2, isReleased: isPart2Released, number: 2, text: story.storyPart2 },
    { hour: HOURS.PART3, isReleased: isPart3Released, number: 3, text: story.storyPart3 },
  ].filter((part) => part.text);
  const hasPhotos = isPart1Released && story.images.length > 0;
  const hasVideo = isPart1Released && Boolean(story.youtubeURL);

  return (
    <section
      aria-labelledby={DAY_SECTION_IDS.story}
      className="flex flex-col gap-4 rounded-3xl bg-card p-5 text-card-foreground shadow-sm sm:p-6"
    >
      <h2 className="text-2xl font-semibold tracking-tight" id={DAY_SECTION_IDS.story}>
        La historia
      </h2>
      {!isPart1Released && parts.length === 0 && (
        <RevealLock className="text-base" label={`La historia se abre a las ${toHourText(HOURS.PART1)}`} />
      )}
      {parts.length > 0 && (
        <ol className="flex flex-col divide-y divide-foreground/15">
          {parts.map((part) => (
            <li className="py-2 first:pt-0 last:pb-0" key={part.hour}>
              <PartReveal dayId={revealDayId} isReleased={part.isReleased} piece={`part${part.number}`}>
                {part.isReleased ? (
                  <RememberedCollapsible
                    dayId={dayId}
                    section={`part${part.number}`}
                    title={
                      <>
                        <span className="sr-only">Parte {part.number}, </span>
                        <time className="tabular-nums" dateTime={toHourLabel(part.hour)}>
                          {toHourText(part.hour)}
                        </time>
                      </>
                    }
                  >
                    <div className="text-base leading-relaxed whitespace-pre-wrap">{part.text}</div>
                  </RememberedCollapsible>
                ) : (
                  <div className="my-1 rounded-xl border-2 border-dashed border-foreground/70 px-4 py-3">
                    <RevealLock
                      className="text-base text-foreground"
                      label={`La parte ${part.number} se desvela a las ${toHourText(part.hour)}`}
                    />
                  </div>
                )}
              </PartReveal>
            </li>
          ))}
        </ol>
      )}
      {(hasPhotos || hasVideo) && (
        <div className="flex flex-col gap-2 border-t border-foreground/15 pt-2">
          {hasPhotos && (
            <RememberedCollapsible dayId={dayId} section="photos" title="Fotos">
              <CarouselComponent images={story.images} />
            </RememberedCollapsible>
          )}
          {hasVideo && (
            <RememberedCollapsible dayId={dayId} section="video" title={story.onlyMusic ? "Música" : "Vídeo"}>
              <StoryVideo
                onlyMusic={Boolean(story.onlyMusic)}
                youtubeURL={`https://www.youtube.com/embed/${videoId}?autoplay=0&loop=1&playlist=${videoId}&iv_load_policy=3`}
              />
            </RememberedCollapsible>
          )}
        </div>
      )}
    </section>
  );
}

function PartReveal({
  children,
  dayId,
  isReleased,
  piece,
}: Readonly<{ children: React.ReactNode; dayId: string | undefined; isReleased: boolean; piece: string }>) {
  if (!dayId) {
    return children;
  }
  return (
    <RevealOnce dayId={dayId} effect="unfold" isRevealed={isReleased} piece={piece}>
      {children}
    </RevealOnce>
  );
}
