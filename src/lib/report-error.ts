import * as Sentry from "@sentry/nextjs";
import { after } from "next/server";

const FLUSH_TIMEOUT_MS = 2_000;

/**
 * Logs an unexpected error that is caught and not re-thrown, and reports it to Sentry, which never sees an
 * error that does not escape. `where` is a constant label (it becomes a tag, so issues group by it); ids and
 * other variable values go in `details`. Never throws.
 */
export function reportError(where: string, error?: unknown, details?: Record<string, string>): void {
  if (details !== undefined) {
    console.error(where, error, details);
  } else if (error === undefined) {
    console.error(where);
  } else {
    console.error(where, error);
  }
  try {
    Sentry.captureException(error === undefined ? new Error(where) : error, {
      ...(details === undefined ? {} : { extra: details }),
      tags: { where },
    });
    keepAliveUntilFlushed();
  } catch {
    // A failing reporter must not break the caller, which has already answered the user.
  }
}

// Sentry sends in the background and a Vercel function can be frozen as soon as it answers, so the flush is handed
// to after(), which registers it with the platform's waitUntil. Sentry's own vercelWaitUntil acts only on the Edge
// runtime. after() also works inside an after() callback, and throws outside a request (tests, scripts), where the
// process lives on and nothing needs to wait.
function keepAliveUntilFlushed(): void {
  const flushed = Sentry.flush(FLUSH_TIMEOUT_MS).catch(() => false);
  try {
    after(flushed);
  } catch {
    // Outside a request scope.
  }
}
