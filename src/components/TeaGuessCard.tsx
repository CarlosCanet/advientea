import Link from "next/link";
import { notFound } from "next/navigation";
import { BsFillPatchQuestionFill } from "react-icons/bs";

import { TeaType } from "@/generated/prisma/enums";
import { getAdvienteaDayState } from "@/lib/advientea-rules";
import { getAssignees, getDayById, getDayForGuessing, getEditionInfo, getLastGuess, getSession } from "@/lib/dal";
import { isEditionInsider, toViewer } from "@/lib/services/edition-access-service";
import { canUserGuessPerson, canUserGuessTea } from "@/lib/services/tea-guess-service";
import { PreviousGuessValues, SelectOption } from "@/lib/types";
import { TEA_TYPE_LABELS, toParticipantName } from "@/lib/utils";

import TeaGuessForm from "./TeaGuessForm";

interface TeaGuessCardProps {
  dayId: string;
}
export default async function TeaGuessCard({ dayId }: TeaGuessCardProps) {
  const viewer = toViewer(await getSession());
  if (!viewer) {
    return null;
  }

  const teaTypeOptions: SelectOption[] = Object.values(TeaType)
    .map((val) => ({
      id: val,
      name: TEA_TYPE_LABELS[val] ?? val,
    }))
    .toSorted((type1, type2) => type1.name.localeCompare(type2.name));

  const day = await getDayById(dayId);
  if (!day) {
    notFound();
  }
  if (!(await isEditionInsider(viewer, day.year))) {
    return null;
  }

  const [dayForGuessing, participations, lastGuess] = await Promise.all([
    getDayForGuessing(dayId),
    getAssignees(day.year),
    getLastGuess(viewer.userId, dayId),
  ]);
  const previousGuess: null | PreviousGuessValues = lastGuess && {
    participationId: lastGuess.guessedParticipationId ?? undefined,
    personName: lastGuess.guessedPersonName ?? undefined,
    teaName: lastGuess.guessedTeaName ?? undefined,
    teaType: lastGuess.guessedTeaType ?? undefined,
  };

  const participantOptions: Array<SelectOption> = participations
    .filter((participation) => participation.userId !== viewer.userId)
    .map((participation) => ({ id: participation.id, name: toParticipantName(participation) ?? "" }))
    .toSorted((participant1, participant2) => participant1.name.localeCompare(participant2.name));
  const canGuessTea = await canUserGuessTea(dayId, viewer);
  const canGuessPerson = await canUserGuessPerson(dayId, viewer);
  const advienteaDayState = getAdvienteaDayState(day.dayNumber, await getEditionInfo(day.year), viewer.role, false);
  const isAssignee = dayForGuessing?.participation?.user?.id === viewer.userId;

  return (
    <div className="card w-full max-w-xl bg-base-200 card-xl shadow-md border border-primary/20 mb-5">
      <div className="card-body items-center">
        <h2 className="card-title font-semibold gap-4 text-4xl items">
          <BsFillPatchQuestionFill />
          <div className="flex gap-0">
            Adivina<span className="italic">Té</span>
          </div>
          <BsFillPatchQuestionFill />
        </h2>

        {isAssignee ? (
          <div className="text-center p-4">
            <div className="text-xl font-bold mb-2">¡Gracias por aportar tu granito de té!</div>
            <p className="text-md">
              Como eres le proponen<span className="italic">Té</span> de hoy, no puedes participar en el juego.
            </p>
          </div>
        ) : !canGuessTea &&
          !canGuessPerson &&
          !advienteaDayState.isTeaReleased &&
          !advienteaDayState.isPart1Released ? (
          <p className="text-center p-4 text-md">Podrás adivinar a partir de las 07:00.</p>
        ) : (
          <>
            <div className="font-[Griffy] text-lg">¡ Vamos a jugar !</div>
            <TeaGuessForm
              canUserGuessPerson={canGuessPerson}
              canUserGuessTea={canGuessTea}
              dayId={dayId}
              participants={participantOptions}
              previousGuess={previousGuess}
              teaTypeOptions={teaTypeOptions}
            />
          </>
        )}
        {advienteaDayState.isTeaReleased && (
          <Link className="mt-6" href={`/ranking/${dayId}`}>
            <button className="btn btn-success">Ranking de hoy</button>
          </Link>
        )}
      </div>
    </div>
  );
}
