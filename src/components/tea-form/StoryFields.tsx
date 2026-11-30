"use client";

import { Check, Pencil } from "lucide-react";

import type { TeaFieldHelpers } from "@/components/tea-form/tea-form-fields";
import type { TeaProgressStatus } from "@/lib/tea-progress";

import { DAY_SECTION_IDS } from "@/components/day/day-sections";
import ChoiceGroup from "@/components/tea-form/ChoiceGroup";
import HourPill from "@/components/tea-form/HourPill";
import TeaListImageForm, { TeaListImageFormHandle } from "@/components/tea/TeaListImageForm";
import { Badge } from "@/components/ui/badge";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { HOURS, toHourLabel, toHourText } from "@/lib/advientea-rules";
import { ImageStoryForm } from "@/lib/types";

const STORY_PARTS = [
  { hour: HOURS.PART1, name: "storyPart1", number: 1 },
  { hour: HOURS.PART2, name: "storyPart2", number: 2 },
  { hour: HOURS.PART3, name: "storyPart3", number: 3 },
] as const;

type StoryPartName = (typeof STORY_PARTS)[number]["name"];

interface StoryFieldsProps {
  fields: TeaFieldHelpers;
  imageError: string;
  imageListRef: React.Ref<TeaListImageFormHandle>;
  images: Array<ImageStoryForm>;
  onlyMusic: boolean;
  onOnlyMusicChange: (onlyMusic: boolean) => void;
  /** Each part's status from the tea's progress, for its badge. */
  partStatuses: Record<StoryPartName, TeaProgressStatus>;
  setImages: React.Dispatch<React.SetStateAction<Array<ImageStoryForm>>>;
  values: Record<"youtubeURL" | StoryPartName, string>;
}

/** Whether a part holds what was saved, or a change still to save; an empty part says nothing. */
function PartBadge({ status }: Readonly<{ status: TeaProgressStatus }>) {
  if (status === "saved") {
    return (
      <Badge variant="outline">
        <Check aria-hidden="true" data-icon="inline-start" />
        Guardada
      </Badge>
    );
  }
  if (status === "unsaved") {
    return (
      <Badge className="bg-honey text-honey-foreground">
        <Pencil aria-hidden="true" data-icon="inline-start" />
        Sin guardar
      </Badge>
    );
  }
  return null;
}

/** "La historia" being written: the day page's story card, with a field for each part, the photos and the video. */
export default function StoryFields({
  fields,
  imageError,
  imageListRef,
  images,
  onlyMusic,
  onOnlyMusicChange,
  partStatuses,
  setImages,
  values,
}: StoryFieldsProps) {
  const { errorIdOf, errorOf, fieldId, invalidProps } = fields;
  const youtubeHourId = `${fieldId("youtubeURL")}-hour`;
  return (
    <section
      aria-labelledby={DAY_SECTION_IDS.story}
      className="flex flex-col gap-4 rounded-3xl bg-card p-5 text-card-foreground shadow-sm sm:p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-2xl font-semibold tracking-tight" id={DAY_SECTION_IDS.story}>
          La historia
        </h2>
        <p className="text-sm text-muted-foreground">
          No hace falta rellenarlo todo: solo lo que te apetezca o hayas podido preparar.
        </p>
      </div>

      <ol className="flex flex-col divide-y divide-foreground/15">
        {STORY_PARTS.map((part) => (
          <li className="flex flex-col gap-2 py-3 first:pt-0" key={part.name}>
            <div className="flex min-h-11 items-center justify-between gap-3">
              <h3 className="text-base font-semibold">
                <label htmlFor={fieldId(part.name)}>
                  <span className="sr-only">Parte {part.number}, </span>
                  <time className="tabular-nums" dateTime={toHourLabel(part.hour)}>
                    {toHourText(part.hour)}
                  </time>
                </label>
              </h3>
              <PartBadge status={partStatuses[part.name]} />
            </div>
            <Textarea
              {...invalidProps(part.name)}
              className="min-h-24 bg-popover"
              defaultValue={values[part.name]}
              id={fieldId(part.name)}
              name={part.name}
            />
            <FieldError id={errorIdOf(part.name)}>{errorOf(part.name)}</FieldError>
          </li>
        ))}
      </ol>

      <div className="border-t border-foreground/15 pt-4">
        <TeaListImageForm
          error={imageError}
          hourLabel={toHourText(HOURS.PART1)}
          images={images}
          inputId={fieldId("images")}
          ref={imageListRef}
          setImages={setImages}
        />
      </div>

      <div className="flex flex-col gap-3 border-t border-foreground/15 pt-4">
        <h3 className="text-base font-semibold">Vídeo o música</h3>
        <HourPill id={youtubeHourId}>Se ve a partir de las {toHourText(HOURS.PART1)}</HourPill>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium" htmlFor={fieldId("youtubeURL")}>
            Enlace de YouTube <span className="font-normal text-muted-foreground">(opcional)</span>
          </label>
          <Input
            {...invalidProps("youtubeURL", youtubeHourId)}
            className="bg-popover"
            defaultValue={values.youtubeURL}
            id={fieldId("youtubeURL")}
            inputMode="url"
            name="youtubeURL"
            placeholder="https://youtu.be/"
            type="text"
          />
          <FieldError id={errorIdOf("youtubeURL")}>{errorOf("youtubeURL")}</FieldError>
        </div>
        <div className="flex flex-col gap-1.5">
          <ChoiceGroup
            errorId={errorOf("onlyMusic") ? errorIdOf("onlyMusic") : undefined}
            legend="Mostrarlo como"
            name="onlyMusic"
            onValueChange={onOnlyMusicChange}
            options={[
              { label: "Vídeo", value: false },
              { label: "Música", value: true },
            ]}
            tone="light"
            value={onlyMusic}
          />
          <FieldError id={errorIdOf("onlyMusic")}>{errorOf("onlyMusic")}</FieldError>
        </div>
      </div>
    </section>
  );
}
