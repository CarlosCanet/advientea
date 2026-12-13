-- CreateTable
CREATE TABLE "Badge" (
    "year" INTEGER NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Badge_pkey" PRIMARY KEY ("year","key")
);

-- CreateTable
CREATE TABLE "UserBadge" (
    "userId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "badgeKey" TEXT NOT NULL,
    "tier" INTEGER NOT NULL,
    "progress" INTEGER NOT NULL,
    "awardedAt" TIMESTAMP(3) NOT NULL,
    "tierReachedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserBadge_pkey" PRIMARY KEY ("userId","year","badgeKey")
);

-- CreateIndex
CREATE UNIQUE INDEX "Badge_year_order_key" ON "Badge"("year", "order");

-- CreateIndex
CREATE INDEX "UserBadge_year_idx" ON "UserBadge"("year");

-- AddForeignKey
ALTER TABLE "UserBadge" ADD CONSTRAINT "UserBadge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserBadge" ADD CONSTRAINT "UserBadge_year_fkey" FOREIGN KEY ("year") REFERENCES "Edition"("year") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserBadge" ADD CONSTRAINT "UserBadge_year_badgeKey_fkey" FOREIGN KEY ("year", "badgeKey") REFERENCES "Badge"("year", "key") ON DELETE RESTRICT ON UPDATE CASCADE;
