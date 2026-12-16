import { Lock, Trophy } from "lucide-react";
import { notFound, redirect } from "next/navigation";

import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import RankingTabs from "@/components/ranking/RankingTabs";
import RevealRefresh from "@/components/RevealRefresh";
import NoActiveEdition from "@/components/states/NoActiveEdition";
import RankingForParticipantsOnly from "@/components/states/RankingForParticipantsOnly";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { EditionStatus } from "@/generated/prisma/enums";
import { toMsUntilNextReveal } from "@/lib/advientea-rules";
import { getNow, isClockFaked } from "@/lib/advientea-time";
import { getActiveEdition, getDaysForEdition, getEditionInfo, getSession } from "@/lib/dal";
import { getLatestOpenDayNumber, toDailyRankingDays, toFirstDailyRankingText } from "@/lib/ranking-days";
import { isEditionInsider, toViewer } from "@/lib/services/edition-access-service";

/** The «Diario» tab: the latest daily ranking already out, or when the first one comes out. */
export default async function LatestDailyRankingPage() {
  const now = getNow();
  const session = await getSession();
  if (!session) {
    notFound();
  }
  const edition = await getActiveEdition();
  if (!edition) {
    return <NoActiveEdition />;
  }
  const isInsider = await isEditionInsider(toViewer(session), edition.year);
  const editionInfo = await getEditionInfo(edition.year);
  const existingDayNumbers = isInsider ? (await getDaysForEdition(edition.year)).map((row) => row.dayNumber) : [];
  if (isInsider) {
    const latestOpenDayNumber = getLatestOpenDayNumber(toDailyRankingDays(editionInfo, existingDayNumbers, now));
    if (latestOpenDayNumber !== null) {
      redirect(`/ranking/day/${latestOpenDayNumber}`);
    }
  }
  return (
    <PageContainer className="flex flex-col gap-4" width="reading">
      {editionInfo.status === EditionStatus.ACTIVE && !isClockFaked() && (
        <RevealRefresh revealAt={now.getTime() + toMsUntilNextReveal(now)} />
      )}
      {isInsider ? (
        <PageHeader className="px-4 pb-4 sm:px-4" icon={<Trophy />} title="Salón de la Taza">
          <RankingTabs current="daily" />
        </PageHeader>
      ) : (
        <PageHeader icon={<Trophy />} subtitle={`Ranking ${edition.year}`} title="Salón de la Taza" />
      )}
      {!isInsider ? (
        <RankingForParticipantsOnly />
      ) : (
        <Empty className="rounded-2xl bg-card p-8 text-card-foreground shadow-sm">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Lock />
            </EmptyMedia>
            <EmptyTitle className="text-base">Aún no hay ranking diario</EmptyTitle>
            <EmptyDescription className="text-base">
              {toFirstDailyRankingText(editionInfo, existingDayNumbers, now)}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </PageContainer>
  );
}
