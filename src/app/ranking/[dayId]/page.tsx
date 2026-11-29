import { notFound } from "next/navigation";
import { FaAward } from "react-icons/fa6";

import RankingList from "@/components/RankingList";
import RevealRefresh from "@/components/RevealRefresh";
import ProvisionalRankingNotice from "@/components/ui/ProvisionalRankingNotice";
import RankingForParticipantsOnly from "@/components/ui/RankingForParticipantsOnly";
import { EditionStatus } from "@/generated/prisma/enums";
import { getAdvienteaDayState, toMsUntilNextReveal } from "@/lib/advientea-rules";
import { getNow, isClockFaked } from "@/lib/advientea-time";
import { getDayById, getEditionInfo, getSession } from "@/lib/dal";
import { isEditionInsider, toViewer } from "@/lib/services/edition-access-service";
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
  const isInsider = await isEditionInsider(toViewer(session), day.year);
  const editionInfo = await getEditionInfo(day.year);
  const advienteaDayState = getAdvienteaDayState(day.dayNumber, editionInfo, session.user.role, false, now);
  const ranking = isInsider ? await getDailyRanking(dayId) : [];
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
            <FaAward />
            Día {day.dayNumber}
            <FaAward />
          </h2>
          <h2 className="card-title text-lg">Ranking diario</h2>
        </div>
      </div>
      {!isInsider ? (
        <RankingForParticipantsOnly />
      ) : advienteaDayState.isTeaReleased ? (
        <>
          {!advienteaDayState.isPersonNameReleased && <ProvisionalRankingNotice />}
          <RankingList currentUserId={session.user.id} ranking={ranking} />
        </>
      ) : (
        <div className="bg-base-100 w-full max-w-xl p-5 rounded-2xl justify-center items-center text-center text-xl font-[Griffy]">
          <div className="skeleton skeleton-text text-base-200">El ranking aún no está disponible.</div>
          <div className="skeleton skeleton-text text-base-200">Ten paciencia y vuelve pronto.</div>
        </div>
      )}
    </div>
  );
}
