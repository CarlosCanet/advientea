import { Trophy } from "lucide-react";
import { notFound } from "next/navigation";

import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import ProvisionalRankingNotice from "@/components/ranking/ProvisionalRankingNotice";
import RankingTabs from "@/components/ranking/RankingTabs";
import RankingList from "@/components/RankingList";
import RevealRefresh from "@/components/RevealRefresh";
import NoActiveEdition from "@/components/states/NoActiveEdition";
import RankingForParticipantsOnly from "@/components/states/RankingForParticipantsOnly";
import { EditionStatus } from "@/generated/prisma/enums";
import { getAdvienteaDayState, toMsUntilNextReveal } from "@/lib/advientea-rules";
import { getNow, isClockFaked } from "@/lib/advientea-time";
import { getActiveEdition, getEditionInfo, getSession } from "@/lib/dal";
import { isEditionInsider, toViewer } from "@/lib/services/edition-access-service";
import { getOverallRanking } from "@/lib/services/ranking-service";

export default async function OverallRankingPage() {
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
  const advienteaDayState = getAdvienteaDayState(editionInfo.lastDayNumber, editionInfo, session.user.role, false, now);
  const ranking = isInsider ? await getOverallRanking(edition.year) : [];
  if (!ranking) {
    notFound();
  }
  return (
    <PageContainer className="flex flex-col gap-4" width="reading">
      {editionInfo.status === EditionStatus.ACTIVE && !isClockFaked() && (
        <RevealRefresh revealAt={now.getTime() + toMsUntilNextReveal(now)} />
      )}
      {isInsider ? (
        <PageHeader className="px-4 pb-4 sm:px-4" icon={<Trophy />} title="Salón de la Taza">
          <RankingTabs current="edition" />
        </PageHeader>
      ) : (
        <PageHeader icon={<Trophy />} subtitle={`Ranking ${edition.year}`} title="Salón de la Taza" />
      )}
      {!isInsider ? (
        <RankingForParticipantsOnly />
      ) : (
        <>
          {!advienteaDayState.isPersonNameReleased && <ProvisionalRankingNotice />}
          <RankingList currentUserId={session.user.id} ranking={ranking} />
        </>
      )}
    </PageContainer>
  );
}
