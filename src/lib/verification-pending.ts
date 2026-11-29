import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "node:crypto";

import { MAX_RESENDS, PENDING_LIFETIME_SECONDS, RESEND_COOLDOWN_SECONDS } from "@/lib/verification-resend";

// Remembers, in the browser that signed up or signed in, which email waits for confirmation. /check-email never asks
// for an address, so it cannot be used to mail arbitrary ones, and the address never travels in a URL.
export const VERIFICATION_PENDING_COOKIE = "advientea-verification";

// Scoped to /check-email: the page and its resend action are the only readers.
export const VERIFICATION_PENDING_PATH = "/check-email";

/** Times in epoch milliseconds. */
export interface VerificationPending {
  email: string;
  expiresAt: number;
  resends: number;
  sentAt: number;
}

const SIGNATURE_CONTEXT = "verification-pending:";
const PENDING_KEYS = ["email", "expiresAt", "resends", "sentAt"];

export function toNewVerificationPending(email: string, now: number): VerificationPending {
  return {
    email: email.trim().toLowerCase(),
    expiresAt: now + PENDING_LIFETIME_SECONDS * 1000,
    resends: 0,
    sentAt: now,
  };
}

function toSignature(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(`${SIGNATURE_CONTEXT}${payload}`).digest("base64url");
}

// base64url has no padding, so the value needs no cookie encoding.
export function toVerificationPendingCookieValue(pending: VerificationPending, secret: string): string {
  const { email, expiresAt, resends, sentAt } = pending;
  const payload = Buffer.from(JSON.stringify({ email, expiresAt, resends, sentAt })).toString("base64url");
  return `${payload}.${toSignature(payload, secret)}`;
}

function isVerificationPending(value: unknown): value is VerificationPending {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const keys = Object.keys(value);
  if (keys.length !== PENDING_KEYS.length || !PENDING_KEYS.every((key) => keys.includes(key))) {
    return false;
  }
  const { email, expiresAt, resends, sentAt } = value as Record<string, unknown>;
  return (
    typeof email === "string" &&
    email.length > 0 &&
    Number.isInteger(expiresAt) &&
    Number.isInteger(sentAt) &&
    Number.isInteger(resends) &&
    (resends as number) >= 0 &&
    (resends as number) <= MAX_RESENDS
  );
}

/** The pending verification the cookie holds, or `undefined` for a missing, forged, malformed or expired one. */
export function toVerificationPending(
  value: null | string | undefined,
  secret: string,
  now: number,
): undefined | VerificationPending {
  if (!value) {
    return undefined;
  }
  const parts = value.split(".");
  if (parts.length !== 2) {
    return undefined;
  }
  const [payload, signature] = parts;
  const expected = Buffer.from(toSignature(payload, secret));
  const received = Buffer.from(signature);
  // timingSafeEqual throws on different lengths; a wrong length is just a mismatch.
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return undefined;
  }
  if (!isVerificationPending(parsed) || now >= parsed.expiresAt) {
    return undefined;
  }
  return parsed;
}

export function toResendCooldownSeconds(pending: VerificationPending, now: number): number {
  return Math.max(0, Math.ceil((pending.sentAt + RESEND_COOLDOWN_SECONDS * 1000 - now) / 1000));
}

export function toResendsLeft(pending: VerificationPending): number {
  return Math.max(0, MAX_RESENDS - pending.resends);
}

function toCookieSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) {
    throw new Error("BETTER_AUTH_SECRET is not set: the pending verification cookie cannot be signed.");
  }
  return secret;
}

export async function readVerificationPending(now: number): Promise<undefined | VerificationPending> {
  const secret = toCookieSecret();
  const value = (await cookies()).get(VERIFICATION_PENDING_COOKIE)?.value;
  return toVerificationPending(value, secret, now);
}

export async function writeVerificationPending(pending: VerificationPending, now: number): Promise<void> {
  const value = toVerificationPendingCookieValue(pending, toCookieSecret());
  (await cookies()).set(VERIFICATION_PENDING_COOKIE, value, {
    httpOnly: true,
    maxAge: Math.max(0, Math.ceil((pending.expiresAt - now) / 1000)),
    path: VERIFICATION_PENDING_PATH,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
}
