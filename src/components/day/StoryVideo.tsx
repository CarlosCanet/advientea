"use client";

import { useIsTabShown } from "@/components/day/DayTabs";
import YoutubeComponent from "@/components/YoutubeComponent";
import { useRememberedOpen } from "@/lib/use-remembered-open";

interface StoryVideoProps {
  dayId: string;
  /** Music may keep playing while the reader moves on; a video stops when it leaves the screen. */
  onlyMusic: boolean;
  section: string;
  youtubeURL: string;
}

/** The story's video, unmounted while it is folded or its tab is not shown, so a playing video falls silent. */
export default function StoryVideo({ dayId, onlyMusic, section, youtubeURL }: StoryVideoProps) {
  const [isOpen] = useRememberedOpen(dayId, section);
  const isTabShown = useIsTabShown("story");
  if (!onlyMusic && (!isOpen || !isTabShown)) {
    return null;
  }
  return <YoutubeComponent youtubeURL={youtubeURL} />;
}
