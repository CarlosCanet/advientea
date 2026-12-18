"use client";

import Form from "next/form";
import { useActionState, useId, useState } from "react";

import HourPill from "@/components/tea-form/HourPill";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { showActionToast } from "@/lib/action-toast";
import { HOURS, LateStoryPart, toHourLabel, toHourText } from "@/lib/advientea-rules";
import { ActionResponse } from "@/lib/types";

const STORY_PARTS = {
  2: { hour: HOURS.PART2, name: "storyPart2" },
  3: { hour: HOURS.PART3, name: "storyPart3" },
} as const satisfies Record<LateStoryPart, { hour: number; name: string }>;

type StoryPartName = (typeof STORY_PARTS)[LateStoryPart]["name"];

interface StoryPartsFormProps {
  action: (prevState: ActionResponse | null, formData: FormData) => Promise<ActionResponse>;
  /** The parts not published yet; a published one is left out of the form, so it is never sent. */
  openParts: Array<LateStoryPart>;
  /** The parts as saved at the latest render, to prefill the fields and tell which ones changed. */
  values: Record<StoryPartName, string>;
}

/** The late parts of the story, which the holder of a played day may still write until each is published. */
export default function StoryPartsForm({ action, openParts, values }: StoryPartsFormProps) {
  // Controlled, so a refused save keeps what was typed after React resets the form.
  const [texts, setTexts] = useState(values);
  const [, formAction, isPending] = useActionState(async (prevState: ActionResponse | null, formData: FormData) => {
    const result = await action(prevState, formData);
    showActionToast(result);
    return result;
  }, null);
  const headingId = useId();
  const fieldIdPrefix = useId();
  const isChanged = (name: StoryPartName) => texts[name] !== values[name];

  return (
    <section
      aria-labelledby={headingId}
      className="mb-5 flex flex-col gap-4 rounded-2xl bg-card p-5 text-card-foreground shadow-sm sm:p-6"
    >
      <h2 className="text-xl font-semibold" id={headingId}>
        El resto del relato
      </h2>
      <Form action={formAction} className="flex flex-col gap-4">
        {openParts.map((part) => {
          const { hour, name } = STORY_PARTS[part];
          const fieldId = `${fieldIdPrefix}-${name}`;
          const hourId = `${fieldId}-hour`;
          return (
            <div className="flex flex-col gap-2" key={part}>
              <label className="text-base font-semibold" htmlFor={fieldId}>
                Parte {part}
              </label>
              <HourPill id={hourId}>
                Se publica a las <time dateTime={toHourLabel(hour)}>{toHourText(hour)}</time>
              </HourPill>
              <Textarea
                aria-describedby={hourId}
                className="min-h-24 bg-popover"
                id={fieldId}
                // An unchanged part is not sent: it may have been published since the page loaded, and resending it
                // would refuse the part that did change.
                name={isChanged(name) ? name : undefined}
                onChange={(event) => setTexts((current) => ({ ...current, [name]: event.target.value }))}
                value={texts[name]}
              />
            </div>
          );
        })}
        <Button
          className="self-start"
          disabled={isPending || !openParts.some((part) => isChanged(STORY_PARTS[part].name))}
          size="lg"
          type="submit"
        >
          Guardar relato
        </Button>
      </Form>
    </section>
  );
}
