import { notFound } from "next/navigation";
import { BsCupFill } from "react-icons/bs";
import { FaAward, FaTrophy } from "react-icons/fa6";

import RankingList from "@/components/RankingList";
import RevealRefresh from "@/components/RevealRefresh";
import NoActiveEdition from "@/components/ui/NoActiveEdition";
import ProvisionalRankingNotice from "@/components/ui/ProvisionalRankingNotice";
import RankingForParticipantsOnly from "@/components/ui/RankingForParticipantsOnly";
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
    <div className="flex flex-col justify-center items-center mx-5 mt-5 gap-3">
      {editionInfo.status === EditionStatus.ACTIVE && !isClockFaked() && (
        <RevealRefresh revealAt={now.getTime() + toMsUntilNextReveal(now)} />
      )}
      <div className="card w-full max-w-xl bg-neutral text-neutral-content card-xl shadow-sm">
        <div className="card-body items-center">
          <h2 className="card-title text-4xl">
            <FaTrophy />
            Salón de la Taza <BsCupFill />
          </h2>
          <h2 className="card-title text-lg">
            <FaAward /> Ranking {edition.year} <FaAward />
          </h2>
        </div>
      </div>
      {!isInsider ? (
        <RankingForParticipantsOnly />
      ) : (
        <>
          {!advienteaDayState.isPersonNameReleased && <ProvisionalRankingNotice />}
          <RankingList currentUserId={session.user.id} ranking={ranking} />
        </>
      )}
    </div>
  );
}
