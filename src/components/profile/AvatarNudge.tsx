"use client";

import { Camera } from "lucide-react";
import Link from "next/link";
import { useCallback, useSyncExternalStore } from "react";

import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";

// Same-tab writes do not fire `storage`, so the dismissal tells the hook through this event.
const CHANGE_EVENT = "advientea:avatar-nudge-dismissed";
const DISMISSED = "1";
// Dismissals of this page, so "Ahora no" holds even when the browser refuses storage.
const dismissedInMemory = new Set<string>();

function toStorageKey(userId: string): string {
  return `advientea:avatar-nudge-dismissed:${userId}`;
}

function readIsDismissed(key: string): boolean {
  if (dismissedInMemory.has(key)) {
    return true;
  }
  try {
    return window.localStorage.getItem(key) === DISMISSED;
  } catch {
    return false;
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

interface AvatarNudgeProps {
  /** The element that takes the focus once the nudge is dismissed, made focusable with tabIndex={-1}. */
  focusAfterDismissId: string;
  userId: string;
}

/**
 * Asks a user still on the default avatar to add a photo. The server decides who sees it; the dismissal is this
 * browser's. The server and the first client render show nothing, so the stored dismissal never causes a mismatch.
 */
export default function AvatarNudge({ focusAfterDismissId, userId }: AvatarNudgeProps) {
  const key = toStorageKey(userId);
  const isDismissed = useSyncExternalStore(
    subscribe,
    () => readIsDismissed(key),
    () => true,
  );
  const dismiss = useCallback(() => {
    document.getElementById(focusAfterDismissId)?.focus({ preventScroll: true });
    dismissedInMemory.add(key);
    try {
      window.localStorage.setItem(key, DISMISSED);
    } catch {
      // Kept in memory only: it lasts until the page reloads.
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, [focusAfterDismissId, key]);

  if (isDismissed) {
    return null;
  }
  return (
    <Alert className="w-full shadow-sm" role={undefined}>
      <Camera aria-hidden="true" />
      <AlertTitle className="text-base">Añade tu foto para que los demás te reconozcan.</AlertTitle>
      <div className="col-start-2 mt-3 flex flex-wrap gap-2">
        <Link className={buttonVariants({ size: "sm" })} href="/profile">
          Añadir foto
        </Link>
        <Button onClick={dismiss} size="sm" variant="ghost">
          Ahora no
        </Button>
      </div>
    </Alert>
  );
}
