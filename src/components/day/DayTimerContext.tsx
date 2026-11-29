"use client";

import { createContext, useContext, useState } from "react";

import type { TimerControls, TimerState } from "@/components/Timer";

interface DayTimerContextValue {
  /** Null until the one timer mounts: the folded row's button drives it through these. */
  controls: null | TimerControls;
  setControls: (controls: null | TimerControls) => void;
  setTimerState: (state: TimerState) => void;
  timerState: null | TimerState;
}

const DayTimerContext = createContext<DayTimerContextValue>({
  controls: null,
  setControls: () => {},
  setTimerState: () => {},
  timerState: null,
});

/** The InformaTé timer's countdown and controls, shared with the folded InformaTé row and the phone tabs. */
export function DayTimerProvider({ children }: Readonly<{ children: React.ReactNode }>) {
  const [timerState, setTimerState] = useState<null | TimerState>(null);
  const [controls, setControls] = useState<null | TimerControls>(null);
  return (
    <DayTimerContext.Provider value={{ controls, setControls, setTimerState, timerState }}>
      {children}
    </DayTimerContext.Provider>
  );
}

export function useDayTimer(): DayTimerContextValue {
  return useContext(DayTimerContext);
}

/** Whether the countdown has left the start: running or paused. */
export function isTimerActive(state: null | TimerState): state is TimerState {
  return state !== null && (state.isRunning || state.isPaused);
}
