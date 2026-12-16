import { z } from "zod";

import { isBadgeKey } from "@/lib/badge-rules";

import { editionYearSchema } from "./edition";

export const markBadgeSeenSchema = z.object({
  badgeKey: z.string().refine(isBadgeKey),
  year: editionYearSchema,
});
