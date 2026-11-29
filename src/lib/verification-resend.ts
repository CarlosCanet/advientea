// Shared by the /check-email page and the server, so the button never offers a send the server would refuse.
// No Node imports: ResendVerificationForm is a client component.

/** Minimum time between two sends of a verification link from /check-email, counted from the last send. */
export const RESEND_COOLDOWN_SECONDS = 60;

/** Resends allowed from one pending verification; the send at sign-up or sign-in does not count. */
export const MAX_RESENDS = 3;

/** How long /check-email keeps working after the sign-up or sign-in that opened it. */
export const PENDING_LIFETIME_SECONDS = 60 * 60;

export type ResendButtonState = "exhausted" | "expired" | "pending" | "ready" | "waiting";

/** `m:ss` of the whole seconds left, rounded up so the label never shows 0:00 while the button is still waiting. */
export function toCountdownLabel(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.ceil(seconds)) : 0;
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

export function toResendButtonState(input: {
  expired: boolean;
  isPending: boolean;
  resendsLeft: number;
  secondsLeft: number;
}): ResendButtonState {
  if (input.expired) {
    return "expired";
  }
  if (input.resendsLeft <= 0) {
    return "exhausted";
  }
  if (input.isPending) {
    return "pending";
  }
  if (input.secondsLeft > 0) {
    return "waiting";
  }
  return "ready";
}
