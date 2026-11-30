"use client";

import { cn } from "cn";
import { ChevronDown, Milk, MilkOff, Pause, Play, Repeat, Zap, ZapOff } from "lucide-react";
import { useId } from "react";

import ClampedText from "@/components/day/ClampedText";
import { DAY_SECTION_IDS, INFORMATE_SECTION } from "@/components/day/day-sections";
import { useDayTimer } from "@/components/day/DayTimerContext";
import RevealLock from "@/components/tea/RevealLock";
import Timer, { toClockLabel } from "@/components/Timer";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Allergen } from "@/generated/prisma/enums";
import { useRememberedOpen } from "@/lib/use-remembered-open";
import { ALLERGEN_LABELS } from "@/lib/utils";

/** Only what brewing needs: the tea's name and shop must not reach the browser before their hour. */
export interface BrewingNotes {
  addMilk: boolean;
  /** Shown with the brewing facts, from 07:00, for whoever has to avoid one. */
  allergens: Allergen[];
  canReinfuse: boolean;
  hasTheine: boolean;
  infusionTime: number;
  moreIndications: null | string;
  /** True for «Sin alérgenos»; null when the allergens were never declared, and then the block is not shown. */
  noAllergens: boolean | null;
  reinfuseNumber: null | number;
  temperature: number;
}

interface InformaTeProps {
  dayId: string;
  /** Null until part 1 is released: the section shows when it opens instead. */
  notes: BrewingNotes | null;
  openingLabel: string;
}

function toReinfusionLabel(reinfuseNumber: null | number): string {
  if (!reinfuseNumber) {
    return "Admite reinfusiones";
  }
  return reinfuseNumber === 1 ? "Admite 1 reinfusión" : `Admite ${reinfuseNumber} reinfusiones`;
}

/**
 * InformaTé's dark panel, shared with the tea form's. Text and icons on it are popover (10:1) and honey (8.5:1); the
 * focus outline turns honey to stay visible.
 */
export const INFORMATE_SURFACE = "rounded-3xl bg-foreground p-5 text-popover shadow-lg [--focus:var(--honey)] sm:p-6";

export function InformaTeHeading() {
  return (
    <h2 className="font-display text-3xl leading-tight" id={DAY_SECTION_IDS.informate}>
      Informa<span className="pr-[0.2em] italic">Té</span>
    </h2>
  );
}

function Pill({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <li className="flex min-h-8 items-center gap-1.5 rounded-full bg-popover/10 px-3 py-1 text-sm font-medium [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-honey">
      {children}
    </li>
  );
}

/** The declared allergens, each one a honey pill so that it stands out from the brewing facts. */
function Allergens({ allergens, noAllergens }: Readonly<{ allergens: Allergen[]; noAllergens: boolean | null }>) {
  const headingId = useId();
  // In the label's order, whatever order they were ticked in.
  const declared = Object.values(Allergen).filter((allergen) => allergens.includes(allergen));
  const chips =
    declared.length > 0
      ? declared.map((allergen) => ALLERGEN_LABELS[allergen])
      : noAllergens === true
        ? ["Sin alérgenos"]
        : [];
  if (chips.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-2 border-t border-popover/20 pt-4">
      <h3 className="text-base font-semibold text-popover/80" id={headingId}>
        Alérgenos
      </h3>
      <ul aria-labelledby={headingId} className="flex flex-wrap gap-2">
        {chips.map((chip) => (
          <li
            className="flex min-h-8 items-center rounded-full bg-honey px-3 py-1 text-sm font-semibold text-honey-foreground"
            key={chip}
          >
            {chip}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The folded row's timer button: it starts, pauses and resumes the one timer in the panel, whose controls it borrows. */
function FoldedTimerButton({ seconds }: Readonly<{ seconds: number }>) {
  const { controls, timerState } = useDayTimer();
  const isRunning = timerState?.isRunning ?? false;
  const isPaused = timerState?.isPaused ?? false;
  const clock = toClockLabel(timerState?.timeLeft ?? seconds);
  const label = isRunning
    ? `Pausar el temporizador, quedan ${clock}`
    : isPaused
      ? `Reanudar el temporizador, quedan ${clock}`
      : `Empezar el temporizador, ${clock}`;
  return (
    <button
      aria-label={label}
      className="inline-flex h-8 items-center gap-1.5 rounded-full bg-honey px-3 text-base font-semibold text-honey-foreground tabular-nums outline-none hover:bg-honey/85 focus-visible:focus-ring disabled:opacity-60 pointer-coarse:h-11 [&_svg]:size-4 [&_svg]:shrink-0"
      disabled={!controls}
      onClick={() => (isRunning ? controls?.pause() : controls?.start())}
      type="button"
    >
      {isRunning ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
      {clock}
    </button>
  );
}

/** The dark brewing panel: how to brew the tea, its timer, and the notes of whoever brought it. */
export default function InformaTe({ dayId, notes, openingLabel }: InformaTeProps) {
  const [isOpen, setIsOpen] = useRememberedOpen(dayId, INFORMATE_SECTION);
  const { setControls, setTimerState } = useDayTimer();

  if (!notes) {
    return (
      <section aria-labelledby={DAY_SECTION_IDS.informate} className={cn(INFORMATE_SURFACE, "flex flex-col gap-3")}>
        <InformaTeHeading />
        <RevealLock className="text-base text-popover" label={openingLabel} />
      </section>
    );
  }

  return (
    <section aria-labelledby={DAY_SECTION_IDS.informate} className={INFORMATE_SURFACE}>
      <Collapsible onOpenChange={setIsOpen} open={isOpen}>
        <div className="flex items-center gap-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            <InformaTeHeading />
            {!isOpen && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <p className="text-base font-semibold tabular-nums">
                  {notes.temperature} °C <span aria-hidden="true">·</span> {notes.infusionTime} min
                </p>
                <FoldedTimerButton seconds={notes.infusionTime * 60} />
              </div>
            )}
          </div>
          <CollapsibleTrigger
            aria-label="InformaTé"
            className={cn(
              "group/trigger ml-auto flex size-11 shrink-0 items-center justify-center rounded-full outline-none hover:bg-popover/15 focus-visible:focus-ring",
              !isOpen && "border-2 border-honey",
            )}
          >
            <ChevronDown
              aria-hidden="true"
              className="size-6 transition-transform group-data-panel-open/trigger:rotate-180 motion-reduce:transition-none"
            />
          </CollapsibleTrigger>
        </div>

        {/* `hidden="until-found"` keeps the panel's box, so its spacing lives inside. */}
        <CollapsibleContent hiddenUntilFound={true}>
          <div className="flex flex-col gap-5 pt-4">
            <h3 className="text-base font-semibold text-popover/80">Cómo infusionarlo</h3>
            <Timer
              belowDial={
                <ul aria-label="Más sobre el té" className="flex flex-wrap gap-2">
                  <Pill>
                    {notes.hasTheine ? <Zap aria-hidden="true" /> : <ZapOff aria-hidden="true" />}
                    {notes.hasTheine ? "Con teína" : "Sin teína"}
                  </Pill>
                  <Pill>
                    {notes.addMilk ? <Milk aria-hidden="true" /> : <MilkOff aria-hidden="true" />}
                    {notes.addMilk ? "Con leche" : "Sin leche"}
                  </Pill>
                  {notes.canReinfuse && (
                    <Pill>
                      <Repeat aria-hidden="true" />
                      {toReinfusionLabel(notes.reinfuseNumber)}
                    </Pill>
                  )}
                </ul>
              }
              beside={
                <dl className="flex flex-col gap-3">
                  <div className="flex flex-col">
                    <dt className="text-sm font-medium text-popover/80">Agua</dt>
                    <dd className="text-5xl leading-none font-semibold tracking-tight tabular-nums">
                      {notes.temperature}
                      <span className="ml-1 text-xl font-semibold">°C</span>
                    </dd>
                  </div>
                  <div className="flex flex-col">
                    <dt className="text-sm font-medium text-popover/80">Infusión</dt>
                    <dd className="text-5xl leading-none font-semibold tracking-tight tabular-nums">
                      {notes.infusionTime}
                      <span className="ml-1 text-xl font-semibold">min</span>
                    </dd>
                  </div>
                </dl>
              }
              onControlsChange={setControls}
              onStateChange={setTimerState}
              seconds={notes.infusionTime * 60}
              size="dial"
            />
            <Allergens allergens={notes.allergens} noAllergens={notes.noAllergens} />
            {notes.moreIndications && (
              <div className="flex flex-col gap-1.5 border-t border-popover/20 pt-4">
                <h3 className="text-base font-semibold text-popover/80">Más indicaciones</h3>
                <ClampedText className="text-base leading-relaxed" text={notes.moreIndications} />
              </div>
            )}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </section>
  );
}
