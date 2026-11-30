"use client";

import { cn } from "cn";
import { Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { playAlarm, stopAlarm, unlockAlarm } from "@/lib/timer-alarm";

/** What another control on the page may do to this timer; a resume is a start from where it paused. */
export interface TimerControls {
  pause: () => void;
  start: () => void;
}

export interface TimerState {
  isPaused: boolean;
  isRunning: boolean;
  timeLeft: number;
}

interface TimerProps {
  /** `dial` only: what sits beside the dial, like the water temperature and the infusion time. */
  beside?: React.ReactNode;
  /** `dial` only: what goes between the dial and its buttons. */
  belowDial?: React.ReactNode;
  isPlayingSound?: boolean;
  /** Called with true while the countdown runs or is paused, false once it is back at the start. */
  onActiveChange?: (isActive: boolean) => void;
  /** Called with the timer's controls once it mounts, and with null when it unmounts. */
  onControlsChange?: (controls: null | TimerControls) => void;
  /** Called whenever the countdown moves, starts, pauses or resets, for a copy of it elsewhere on the page. */
  onStateChange?: (state: TimerState) => void;
  seconds: number;
  /** `large` when the timer is the page; `compact` inside other content; `dial` on the day page's dark InformaTé. */
  size?: "compact" | "dial" | "large";
}

const DIAL_RADIUS = 52;
const DIAL_CIRCUMFERENCE = 2 * Math.PI * DIAL_RADIUS;
// Honey is the main action on a dark surface; the outline ones keep a light border at 3:1 or more on it.
const ON_DARK_MAIN = "bg-honey text-honey-foreground hover:bg-honey/85";
export const ON_DARK_OUTLINE =
  "border-popover/60 bg-transparent text-popover hover:bg-popover/15 hover:text-popover aria-expanded:bg-popover/15";

export function toClockLabel(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}

export default function Timer({
  belowDial,
  beside,
  isPlayingSound = true,
  onActiveChange,
  onControlsChange,
  onStateChange,
  seconds,
  size = "compact",
}: TimerProps) {
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number>(seconds);
  const [isFinished, setIsFinished] = useState(false);
  const endTimeRef = useRef<null | number>(null);
  // Milliseconds, so a pause does not round the remaining time up to the next second.
  const remainingMsRef = useRef(seconds * 1000);
  const mainButtonRef = useRef<HTMLButtonElement>(null);

  const startTimer = () => {
    stopAlarm();
    if (isPlayingSound) {
      unlockAlarm();
    }
    endTimeRef.current = Date.now() + remainingMsRef.current;
    setIsFinished(false);
    setIsPaused(false);
    setIsRunning(true);
  };

  const pauseTimer = () => {
    if (endTimeRef.current !== null) {
      remainingMsRef.current = Math.max(endTimeRef.current - Date.now(), 0);
    }
    endTimeRef.current = null;
    setIsRunning(false);
    setIsPaused(true);
  };

  const resetTimer = () => {
    // "Reiniciar" disappears with the reset; the main button stays and becomes "Empezar".
    mainButtonRef.current?.focus();
    endTimeRef.current = null;
    remainingMsRef.current = seconds * 1000;
    setIsRunning(false);
    setIsPaused(false);
    setTimeLeft(seconds);
  };

  useEffect(() => {
    onActiveChange?.(isRunning || isPaused);
  }, [isPaused, isRunning, onActiveChange]);

  useEffect(() => {
    onStateChange?.({ isPaused, isRunning, timeLeft });
  }, [isPaused, isRunning, onStateChange, timeLeft]);

  // The controls handed out stay the same functions; they call this render's start and pause.
  const latestControlsRef = useRef<TimerControls>({ pause: pauseTimer, start: startTimer });
  useEffect(() => {
    latestControlsRef.current = { pause: pauseTimer, start: startTimer };
  });
  useEffect(() => {
    if (!onControlsChange) {
      return;
    }
    onControlsChange({
      pause: () => latestControlsRef.current.pause(),
      start: () => latestControlsRef.current.start(),
    });
    return () => {
      onControlsChange(null);
    };
  }, [onControlsChange]);

  useEffect(() => stopAlarm, []);

  useEffect(() => {
    if (!isRunning) {
      return;
    }

    const intervalId = setInterval(() => {
      if (endTimeRef.current === null) {
        return;
      }
      const difference = endTimeRef.current - Date.now();

      if (difference <= 0) {
        clearInterval(intervalId);
        endTimeRef.current = null;
        remainingMsRef.current = seconds * 1000;
        setTimeLeft(seconds);
        setIsRunning(false);
        setIsFinished(true);
        if (isPlayingSound) {
          playAlarm();
        }
      } else {
        setTimeLeft(Math.ceil(difference / 1000));
      }
    }, 200);

    return () => clearInterval(intervalId);
  }, [isPlayingSound, isRunning, seconds]);

  const changeFinishedOpen = (isOpen: boolean) => {
    if (!isOpen) {
      stopAlarm();
    }
    setIsFinished(isOpen);
  };

  const isDial = size === "dial";
  const controls = (
    <div className={cn("flex flex-wrap items-center justify-center gap-3", isDial && "w-full flex-nowrap")}>
      {isRunning ? (
        <Button
          className={cn("min-w-32", isDial && cn("flex-1", ON_DARK_OUTLINE))}
          onClick={pauseTimer}
          ref={mainButtonRef}
          size="lg"
          variant="outline"
        >
          <Pause data-icon="inline-start" />
          Pausar
        </Button>
      ) : isPaused ? (
        <Button
          className={cn("min-w-32", isDial && cn("flex-1", ON_DARK_MAIN))}
          onClick={startTimer}
          ref={mainButtonRef}
          size="lg"
          variant={isDial ? "default" : "outline"}
        >
          <Play data-icon="inline-start" />
          Reanudar
        </Button>
      ) : (
        <Button
          className={cn("min-w-32", isDial && cn("flex-1", ON_DARK_MAIN))}
          disabled={seconds <= 0}
          onClick={startTimer}
          ref={mainButtonRef}
          size="lg"
        >
          <Play data-icon="inline-start" />
          Empezar
        </Button>
      )}
      {(isRunning || isPaused) && (
        <Button
          className={cn(isDial && ON_DARK_OUTLINE)}
          onClick={resetTimer}
          size="lg"
          variant={isDial ? "outline" : "ghost"}
        >
          <RotateCcw data-icon="inline-start" />
          Reiniciar
        </Button>
      )}
    </div>
  );

  return (
    <>
      {isDial ? (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
            <div className="min-w-0">{beside}</div>
            <div className="relative size-36 sm:size-40">
              <svg aria-hidden="true" className="size-full -rotate-90" viewBox="0 0 120 120">
                <circle className="stroke-popover/15" cx="60" cy="60" fill="none" r={DIAL_RADIUS} strokeWidth="8" />
                <circle
                  className="stroke-honey transition-[stroke-dashoffset] duration-1000 ease-linear motion-reduce:transition-none"
                  cx="60"
                  cy="60"
                  fill="none"
                  r={DIAL_RADIUS}
                  strokeDasharray={DIAL_CIRCUMFERENCE}
                  strokeDashoffset={seconds > 0 ? DIAL_CIRCUMFERENCE * (1 - timeLeft / seconds) : 0}
                  strokeLinecap="round"
                  strokeWidth="8"
                />
              </svg>
              <div
                aria-label="Temporizador"
                className="absolute inset-0 flex items-center justify-center text-4xl leading-none font-semibold tracking-tight tabular-nums"
                role="timer"
              >
                {toClockLabel(timeLeft)}
              </div>
            </div>
          </div>
          {belowDial}
          {controls}
        </div>
      ) : (
        <div className={cn("flex flex-col items-center", size === "large" ? "gap-4" : "gap-3")}>
          <div
            aria-label="Temporizador"
            className={cn(
              "leading-none font-semibold tracking-tight tabular-nums",
              size === "large" ? "text-6xl sm:text-7xl" : "text-4xl",
            )}
            role="timer"
          >
            {toClockLabel(timeLeft)}
          </div>
          {controls}
        </div>
      )}
      <Dialog onOpenChange={changeFinishedOpen} open={isFinished}>
        <DialogContent showCloseButton={false}>
          <DialogHeader className="items-center text-center">
            <DialogTitle className="text-xl font-semibold">
              Es la hora de servir<span className="italic">Té</span>
            </DialogTitle>
            <DialogDescription className="text-base text-foreground">
              ¡El <span className="italic">té</span> está listo!
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="sm:justify-center">
            <DialogClose render={<Button variant="outline" />}>Cerrar</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
