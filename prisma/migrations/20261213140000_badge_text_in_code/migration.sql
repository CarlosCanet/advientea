-- DropIndex
DROP INDEX "Badge_year_order_key";

-- AlterTable
ALTER TABLE "Badge" DROP COLUMN "description",
DROP COLUMN "name",
DROP COLUMN "order";

