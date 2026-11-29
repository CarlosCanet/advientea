// The hosts whose own URL may go into an email, in better-auth's allowedHosts syntax. Production is not here: its
// links are always BETTER_AUTH_URL, so a forged Host header cannot point them anywhere else.
export const PREVIEW_ALLOWED_HOSTS = [
  "staging-adviente.vercel.app",
  "advientea-*-carloscs-projects-ed0bbe86.vercel.app",
] as const;
export const LOCAL_ALLOWED_HOSTS = ["localhost:*"] as const;

function toHostPattern(allowedHost: string, wildcard: string, flags: string): RegExp {
  const parts = allowedHost.split("*").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`^${parts.join(wildcard)}$`, flags);
}

// Stricter than better-auth's wildcard: a Vercel deployment label is letters, digits and hyphens, a port is digits.
const PREVIEW_HOST_PATTERNS = PREVIEW_ALLOWED_HOSTS.map((host) => toHostPattern(host, "[a-z0-9-]+", "i"));
const LOCAL_HOST_PATTERNS = LOCAL_ALLOWED_HOSTS.map((host) => toHostPattern(host, "\\d+", ""));

function toFallbackAppUrl(): string {
  return new URL(process.env.BETTER_AUTH_URL ?? "").origin;
}

/** The origin, without a trailing slash, that links in emails point to for a request to `host`. */
export function toAppUrl(host: null | string | undefined): string {
  if (process.env.VERCEL_ENV === "production" || !host) {
    return toFallbackAppUrl();
  }
  const isAllowed =
    process.env.VERCEL_ENV === "preview"
      ? PREVIEW_HOST_PATTERNS.some((pattern) => pattern.test(host))
      : LOCAL_HOST_PATTERNS.some((pattern) => pattern.test(host));
  if (!isAllowed) {
    return toFallbackAppUrl();
  }
  return `${process.env.VERCEL_ENV === "preview" ? "https" : "http"}://${host}`;
}
