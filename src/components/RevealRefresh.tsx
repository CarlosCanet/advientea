"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

interface RevealRefreshProps {
  /** Epoch milliseconds of the next reveal, on the server clock. */
  revealAt: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
// Refreshing right at the reveal could still render the previous state on the server.
const MARGIN_MS = 2000;
// A client clock running ahead refreshes before the server reveals: while the same revealAt stays, try again.
const RETRY_MS = 30 * 1000;
const MAX_RETRIES = 3;

// Per path and reveal: a server that still answers the same revealAt after the refresh cannot start a loop, and a
// stale page restored by Back is not skipped because another page already refreshed for that reveal.
const refreshedReveals = new Set<string>();

/** Refreshes the page just after the next reveal; the refreshed page brings the revealAt of the one after. */
export default function RevealRefresh({ revealAt }: RevealRefreshProps) {
  const router = useRouter();

  useEffect(() => {
    if (!Number.isFinite(revealAt) || revealAt - Date.now() > DAY_MS) {
      return;
    }
    const key = `${window.location.pathname} ${revealAt}`;
    const dueAt = revealAt + MARGIN_MS;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let retriesLeft = MAX_RETRIES;

    // Unmounting or a new revealAt (the server moved past this reveal) runs the cleanup, which stops the retries.
    const scheduleRetry = () => {
      retryTimer = setTimeout(() => {
        if (navigator.onLine) {
          retriesLeft -= 1;
          router.refresh();
        }
        if (retriesLeft > 0) {
          scheduleRetry();
        }
      }, RETRY_MS);
    };

    const refresh = () => {
      // Offline, the refresh is known to fail: leave it to the `online` event.
      if (refreshedReveals.has(key) || !navigator.onLine) {
        return;
      }
      refreshedReveals.add(key);
      router.refresh();
      scheduleRetry();
    };
    // Background tabs, sleeping devices and bfcache restores may hold the timer back well past the reveal.
    const refreshIfDue = () => {
      if (Date.now() >= dueAt) {
        refresh();
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        refreshIfDue();
      }
    };

    const delay = dueAt - Date.now();
    // Already past, e.g. a page restored by Back after the reveal: no timer, refresh now.
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (delay > 0) {
      timer = setTimeout(refresh, delay);
    } else {
      refresh();
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pageshow", refreshIfDue);
    window.addEventListener("focus", refreshIfDue);
    window.addEventListener("online", refreshIfDue);
    return () => {
      clearTimeout(timer);
      clearTimeout(retryTimer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pageshow", refreshIfDue);
      window.removeEventListener("focus", refreshIfDue);
      window.removeEventListener("online", refreshIfDue);
    };
  }, [revealAt, router]);

  return null;
}
