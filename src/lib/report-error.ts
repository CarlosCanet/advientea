import * as Sentry from "@sentry/nextjs";

/**
 * Logs an unexpected error that is caught and not re-thrown, and reports it to Sentry, which never sees an
 * error that does not escape. Never throws.
 */
export function reportError(where: string, error?: unknown): void {
  if (error === undefined) {
    console.error(where);
  } else {
    console.error(where, error);
  }
  try {
    Sentry.captureException(error ?? new Error(where), { tags: { where } });
  } catch {
    // A failing reporter must not break the caller, which has already answered the user.
  }
}
