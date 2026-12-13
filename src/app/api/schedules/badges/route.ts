import { createHash, timingSafeEqual } from "node:crypto";

import { EditionStatus } from "@/generated/prisma/enums";
import { toEditionBadgeKeys } from "@/lib/badge-rules";
import { getAllEditions } from "@/lib/dal";
import { ConflictError } from "@/lib/errors";
import { reportError } from "@/lib/report-error";
import { recalculateEditionBadges } from "@/lib/services/badge-service";

type EditionResult =
  { created: number; raised: number; updated: number; year: number } | { skipped: string; year: number };

const NO_STORE = { "Cache-Control": "no-store" };

// Called by the «badges-recalculation» Vercel Schedule (vercel.json) after each tea reveal. It is a public URL, so
// only a request carrying CRON_SECRET, which Vercel sends as a bearer token, gets past the first line.
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  if (!isAuthorized(request.headers.get("authorization"))) {
    return Response.json({ error: "Unauthorized" }, { headers: NO_STORE, status: 401 });
  }
  let years: Array<number>;
  try {
    years = (await getAllEditions())
      .filter((edition) => edition.status === EditionStatus.ACTIVE && toEditionBadgeKeys(edition.year).length > 0)
      .map((edition) => edition.year);
  } catch (error) {
    reportError("badge-schedule", error);
    return toFailedResponse();
  }
  const results: Array<EditionResult> = [];
  // One after the other: each recalculation holds its own transaction and lock.
  for (const year of years) {
    try {
      const saved = await recalculateEditionBadges(year);
      results.push({ year, ...saved });
    } catch (error) {
      if (error instanceof ConflictError) {
        console.warn(`[badge-schedule] edition ${year} skipped: ${error.message}`);
        results.push({ skipped: error.message, year });
        continue;
      }
      reportError("badge-schedule", error, { year: String(year) });
      return toFailedResponse();
    }
  }
  return Response.json({ results }, { headers: NO_STORE });
}

function toFailedResponse(): Response {
  return Response.json({ error: "Recalculation failed" }, { headers: NO_STORE, status: 500 });
}

/** `Bearer <CRON_SECRET>`, compared in constant time; never authorized without a secret configured. */
function isAuthorized(header: null | string): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || header === null) {
    return false;
  }
  // Hashing first gives both sides the same length, which timingSafeEqual needs, without revealing the secret's.
  return timingSafeEqual(toDigest(header), toDigest(`Bearer ${secret}`));
}

function toDigest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}
