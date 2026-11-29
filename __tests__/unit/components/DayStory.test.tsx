import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { StoryTeaWithImages } from "@/lib/dal";

import DayStory, { hasStoryContent } from "@/components/day/DayStory";

vi.mock("@/components/tea/CarouselComponent", () => ({
  default: ({ images }: { images: Array<{ publicId: string }> }) => (
    <div data-testid="carousel-mock">{images.map((image) => image.publicId).join(",")}</div>
  ),
}));
vi.mock("@/components/YoutubeComponent", () => ({
  default: ({ youtubeURL }: { youtubeURL: string }) => <div data-testid="youtube-mock">{youtubeURL}</div>,
}));

const PART_TEXTS = {
  1: "MARKER-PART-ONE-alpha",
  2: "MARKER-PART-TWO-bravo",
  3: "MARKER-PART-THREE-charlie",
} as const;
const PART_HOURS = { 1: "07:00", 2: "13:00", 3: "18:00" } as const;
const IMAGE_PUBLIC_ID = "advientea-local/2026/teaDay/MARKER-IMAGE-delta";
const SECOND_IMAGE_PUBLIC_ID = "advientea-local/2026/teaDay/MARKER-IMAGE-echo";
const YOUTUBE_VIDEO_ID = "MARKERvideo";
const YOUTUBE_URL = `https://www.youtube.com/watch?v=${YOUTUBE_VIDEO_ID}`;
const DAY_ID = "day-1";

type PartNumber = 1 | 2 | 3;
const PART_NUMBERS: PartNumber[] = [1, 2, 3];

interface Flags {
  isPart1Released: boolean;
  isPart2Released: boolean;
  isPart3Released: boolean;
}

const ALL_RELEASED: Flags = { isPart1Released: true, isPart2Released: true, isPart3Released: true };
const NONE_RELEASED: Flags = { isPart1Released: false, isPart2Released: false, isPart3Released: false };

const NOW = new Date("2026-12-03T10:00:00Z");

function buildImage(id: string, publicId: string, order: number): StoryTeaWithImages["images"][number] {
  return { createdAt: NOW, id, order, publicId, storyTeaId: "story-1", updatedAt: NOW };
}

function buildStory(overrides: Partial<StoryTeaWithImages> = {}): StoryTeaWithImages {
  return {
    createdAt: NOW,
    id: "story-1",
    images: [buildImage("image-1", IMAGE_PUBLIC_ID, 0)],
    onlyMusic: null,
    storyPart1: PART_TEXTS[1],
    storyPart2: PART_TEXTS[2],
    storyPart3: PART_TEXTS[3],
    teaId: "tea-1",
    updatedAt: NOW,
    youtubeURL: YOUTUBE_URL,
    ...overrides,
  };
}

function buildEmptyStory(overrides: Partial<StoryTeaWithImages> = {}): StoryTeaWithImages {
  return buildStory({
    images: [],
    onlyMusic: null,
    storyPart1: null,
    storyPart2: null,
    storyPart3: null,
    youtubeURL: null,
    ...overrides,
  });
}

function renderStory(flags: Flags, story: StoryTeaWithImages = buildStory()) {
  const { container } = render(<DayStory dayId={DAY_ID} {...flags} story={story} />);
  return {
    container,
    html: container.innerHTML,
    text: (container.textContent ?? "").replace(/\s+/g, " "),
  };
}

function isReleased(flags: Flags, part: PartNumber): boolean {
  if (part === 1) {
    return flags.isPart1Released;
  }
  if (part === 2) {
    return flags.isPart2Released;
  }
  return flags.isPart3Released;
}

function lockedLabel(part: PartNumber): string {
  return `La parte ${part} se desvela a las ${PART_HOURS[part]} h`;
}

const ALL_COMBINATIONS: Flags[] = [false, true].flatMap((isPart1Released) =>
  [false, true].flatMap((isPart2Released) =>
    [false, true].map((isPart3Released) => ({ isPart1Released, isPart2Released, isPart3Released })),
  ),
);

// Folds are remembered in localStorage; every test must start from the default (all open).
beforeEach(() => {
  window.localStorage.clear();
});
afterEach(() => {
  window.localStorage.clear();
});

describe("DayStory", () => {
  describe("heading", () => {
    it.each([
      { flags: NONE_RELEASED, label: "nothing released" },
      { flags: ALL_RELEASED, label: "everything released" },
    ])("renders «La historia» as an h2 ($label)", ({ flags }) => {
      renderStory(flags);

      expect(screen.getByRole("heading", { level: 2, name: "La historia" })).toBeInTheDocument();
    });

    it("renders «La historia» as an h2 when the story has no content", () => {
      renderStory(NONE_RELEASED, buildEmptyStory());

      expect(screen.getByRole("heading", { level: 2, name: "La historia" })).toBeInTheDocument();
    });
  });

  describe.each(ALL_COMBINATIONS)(
    "with all three parts written and part1=$isPart1Released, part2=$isPart2Released, part3=$isPart3Released",
    (flags) => {
      it("renders the text of every released part under its hour", () => {
        const { text } = renderStory(flags);

        for (const part of PART_NUMBERS) {
          if (isReleased(flags, part)) {
            expect(text).toContain(PART_TEXTS[part]);
            expect(text).toContain(`${PART_HOURS[part]} h`);
            expect(text.indexOf(`${PART_HOURS[part]} h`)).toBeLessThan(text.indexOf(PART_TEXTS[part]));
          }
        }
      });

      it("leaves the text of every unreleased part out of the whole markup", () => {
        const { html } = renderStory(flags);

        for (const part of PART_NUMBERS) {
          if (!isReleased(flags, part)) {
            expect(html).not.toContain(PART_TEXTS[part]);
          }
        }
      });

      it("shows the reveal line for each unreleased part, and none for released ones", () => {
        const { text } = renderStory(flags);

        for (const part of PART_NUMBERS) {
          if (isReleased(flags, part)) {
            expect(text).not.toContain(`La parte ${part} se desvela`);
          } else {
            expect(text).toContain(lockedLabel(part));
          }
        }
      });

      it("does not show the «story opens» line, since parts have text", () => {
        const { text } = renderStory(flags);

        expect(text).not.toContain("La historia se abre a las 07:00 h");
      });
    },
  );

  describe.each(PART_NUMBERS)("when part %i has no text", (part) => {
    describe.each([
      { label: "empty string", value: "" },
      { label: "null", value: null },
    ])("($label)", ({ value }) => {
      it.each([
        { flags: NONE_RELEASED, state: "unreleased" },
        { flags: ALL_RELEASED, state: "released" },
      ])("renders no text, no reveal line and no hour for it while $state", ({ flags }) => {
        const story = buildStory({ [`storyPart${part}`]: value });
        const { html, text } = renderStory(flags, story);

        expect(html).not.toContain(PART_TEXTS[part]);
        expect(text).not.toContain(`La parte ${part} se desvela`);
        expect(text).not.toContain(PART_HOURS[part]);
      });

      it("still renders the other released parts", () => {
        const story = buildStory({ [`storyPart${part}`]: value });
        const { text } = renderStory(ALL_RELEASED, story);

        for (const other of PART_NUMBERS) {
          if (other !== part) {
            expect(text).toContain(PART_TEXTS[other]);
          }
        }
      });
    });
  });

  describe("before part 1 when no part has text", () => {
    it.each([
      { label: "null parts", parts: { storyPart1: null, storyPart2: null, storyPart3: null } },
      { label: "empty parts", parts: { storyPart1: "", storyPart2: "", storyPart3: "" } },
    ])("shows «La historia se abre a las 07:00 h» ($label)", ({ parts }) => {
      const { text } = renderStory(NONE_RELEASED, buildStory(parts));

      expect(text).toContain("La historia se abre a las 07:00 h");
      for (const part of PART_NUMBERS) {
        expect(text).not.toContain(`La parte ${part} se desvela`);
      }
    });
  });

  describe("photos", () => {
    it("renders the «Fotos» section and the carousel with every image once part 1 is released", () => {
      const story = buildStory({
        images: [buildImage("image-1", IMAGE_PUBLIC_ID, 0), buildImage("image-2", SECOND_IMAGE_PUBLIC_ID, 1)],
      });
      const { container, text } = renderStory(
        { isPart1Released: true, isPart2Released: false, isPart3Released: false },
        story,
      );

      expect(text).toContain("Fotos");
      const carousel = container.querySelector('[data-testid="carousel-mock"]');
      expect(carousel).not.toBeNull();
      expect(carousel?.textContent).toContain(IMAGE_PUBLIC_ID);
      expect(carousel?.textContent).toContain(SECOND_IMAGE_PUBLIC_ID);
    });

    it("renders no «Fotos» section and no carousel when the story has no images", () => {
      const { container, text } = renderStory(ALL_RELEASED, buildStory({ images: [] }));

      expect(text).not.toContain("Fotos");
      expect(container.querySelector('[data-testid="carousel-mock"]')).toBeNull();
    });

    it.each([NONE_RELEASED, { isPart1Released: false, isPart2Released: true, isPart3Released: true }])(
      "renders no photos and no image public id before part 1 (part2=$isPart2Released, part3=$isPart3Released)",
      (flags) => {
        const { container, html, text } = renderStory(flags);

        expect(text).not.toContain("Fotos");
        expect(container.querySelector('[data-testid="carousel-mock"]')).toBeNull();
        expect(container.querySelector("img")).toBeNull();
        expect(html).not.toContain(IMAGE_PUBLIC_ID);
        expect(html).not.toContain("MARKER-IMAGE-delta");
      },
    );
  });

  describe("video", () => {
    it.each([
      { onlyMusic: null, title: "Vídeo", wrongTitle: "Música" },
      { onlyMusic: false, title: "Vídeo", wrongTitle: "Música" },
      { onlyMusic: true, title: "Música", wrongTitle: "Vídeo" },
    ])(
      "renders a «$title» section with the YouTube component once part 1 is released (onlyMusic=$onlyMusic)",
      ({ onlyMusic, title, wrongTitle }) => {
        const { container, text } = renderStory(
          { isPart1Released: true, isPart2Released: false, isPart3Released: false },
          buildStory({ onlyMusic }),
        );

        expect(text).toContain(title);
        expect(text).not.toContain(wrongTitle);
        const youtube = container.querySelector('[data-testid="youtube-mock"]');
        expect(youtube).not.toBeNull();
        expect(youtube?.textContent).toContain(YOUTUBE_VIDEO_ID);
      },
    );

    it.each([null, ""])("renders no video section when youtubeURL is %j", (youtubeURL) => {
      const { container, text } = renderStory(ALL_RELEASED, buildStory({ youtubeURL }));

      expect(text).not.toContain("Vídeo");
      expect(text).not.toContain("Música");
      expect(container.querySelector('[data-testid="youtube-mock"]')).toBeNull();
    });

    it.each([
      { flags: NONE_RELEASED, onlyMusic: null },
      { flags: NONE_RELEASED, onlyMusic: true },
      { flags: { isPart1Released: false, isPart2Released: true, isPart3Released: true }, onlyMusic: null },
    ])(
      "renders no video and leaves its URL out of the markup before part 1 (onlyMusic=$onlyMusic)",
      ({ flags, onlyMusic }) => {
        const { container, html, text } = renderStory(flags, buildStory({ onlyMusic }));

        expect(text).not.toContain("Vídeo");
        expect(text).not.toContain("Música");
        expect(container.querySelector('[data-testid="youtube-mock"]')).toBeNull();
        expect(container.querySelector("iframe")).toBeNull();
        expect(html).not.toContain(YOUTUBE_URL);
        expect(html).not.toContain(YOUTUBE_VIDEO_ID);
      },
    );
  });
});

describe("hasStoryContent", () => {
  it("is false for null", () => {
    expect(hasStoryContent(null)).toBe(false);
  });

  it("is false for undefined", () => {
    expect(hasStoryContent(undefined)).toBe(false);
  });

  it("is false for a story with no part text, no images and no video", () => {
    expect(hasStoryContent(buildEmptyStory())).toBe(false);
  });

  it("is false for a story whose parts are empty strings, with no images and no video", () => {
    expect(hasStoryContent(buildEmptyStory({ storyPart1: "", storyPart2: "", storyPart3: "" }))).toBe(false);
  });

  it.each(PART_NUMBERS)("is true when only part %i has text", (part) => {
    expect(hasStoryContent(buildEmptyStory({ [`storyPart${part}`]: PART_TEXTS[part] }))).toBe(true);
  });

  it("is true when the story only has an image", () => {
    expect(hasStoryContent(buildEmptyStory({ images: [buildImage("image-1", IMAGE_PUBLIC_ID, 0)] }))).toBe(true);
  });

  it("is true when the story only has a video URL", () => {
    expect(hasStoryContent(buildEmptyStory({ youtubeURL: YOUTUBE_URL }))).toBe(true);
  });

  it("is true for a story with everything", () => {
    expect(hasStoryContent(buildStory())).toBe(true);
  });
});
