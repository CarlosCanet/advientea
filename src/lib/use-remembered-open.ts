"use client";

import { useCallback, useSyncExternalStore } from "react";

// Same-tab writes do not fire `storage`, so every hook on the page (the section and the bar that opens it) hears this one.
const CHANGE_EVENT = "advientea:remembered-open";
const CLOSED = "0";
const OPEN = "1";
// This page's choices, so they hold even when the browser refuses storage (private mode, quota, blocked site data).
const rememberedInMemory = new Map<string, boolean>();

function toStorageKey(dayId: string, section: string): string {
  return `advientea:day:${dayId}:${section}`;
}

// The map first: a browser can read storage but refuse to write it (quota), and the stale stored value would win.
function readIsOpen(key: string): boolean {
  const inMemory = rememberedInMemory.get(key);
  if (inMemory !== undefined) {
    return inMemory;
  }
  try {
    return window.localStorage.getItem(key) !== CLOSED;
  } catch {
    return true;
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
      rememberedInMemory.set(key, nextIsOpen);
      try {
        window.localStorage.setItem(key, nextIsOpen ? OPEN : CLOSED);
      } catch {
        // Kept in memory only: it lasts until the page reloads.
      }
      window.dispatchEvent(new Event(CHANGE_EVENT));
    },
    [key],
  );
  return [isOpen, setIsOpen];
}
