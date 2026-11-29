"use client";

import { createContext, useContext, useState } from "react";

import type { TimerState } from "@/components/Timer";

interface DayTimerContextValue {
  setTimerState: (state: TimerState) => void;
  timerState: null | TimerState;
}

const DayTimerContext = createContext<DayTimerContextValue>({ setTimerState: () => {}, timerState: null });

/** The InformaTé timer's countdown, shared with the folded InformaTé row and the phone bar. */
export function DayTimerProvider({ children }: Readonly<{ children: React.ReactNode }>) {
  const [timerState, setTimerState] = useState<null | TimerState>(null);
  return <DayTimerContext.Provider value={{ setTimerState, timerState }}>{children}</DayTimerContext.Provider>;
}

export function useDayTimer(): DayTimerContextValue {
  return useContext(DayTimerContext);
}

/** Whether the countdown has left the start: running or paused. */
export function isTimerActive(state: null | TimerState): state is TimerState {
  return state !== null && (state.isRunning || state.isPaused);
}
