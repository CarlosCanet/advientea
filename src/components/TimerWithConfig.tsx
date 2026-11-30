"use client";
import { cn } from "cn";
import { Minus, Plus } from "lucide-react";
import { useId, useState } from "react";

import { INFORMATE_SURFACE } from "@/components/day/InformaTe";
import Timer, { ON_DARK_OUTLINE } from "@/components/Timer";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { unlockAlarm } from "@/lib/timer-alarm";

const MIN_SECONDS = 15;
const MAX_SECONDS = 600;
// focusableWhenDisabled sets aria-disabled and data-disabled instead of disabled, so the button's disabled: styles miss.
const STEP_DISABLED =
  "data-disabled:opacity-50 data-disabled:hover:bg-transparent data-disabled:active:not-aria-[haspopup]:translate-y-0";

type Step = { add: string; label: string; seconds: number; subtract: string };

const STEPS: Array<Step> = [
  { add: "Sumar un minuto", label: "Minutos", seconds: 60, subtract: "Restar un minuto" },
  { add: "Sumar 15 segundos", label: "Segundos", seconds: 15, subtract: "Restar 15 segundos" },
];

export default function TimerWithConfig() {
  const [seconds, setSeconds] = useState<number>(90);
  const [isPlayingSound, setIsPlayingSound] = useState<boolean>(true);
  // A new duration remounts the timer (key), which would throw away a countdown under way.
  const [isTimerActive, setIsTimerActive] = useState(false);
  const soundSwitchId = useId();
  const headingId = useId();

  const changeSeconds = (deltaSeconds: number) => {
    setSeconds((prevState) => Math.max(Math.min(prevState + deltaSeconds, MAX_SECONDS), MIN_SECONDS));
  };

  // Turning the sound on is a user gesture too: unlocking here lets the alarm sound when it was off at Start.
  const changeSound = (isOn: boolean) => {
    if (isOn) {
      unlockAlarm();
    }
    setIsPlayingSound(isOn);
  };

  const minutes = Math.floor(seconds / 60);
  const restSeconds = seconds % 60;

  return (
    <section aria-labelledby={headingId} className={cn(INFORMATE_SURFACE, "flex w-full flex-col gap-5")}>
      <h2 className="font-display text-2xl leading-tight sm:text-3xl" id={headingId}>
        Configura tu propio <span className="italic">Té</span>mporizador
      </h2>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {STEPS.map((step) => (
          <div aria-label={step.label} className="flex items-center gap-2" key={step.label} role="group">
            <Button
              aria-label={step.subtract}
              className={cn(ON_DARK_OUTLINE, STEP_DISABLED)}
              disabled={isTimerActive || seconds <= MIN_SECONDS}
              focusableWhenDisabled
              onClick={() => changeSeconds(-step.seconds)}
              size="icon"
              variant="outline"
            >
              <Minus />
            </Button>
            <span aria-hidden="true" className="min-w-20 text-center font-semibold">
              {step.label}
            </span>
            <Button
              aria-label={step.add}
              className={cn(ON_DARK_OUTLINE, STEP_DISABLED)}
              disabled={isTimerActive || seconds >= MAX_SECONDS}
              focusableWhenDisabled
              onClick={() => changeSeconds(step.seconds)}
              size="icon"
              variant="outline"
            >
              <Plus />
            </Button>
          </div>
        ))}
        <Label className="text-base font-semibold pointer-coarse:min-h-11" htmlFor={soundSwitchId}>
          <Switch
            checked={isPlayingSound}
            className="data-checked:bg-honey data-unchecked:bg-popover/30 dark:data-unchecked:bg-popover/30"
            id={soundSwitchId}
            onCheckedChange={changeSound}
          />
          Con sonido
        </Label>
      </div>
      <Timer
        beside={
          <dl className="flex flex-col">
            <dt className="text-sm font-medium text-popover/80">Infusión</dt>
            <dd className="flex flex-wrap items-baseline gap-x-2 text-5xl leading-none font-semibold tracking-tight tabular-nums">
              {minutes > 0 && (
                <span>
                  {minutes}
                  <span className="ml-1 text-xl font-semibold">min</span>
                </span>
              )}
              {restSeconds > 0 && (
                <span>
                  {restSeconds}
                  <span className="ml-1 text-xl font-semibold">s</span>
                </span>
              )}
            </dd>
          </dl>
        }
        isPlayingSound={isPlayingSound}
        key={seconds}
        onActiveChange={setIsTimerActive}
        seconds={seconds}
        size="dial"
      />
    </section>
  );
}
