"use client";

import { useCallback, useSyncExternalStore } from "react";

// Same-tab writes do not fire `storage`, so every hook on the page (the section and the bar that opens it) hears this one.
const CHANGE_EVENT = "advientea:remembered-open";
const CLOSED = "0";
const OPEN = "1";
// Where the state lives when the browser refuses storage (private mode, blocked site data): until the page reloads.
const rememberedInMemory = new Map<string, boolean>();

function toStorageKey(dayId: string, section: string): string {
  return `advientea:day:${dayId}:${section}`;
}

function readIsOpen(key: string): boolean {
  try {
    return window.localStorage.getItem(key) !== CLOSED;
  } catch {
    return rememberedInMemory.get(key) ?? true;
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/**
 * Whether a section of a day is open, remembered per day and section in this browser, so each new day starts open.
 * The server and the first client render say open; the stored state applies right after hydration.
 */
export function useRememberedOpen(dayId: string, section: string): [boolean, (isOpen: boolean) => void] {
  const key = toStorageKey(dayId, section);
  const isOpen = useSyncExternalStore(
    subscribe,
    () => readIsOpen(key),
    () => true,
  );
  const setIsOpen = useCallback(
    (nextIsOpen: boolean) => {
      try {
        window.localStorage.setItem(key, nextIsOpen ? OPEN : CLOSED);
      } catch {
        rememberedInMemory.set(key, nextIsOpen);
      }
      window.dispatchEvent(new Event(CHANGE_EVENT));
    },
    [key],
  );
  return [isOpen, setIsOpen];
}
