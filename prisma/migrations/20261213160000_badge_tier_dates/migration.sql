-- Each tier gets the date it was reached. Before this, a row only kept when its current tier was reached, so every
-- tier up to it takes that date: a lower tier can only have been reached earlier, never later.
-- AlterTable
ALTER TABLE "UserBadge" ADD COLUMN     "tier1ReachedAt" TIMESTAMP(3),
ADD COLUMN     "tier2ReachedAt" TIMESTAMP(3),
ADD COLUMN     "tier3ReachedAt" TIMESTAMP(3);

UPDATE "UserBadge" SET
  "tier1ReachedAt" = CASE WHEN "tier" >= 1 THEN "tierReachedAt" END,
  "tier2ReachedAt" = CASE WHEN "tier" >= 2 THEN "tierReachedAt" END,
  "tier3ReachedAt" = CASE WHEN "tier" >= 3 THEN "tierReachedAt" END;

-- AlterTable
ALTER TABLE "UserBadge" DROP COLUMN "tierReachedAt";
