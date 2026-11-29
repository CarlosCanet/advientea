import { cn } from "cn";
import { ArrowLeft, Award } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";

import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import RankingList from "@/components/RankingList";
import RevealRefresh from "@/components/RevealRefresh";
import RevealLock from "@/components/tea/RevealLock";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EditionStatus } from "@/generated/prisma/enums";
import { getAdvienteaDayState, HOURS, toHourLabel, toMsUntilNextReveal } from "@/lib/advientea-rules";
import { getNow, isClockFaked } from "@/lib/advientea-time";
import { getDayById, getEditionInfo, getSession } from "@/lib/dal";
import { getDailyRanking } from "@/lib/services/ranking-service";

interface RankingPageProps {
  params: Promise<{ dayId: string }>;
}

export default async function RankingPage({ params }: RankingPageProps) {
  const now = getNow();
  const { dayId } = await params;
  const day = await getDayById(dayId);
  const session = await getSession();
  if (!day || !session) {
    notFound();
  }
  const editionInfo = await getEditionInfo(day.year);
  const advienteaDayState = getAdvienteaDayState(day.dayNumber, editionInfo, session.user.role, false, now);
  const ranking = await getDailyRanking(dayId);
  if (!ranking) {
    notFound();
  }
  return (
    <PageContainer className="flex flex-col gap-4" width="reading">
      {editionInfo.status === EditionStatus.ACTIVE && !isClockFaked() && (
        <RevealRefresh revealAt={now.getTime() + toMsUntilNextReveal(now)} />
      )}
      <PageHeader icon={<Award />} subtitle="Ranking diario" title={`Día ${day.dayNumber}`} />
      <Link className={cn(buttonVariants({ variant: "outline" }), "self-start bg-card")} href={`/teaDay/${day.id}`}>
        <ArrowLeft data-icon="inline-start" />
        Volver al día {day.dayNumber}
      </Link>
      {advienteaDayState.isTeaReleased ? (
        <RankingList currentUserId={session.user.id} ranking={ranking} />
      ) : (
        <Card className="px-5 text-base">
          {/* An opened day whose tea is still hidden can only be today; any other is still to come. */}
          <RevealLock
            label={
              advienteaDayState.isReleased
                ? `El ranking de hoy se desvela a las ${toHourLabel(HOURS.TEA)}`
                : `El ranking de este día se desvela a las ${toHourLabel(HOURS.TEA)} de ese día`
            }
          />
        </Card>
      )}
    </PageContainer>
  );
}
