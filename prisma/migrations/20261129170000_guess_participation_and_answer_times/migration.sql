-- CreateEnum
CREATE TYPE "Allergen" AS ENUM ('GLUTEN', 'CRUSTACEANS', 'EGGS', 'FISH', 'PEANUTS', 'SOY', 'MILK', 'TREE_NUTS', 'CELERY', 'MUSTARD', 'SESAME', 'SULPHITES', 'LUPIN', 'MOLLUSCS');

-- AlterEnum
ALTER TYPE "TeaType" ADD VALUE 'FRUIT';

-- AlterTable
ALTER TABLE "Tea" ADD COLUMN     "allergens" "Allergen"[] DEFAULT ARRAY[]::"Allergen"[];

-- AlterTable
ALTER TABLE "TeaGuess" ADD COLUMN     "guessedParticipationId" TEXT,
ADD COLUMN     "ingredientsAnsweredAt" TIMESTAMP(3),
ADD COLUMN     "teaNameAnsweredAt" TIMESTAMP(3),
ADD COLUMN     "teaTypeAnsweredAt" TIMESTAMP(3);

-- AddForeignKey
ALTER TABLE "TeaGuess" ADD CONSTRAINT "TeaGuess_guessedParticipationId_fkey" FOREIGN KEY ("guessedParticipationId") REFERENCES "DayAssignment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

