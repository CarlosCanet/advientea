import Link from "next/link";
import { notFound } from "next/navigation";
import { BsCupHotFill } from "react-icons/bs";
import { FaStore } from "react-icons/fa";
import { MdComputer } from "react-icons/md";

import RevealRefresh from "@/components/RevealRefresh";
import StoryTeaComponent from "@/components/StoryTeaComponent";
import TeaGuessCard from "@/components/TeaGuessCard";
import Timer from "@/components/Timer";
import AuthorName from "@/components/ui/AuthorName";
import TeaInfusionInfo from "@/components/ui/TeaInfusionInfo";
import WaitForDayToCome from "@/components/ui/WaitForDayToCome";
import { EditionStatus } from "@/generated/prisma/enums";
import { getAdvienteaDayState, toMsUntilNextReveal } from "@/lib/advientea-rules";
import { getNow, isClockFaked } from "@/lib/advientea-time";
import { getDayById, getEditionInfo, getSession, getUsernameAssignedToTea } from "@/lib/dal";
import { isEditionInsider, toViewer, toViewerRole } from "@/lib/services/edition-access-service";

interface TeaDayPageProps {
  params: Promise<{ dayId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function TeaDayPage({ params, searchParams }: TeaDayPageProps) {
  const now = getNow();
  const { dayId } = await params;
  const day = await getDayById(dayId);
  if (!day) {
    notFound();
  }
  const simulated = Boolean((await searchParams).simulated);
  const tea = day.participation?.tea ?? null;
  const session = await getSession();
  const viewer = toViewer(session);
  const isInsider = await isEditionInsider(viewer, day.year);
  const editionInfo = await getEditionInfo(day.year);
  const advienteaDayState = getAdvienteaDayState(
    day.dayNumber,
    editionInfo,
    toViewerRole(viewer, isInsider),
    simulated,
    now,
  );
  const revealRefresh = editionInfo.status === EditionStatus.ACTIVE && !isClockFaked() && (
    <RevealRefresh revealAt={now.getTime() + toMsUntilNextReveal(now)} />
  );
  if (!advienteaDayState.isReleased) {
    return (
      <>
        {revealRefresh}
        <WaitForDayToCome dayNumber={day.dayNumber} />
      </>
    );
  }
  const userName = tea && advienteaDayState.isPersonNameReleased ? await getUsernameAssignedToTea(tea.id) : "";

  return (
    <div className="flex flex-col justify-center items-center mx-5 mt-5 gap-3">
      {revealRefresh}
      {/* Day + Tea name */}
      <div className="card w-full max-w-xl bg-neutral text-neutral-content card-xl shadow-sm">
        <div className="card-body items-center">
          <h2 className="card-title text-4xl">Día {day.dayNumber}</h2>
          {advienteaDayState.isTeaReleased ? (
            <div className="font-[Griffy] text-2xl">{tea?.name}</div>
          ) : (
            <div className="skeleton skeleton-text font-[Griffy] text-2xl">Té desconocido</div>
          )}
          {isInsider && advienteaDayState.isPersonNameReleased && <AuthorName name={userName} />}
        </div>
      </div>

      {/* Tea info */}
      {!tea ? (
        <>
          <div className="bg-base-100 w-full max-w-xl p-5 rounded-2xl justify-center items-center text-center">
            <div>Falta el té de este día.</div>
            <div>Ten paciencia y vuelve pronto.</div>
          </div>
        </>
      ) : (
        <>
          <div className="collapse collapse-arrow bg-base-100 w-full max-w-xl">
            <input defaultChecked={true} type="checkbox" />
            <div className="collapse-title font-semibold text-4xl after:inset-s-5 after:inset-e-auto pe-4 ps-12">
              Informa<span className="italic">Té</span>
            </div>
            <div className="collapse-content text-sm">
              {advienteaDayState.isPart1Released ? (
                <>
                  <div className="flex gap-2 items-center text-2xl mb-4">
                    <BsCupHotFill />
                    <div>¿Cómo infusionar?</div>
                  </div>
                  <TeaInfusionInfo tea={tea} />
                  <div className="mt-2">
                    <Timer seconds={(tea?.infusionTime ?? 0) * 60} />
                  </div>

                  {advienteaDayState.isTeaReleased && (tea?.storeName || tea?.url) && (
                    <div className="flex flex-col gap-2 mt-4">
                      <div className="flex gap-2 items-center text-2xl mb-4">
                        <FaStore />
                        <div>¿Dónde comprar?</div>
                      </div>
                      {tea.storeName && (
                        <div className="flex items-center gap-2 ml-4">
                          <FaStore />
                          {tea.storeName}
                        </div>
                      )}
                      {tea.url && (
                        <Link className="flex items-center gap-2 ml-4" href={tea.url}>
                          <MdComputer />
                          {tea.url}
                        </Link>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <div className="skeleton skeleton-text font-[Griffy] text-center text-2xl">
                  No es la hora todavía...
                </div>
              )}
            </div>
          </div>

          {tea?.story && (
            <StoryTeaComponent
              isPart1Released={advienteaDayState.isPart1Released}
              isPart2Released={advienteaDayState.isPart2Released}
              isPart3Released={advienteaDayState.isPart3Released}
              story={tea?.story}
            />
          )}
        </>
      )}

      {/* Te guess */}
      <TeaGuessCard dayId={day.id} />
    </div>
  );
}
