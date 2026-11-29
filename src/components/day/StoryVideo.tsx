import YoutubeComponent from "@/components/YoutubeComponent";

interface StoryVideoProps {
  onlyMusic: boolean;
  youtubeURL: string;
}

/**
 * The story's video or music, at full width either way. It stays mounted while the reader is on the day's page,
 * folded or on another tab, so whatever plays keeps playing.
 */
export default function StoryVideo({ onlyMusic, youtubeURL }: StoryVideoProps) {
  return (
    <YoutubeComponent
      title={onlyMusic ? "Música de YouTube de la historia" : "Vídeo de YouTube de la historia"}
      youtubeURL={youtubeURL}
    />
  );
}
