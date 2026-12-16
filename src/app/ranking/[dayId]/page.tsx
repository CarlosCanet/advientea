import { Award, ChevronLeft, ChevronRight, Undo2 } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import ProvisionalRankingNotice from "@/components/ranking/ProvisionalRankingNotice";
import RankingList from "@/components/RankingList";
import RevealRefresh from "@/components/RevealRefresh";
import RankingForParticipantsOnly from "@/components/states/RankingForParticipantsOnly";
import RevealLock from "@/components/tea/RevealLock";
import { Card } from "@/components/ui/card";
import { EditionStatus } from "@/generated/prisma/enums";
import { getAdvienteaDayState, HOURS, toHourText, toMsUntilNextReveal } from "@/lib/advientea-rules";
import { getNow, isClockFaked } from "@/lib/advientea-time";
import { getActiveEdition, getDayById, getDaysForEdition, getEditionInfo, getSession } from "@/lib/dal";
import { isEditionInsider, toViewer } from "@/lib/services/edition-access-service";
import { getDailyRanking } from "@/lib/services/ranking-service";

interface RankingPageProps {
  params: Promise<{ dayId: string }>;
}

const HEADER_LINK =
  "grid size-11 shrink-0 place-items-center rounded-full text-brand-foreground hover:bg-brand-foreground/10 focus-visible:focus-ring";

export default async function RankingPage({ params }: RankingPageProps) {
  const now = getNow();
  const { dayId } = await params;
  const day = await getDayById(dayId);
  const session = await getSession();
  if (!day || !session) {
    notFound();
  }
  // The active edition's daily rankings live under /ranking/day; this page stays for the days of other editions.
  const activeEdition = await getActiveEdition();
  if (activeEdition?.year === day.year) {
    redirect(`/ranking/day/${day.dayNumber}`);
  }
  const isInsider = await isEditionInsider(toViewer(session), day.year);
  const editionInfo = await getEditionInfo(day.year);
  const advienteaDayState = getAdvienteaDayState(day.dayNumber, editionInfo, session.user.role, false, now);
  const ranking = isInsider ? await getDailyRanking(dayId) : [];
  // Neighbouring rankings worth a link: inside the calendar and already out (from the tea reveal), never only a lock.
  const days = await getDaysForEdition(day.year);
  const toNeighbour = (dayNumber: number) => {
    const neighbour = days.find((candidate) => candidate.dayNumber === dayNumber);
    const isOpen =
      dayNumber >= 1 &&
      dayNumber <= editionInfo.lastDayNumber &&
      getAdvienteaDayState(dayNumber, editionInfo, session.user.role, false, now).isTeaReleased;
    return neighbour && isOpen ? neighbour : null;
  };
  const previousDay = toNeighbour(day.dayNumber - 1);
  const nextDay = toNeighbour(day.dayNumber + 1);
  if (!ranking) {
    notFound();
  }
  return (
    <PageContainer className="flex flex-col gap-4" width="reading">
      {editionInfo.status === EditionStatus.ACTIVE && !isClockFaked() && (
        <RevealRefresh revealAt={now.getTime() + toMsUntilNextReveal(now)} />
      )}
      <PageHeader
        icon={<Award />}
        leading={
          <Link aria-label={`Volver al día ${day.dayNumber}`} className={HEADER_LINK} href={`/teaDay/${day.id}`}>
            <Undo2 aria-hidden="true" className="size-6" />
          </Link>
        }
        sideEnd={
          nextDay && (
            <Link
              aria-label={`Ranking del día ${nextDay.dayNumber}`}
              className={HEADER_LINK}
              href={`/ranking/${nextDay.id}`}
            >
              <ChevronRight aria-hidden="true" className="size-7" />
            </Link>
          )
        }
        sideStart={
          previousDay && (
            <Link
              aria-label={`Ranking del día ${previousDay.dayNumber}`}
              className={HEADER_LINK}
              href={`/ranking/${previousDay.id}`}
            >
              <ChevronLeft aria-hidden="true" className="size-7" />
            </Link>
          )
        }
        subtitle="Ranking diario"
        title={`Día ${day.dayNumber}`}
      />
      {!isInsider ? (
        <RankingForParticipantsOnly />
      ) : advienteaDayState.isTeaReleased ? (
        <>
          {!advienteaDayState.isPersonNameReleased && <ProvisionalRankingNotice />}
          <RankingList currentUserId={session.user.id} ranking={ranking} />
        </>
      ) : (
        <Card className="px-5 text-base">
          {/* An opened day whose tea is still hidden can only be today; any other is still to come. */}
          <RevealLock
            label={
              advienteaDayState.isReleased
                ? `El ranking de hoy se desvela a las ${toHourText(HOURS.TEA)}`
                : `El ranking de este día se desvela a las ${toHourText(HOURS.TEA)} de ese día`
            }
          />
        </Card>
      )}
    </PageContainer>
  );
}
