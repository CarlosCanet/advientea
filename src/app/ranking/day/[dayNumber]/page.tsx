import { Trophy } from "lucide-react";
import { notFound } from "next/navigation";

import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import DailyRankingNav from "@/components/ranking/DailyRankingNav";
import ProvisionalRankingNotice from "@/components/ranking/ProvisionalRankingNotice";
import RankingTabs from "@/components/ranking/RankingTabs";
import RankingList from "@/components/RankingList";
import RevealRefresh from "@/components/RevealRefresh";
import NoActiveEdition from "@/components/states/NoActiveEdition";
import RankingForParticipantsOnly from "@/components/states/RankingForParticipantsOnly";
import RevealLock from "@/components/tea/RevealLock";
import { Card } from "@/components/ui/card";
import { EditionStatus } from "@/generated/prisma/enums";
import { getAdvienteaDayState, HOURS, toHourText, toMsUntilNextReveal } from "@/lib/advientea-rules";
import { getNow, isClockFaked } from "@/lib/advientea-time";
import { getActiveEdition, getDayByDayNumber, getDaysForEdition, getEditionInfo, getSession } from "@/lib/dal";
import { toDailyRankingDays, toRelativeDayLabel } from "@/lib/ranking-days";
import { isEditionInsider, toViewer } from "@/lib/services/edition-access-service";
import { getDailyRanking } from "@/lib/services/ranking-service";

interface DailyRankingPageProps {
  params: Promise<{ dayNumber: string }>;
}

// Day numbers are Int columns: anything past this would make the query throw instead of finding nothing.
const MAX_DAY_NUMBER = 2_147_483_647;

/** The day number of the URL, only when written as plain digits: «1.5», «+3» or «1e1» name no day. */
function toDayNumber(raw: string): null | number {
  if (!/^\d+$/.test(raw)) {
    return null;
  }
  const dayNumber = Number(raw);
  return dayNumber >= 1 && dayNumber <= MAX_DAY_NUMBER ? dayNumber : null;
}

export default async function DailyRankingPage({ params }: DailyRankingPageProps) {
  const now = getNow();
  const dayNumber = toDayNumber((await params).dayNumber);
  const session = await getSession();
  if (dayNumber === null || !session) {
    notFound();
  }
  const edition = await getActiveEdition();
  if (!edition) {
    return <NoActiveEdition />;
  }
  const editionInfo = await getEditionInfo(edition.year);
  // A row above the last day can outlive its holder when it has guesses; it is no longer a day of the edition.
  if (dayNumber > editionInfo.lastDayNumber) {
    notFound();
  }
  const day = await getDayByDayNumber({ dayNumber, year: edition.year });
  if (!day) {
    notFound();
  }
  const isInsider = await isEditionInsider(toViewer(session), edition.year);
  const revealRefresh = editionInfo.status === EditionStatus.ACTIVE && !isClockFaked() && (
    <RevealRefresh revealAt={now.getTime() + toMsUntilNextReveal(now)} />
  );
  if (!isInsider) {
    return (
      <PageContainer className="flex flex-col gap-4" width="reading">
        {revealRefresh}
        <PageHeader icon={<Trophy />} subtitle="Ranking diario" title="Salón de la Taza" />
        <RankingForParticipantsOnly />
      </PageContainer>
    );
  }
  const advienteaDayState = getAdvienteaDayState(day.dayNumber, editionInfo, session.user.role, false, now);
  const ranking = advienteaDayState.isTeaReleased ? await getDailyRanking(day.id) : [];
  if (!ranking) {
    notFound();
  }
  const rows = await getDaysForEdition(edition.year);
  const days = toDailyRankingDays(
    editionInfo,
    rows.map((row) => row.dayNumber),
    now,
  );
  return (
    <PageContainer className="flex flex-col gap-4" width="reading">
      {revealRefresh}
      <PageHeader className="px-4 pb-4 sm:px-4" icon={<Trophy />} title="Salón de la Taza">
        <RankingTabs current="daily" />
      </PageHeader>
      <DailyRankingNav
        dayNumber={day.dayNumber}
        days={days}
        relativeLabel={toRelativeDayLabel(edition.year, day.dayNumber, now)}
        teaDayHref={`/teaDay/${day.id}`}
      />
      {advienteaDayState.isTeaReleased ? (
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
